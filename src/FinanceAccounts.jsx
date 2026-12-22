import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  ACCOUNT_TYPES, archiveFinanceAccount, createFinanceAccount, loadFinanceAccounts,
  renameFinanceAccount, validateAccount,
} from './financeAccounts.js';

// Compartilhada entre instâncias na página, mas não entre recargas ou abas.
const writeGuards = new Map();
const guardListeners = new Set();

function guardAt(client, spaceId, userId, create = false) {
  let spaces = writeGuards.get(client);
  if (!spaces && create) writeGuards.set(client, spaces = new Map());
  let users = spaces?.get(spaceId);
  if (!users && create) spaces.set(spaceId, users = new Map());
  let guard = users?.get(userId);
  if (!guard && create) users.set(userId, guard = { status: 'idle', token: null });
  return guard || null;
}

function publishGuard(guard) {
  for (const listener of guardListeners) {
    if (listener.guard === guard) listener.notify();
  }
}

function clearGuard(guard, token) {
  if (guard.token !== token) return;
  guard.status = 'idle';
  guard.token = null;
  publishGuard(guard);
}

// Trocas de sessão, espaço ou cliente descartam dados e respostas anteriores.
const FinanceAccounts = forwardRef(function FinanceAccounts(props, ref) {
  return <FinanceAccountsView key={JSON.stringify([props.spaceId, props.userId])} {...props} ref={ref} />;
});

export default FinanceAccounts;

const FinanceAccountsView = forwardRef(function FinanceAccountsView({ client, spaceId, userId, canEdit, onAccountsChange }, ref) {
  const [accounts, setAccounts] = useState([]);
  const [role, setRole] = useState(null);
  const [accessClient, setAccessClient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reviewed, setReviewed] = useState(null);
  const [, setGuardRevision] = useState(0);
  const [draft, setDraft] = useState({ name: '', type: 'dinheiro', institution: '' });
  const [editing, setEditing] = useState(null);
  const [editName, setEditName] = useState('');
  const [archiving, setArchiving] = useState(null);
  const alive = useRef(false);
  const generation = useRef(0);
  const subscriber = useRef(null);
  const guard = guardAt(client, spaceId, userId);
  const busy = guard?.status === 'inFlight';
  const uncertain = guard?.status === 'uncertain';

  useImperativeHandle(ref, () => ({
    isNavigationBlocked: () => {
      const current = guardAt(client, spaceId, userId);
      return current?.status === 'inFlight' || current?.status === 'uncertain';
    },
    hasUnsavedChanges: () => {
      const account = accounts.find((item) => item.id === editing);
      const current = guardAt(client, spaceId, userId);
      return Boolean((current && current.status !== 'idle') ||
        draft.name !== '' || draft.type !== 'dinheiro' || draft.institution !== '' ||
        (editing !== null && (!account || editName !== account.name)));
    },
  }));

  async function refresh() {
    const request = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const result = await loadFinanceAccounts(client, spaceId, userId);
      if (!alive.current || request !== generation.current) return false;
      setRole(result.role);
      setAccessClient(() => client);
      setAccounts(result.accounts);
      return true;
    } catch {
      if (alive.current && request === generation.current) {
        setRole(null);
        setAccessClient(null);
        setAccounts([]);
        setError('Não foi possível confirmar o acesso ou carregar as contas.');
      }
      return false;
    } finally {
      if (alive.current && request === generation.current) setLoading(false);
    }
  }

  useEffect(() => {
    alive.current = true;
    const subscription = {
      guard: guardAt(client, spaceId, userId, true),
      notify: () => setGuardRevision((revision) => revision + 1),
      refresh: () => refresh(),
    };
    subscriber.current = subscription;
    guardListeners.add(subscription);
    setRole(null);
    setAccounts([]);
    setDraft({ name: '', type: 'dinheiro', institution: '' });
    setEditing(null);
    setArchiving(null);
    setReviewed(null);
    setNotice('');
    refresh();
    return () => {
      alive.current = false;
      generation.current += 1;
      guardListeners.delete(subscription);
      if (subscriber.current === subscription) subscriber.current = null;
    };
  }, [client, spaceId, userId]);

  const hasAccess = Boolean(role && accessClient === client);
  const writable = Boolean(hasAccess && canEdit && (role === 'owner' || role === 'editor'));
  const disabled = !writable || loading || busy || uncertain;

  async function write(action, operation) {
    if (disabled) return;
    const current = guardAt(client, spaceId, userId, true);
    if (current.status !== 'idle') return;
    const token = {};
    current.status = 'inFlight';
    current.token = token;
    publishGuard(current);
    setError('');
    setNotice('');
    const request = generation.current;
    let account;
    try {
      account = await operation();
      if (!account) throw new Error('Resposta vazia.');
    } catch {
      if (current.token === token) {
        current.status = 'uncertain';
        publishGuard(current);
      }
      if (alive.current && request === generation.current) {
        setError('Operação não confirmada. Confira a lista antes de tentar novamente; o resultado pode ser desconhecido.');
        setReviewed(null);
      }
      return;
    }
    try {
      const active = alive.current && request === generation.current;
      if (active) {
        if (action === 'created') setDraft({ name: '', type: 'dinheiro', institution: '' });
        if (action === 'renamed') setEditing(null);
        if (action === 'archived') setArchiving(null);
        setNotice('Alteração confirmada.');
        onAccountsChange?.({ action, account, spaceId });
      }
      // Outras instâncias podem ter carregado antes da confirmação tardia.
      const otherRefreshes = [...guardListeners]
        .filter((listener) => listener.guard === current && (!active || listener !== subscriber.current))
        .map((listener) => listener.refresh());
      const ownRefresh = active ? refresh() : null;
      const [loaded] = await Promise.all([ownRefresh, ...otherRefreshes]);
      if (active && alive.current && request + 1 === generation.current && !loaded) {
        setNotice('Alteração confirmada, mas não foi possível atualizar a lista.');
      }
    } finally {
      clearGuard(current, token);
    }
  }

  function create(event) {
    event.preventDefault();
    try { validateAccount(draft); } catch (validation) { setError(validation.message); return; }
    write('created', () => createFinanceAccount(client, spaceId, userId, draft));
  }

  function rename(event, account) {
    event.preventDefault();
    try { validateAccount({ ...account, name: editName }); } catch (validation) { setError(validation.message); return; }
    write('renamed', () => renameFinanceAccount(client, spaceId, account, editName));
  }

  return <section className="card stack" aria-label="Contas financeiras">
    <h2>Contas financeiras</h2>
    <p>Referências manuais, sem saldo ou conexão bancária.</p>
    {loading && <p role="status">Carregando contas…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {!loading && !hasAccess && <button type="button" onClick={refresh}>Tentar carregar novamente</button>}
    {hasAccess && !loading && <>
      {!writable && <p>Somente leitura.</p>}
      {uncertain && <div>
        <p>Recarregue e confira a lista. A operação anterior ainda pode ser concluída depois da consulta; não há garantia de que repetir seja seguro.</p>
        <button type="button" disabled={loading || busy} onClick={async () => {
          const pending = guardAt(client, spaceId, userId);
          const token = pending?.token;
          if (pending?.status === 'uncertain' && await refresh()
            && pending.status === 'uncertain' && pending.token === token) setReviewed(token);
        }}>Recarregar para conferir</button>
        {reviewed && reviewed === guard?.token && <button type="button" disabled={loading || busy} onClick={() => {
          const pending = guardAt(client, spaceId, userId);
          if (pending?.status === 'uncertain' && pending.token === reviewed) clearGuard(pending, reviewed);
          setReviewed(null);
          setError('');
        }}>Conferi e quero liberar nova tentativa</button>}
      </div>}
      {writable && <form className="stack" onSubmit={create}>
        <h3>Cadastrar conta</h3>
        <label>Nome<input value={draft.name} maxLength={240} disabled={disabled}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>Tipo<select value={draft.type} disabled={disabled}
          onChange={(event) => setDraft({ ...draft, type: event.target.value })}>
          {Object.entries(ACCOUNT_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Instituição (opcional)<input value={draft.institution} maxLength={240} disabled={disabled}
          onChange={(event) => setDraft({ ...draft, institution: event.target.value })} /></label>
        <button type="submit" disabled={disabled}>Cadastrar conta</button>
      </form>}
      {!loading && accounts.length === 0 && <p>Nenhuma conta cadastrada neste espaço.</p>}
      <ul className="insight-list">
        {accounts.map((account) => <li key={account.id}>
          <span>{account.name} · {ACCOUNT_TYPES[account.type] || account.type} · {account.archived_at ? 'Arquivada' : 'Ativa'}
            {account.institution && ` · ${account.institution}`}</span>
          {writable && !account.archived_at && <>
            {editing === account.id ? <form onSubmit={(event) => rename(event, account)}>
              <label>Novo nome<input value={editName} maxLength={240} disabled={disabled}
                onChange={(event) => setEditName(event.target.value)} /></label>
              <button type="submit" disabled={disabled}>Salvar nome</button>
              <button type="button" disabled={busy} onClick={() => setEditing(null)}>Cancelar</button>
            </form> : <button type="button" disabled={disabled} onClick={() => {
              setEditing(account.id); setEditName(account.name); setError('');
            }}>Renomear</button>}
            {archiving === account.id ? <div>
              <p>Arquivar esta conta? Ela continuará no histórico e não aceitará novos vínculos.</p>
              <button type="button" disabled={disabled}
                onClick={() => write('archived', () => archiveFinanceAccount(client, spaceId, account))}>Confirmar arquivamento</button>
              <button type="button" disabled={busy} onClick={() => setArchiving(null)}>Cancelar</button>
            </div> : <button type="button" disabled={disabled} onClick={() => setArchiving(account.id)}>Arquivar</button>}
          </>}
        </li>)}
      </ul>
    </>}
  </section>;
});
