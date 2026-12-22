import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import { areas, currency, entryAmountLabel, financialCents, localDate, parseMoney, publicKey, totals } from './domain.js';
import { isCalendarDate } from './calendar.js';
import { entriesCsv, filterEntries, InvalidCsvFinancialValue } from './insights.js';
import AreaOverview from './AreaOverview.jsx';
import FinancialDateWarning from './FinancialDateWarning.jsx';
import PendingTasks from './PendingTasks.jsx';
import { pendingDataReady, planPendingNavigation, validateEntriesSpace, watchCivilDay } from './pendingTasks.js';
import CsvImport from './CsvImport.jsx';
import { markCsvDuplicates } from './csvImport.js';
import MonthlyCalendar from './MonthlyCalendar.jsx';
import CalendarExport from './CalendarExport.jsx';
import FinanceAccounts from './FinanceAccounts.jsx';
import { loadFinanceAccounts } from './financeAccounts.js';
import ExpenseTrend from './ExpenseTrend.jsx';
import { clearRecoveryMarker, createRecoveryAuth, recoveryCallback, requestPasswordRecovery } from './passwordRecovery.js';
import './style.css';

const recoveryLanding = recoveryCallback(window.location, window.history);
const url = import.meta.env.VITE_SUPABASE_URL;
const key = publicKey({
  VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
});
const client = url && key ? createClient(url, key) : null;
const financeAccountsEnabled = import.meta.env.VITE_ENABLE_FINANCE_ACCOUNTS === 'true';
const roleLabels = { owner: 'Proprietário', editor: 'Pode editar', viewer: 'Somente leitura' };
const kindLabels = { receita: 'Receita', despesa: 'Despesa', tarefa: 'Tarefa', nota: 'Nota' };
const suggestedCategories = {
  financas: ['Alimentação', 'Moradia', 'Transporte', 'Saúde', 'Lazer', 'Educação'],
  casamento: ['Local', 'Serviços contratados', 'Convidados', 'Cerimônia', 'Recepção'],
  apartamento: ['Busca', 'Documentação', 'Cozinha', 'Quarto', 'Sala', 'Reforma', 'Manutenção'],
  trabalho: ['Projetos', 'Entregas', 'Reuniões', 'Carreira', 'Estudos', 'Rotina'],
};

function messageOf(error) {
  return error?.message || 'Não foi possível concluir a operação.';
}

async function allEntries(spaceId) {
  const rows = [];
  let cursor = null;
  for (;;) {
    let query = client.from('entries').select('*').eq('space_id', spaceId).order('id').limit(500);
    if (cursor) query = query.gt('id', cursor);
    const { data, error } = await query;
    if (error) throw error;
    validateEntriesSpace(data, spaceId);
    if (!data.length) return rows;
    rows.push(...data);
    cursor = data[data.length - 1].id;
  }
}

function Setup() {
  return <main className="center"><div className="setup card">
    <span className="eyebrow">ENTRE NÓS</span>
    <h1>Um lugar para organizar a vida.</h1>
    <p>Para começar, configure o Supabase seguindo o README do projeto. Seus dados não são enviados enquanto a conexão não estiver configurada.</p>
    <p className="notice">A configuração online exige contas próprias nos serviços de hospedagem e banco de dados.</p>
  </div></main>;
}

function Auth({ sessionError, sessionNotice }) {
  const [signup, setSignup] = useState(false);
  const [recover, setRecover] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const result = signup
        ? await client.auth.signUp({ email: email.trim(), password })
        : await client.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (signup && !result.data.session) setNotice('Confira seu e-mail e confirme o cadastro antes de entrar.');
    } catch (authError) {
      setError(messageOf(authError));
    } finally { setBusy(false); }
  }
  async function recoverPassword(event) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await requestPasswordRecovery(client.auth, email, window.location.origin, window.location.pathname);
      setNotice(result.message);
    } catch (recoveryError) { setError(recoveryError.message); }
    finally { setBusy(false); }
  }
  async function google() {
    setBusy(true); setError('');
    try {
      const { error: authError } = await client.auth.signInWithOAuth({
        provider: 'google', options: { redirectTo: window.location.origin },
      });
      if (authError) throw authError;
    } catch (authError) { setError(messageOf(authError)); setBusy(false); }
  }
  return <main className="center auth-layout">
    <div className="intro"><span className="eyebrow">ENTRE NÓS</span><h1>A vida acontece.<br />A gente organiza.</h1>
      <p>Seus planos, suas finanças e os próximos capítulos, em um só lugar.</p></div>
    <section className="card auth-card">
      <span className="eyebrow">BEM-VINDO(A)</span><h2>{recover ? 'Recuperar senha' : signup ? 'Crie sua conta' : 'Entre na sua conta'}</h2>
      <form onSubmit={recover ? recoverPassword : submit} className="stack">
        <label>E-mail<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} required /></label>
        {!recover && <label>Senha<input type="password" autoComplete={signup ? 'new-password' : 'current-password'} minLength="6" value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} required /></label>}
        <button disabled={busy}>{busy ? 'Aguarde…' : recover ? 'Enviar instruções' : signup ? 'Criar conta' : 'Entrar'}</button>
      </form>
      {!recover && <button className="secondary wide" disabled={busy} onClick={google}>Continuar com Google</button>}
      {!recover && !signup && <button className="link wide" disabled={busy} onClick={() => { setPassword(''); setRecover(true); setError(''); setNotice(''); }}>Esqueci minha senha</button>}
      {recover ? <button className="link" disabled={busy} onClick={() => { setRecover(false); setError(''); setNotice(''); }}>Voltar para entrar</button> :
      <button className="link" disabled={busy} onClick={() => { setSignup(!signup); setError(''); setNotice(''); }}>
        {signup ? 'Já tenho uma conta' : 'Ainda não tenho conta'}
      </button>}
      {(notice || sessionNotice) && <p className="notice" role="status">{notice || sessionNotice}</p>}
      {(error || sessionError) && <p className="error" role="alert">{error || sessionError}</p>}
    </section>
  </main>;
}

function Recovery({ state, controller }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try { await controller.update(password, confirmation); setPassword(''); setConfirmation(''); }
    catch (updateError) { setError(updateError.message); }
    finally { setBusy(false); }
  }
  async function cancel() {
    setBusy(true); setError(''); setPassword(''); setConfirmation('');
    try { await controller.close(); } finally { setBusy(false); }
  }
  return <main className="center auth-layout"><section className="card auth-card">
    <span className="eyebrow">ENTRE NÓS</span><h1>{state.recovery === 'error' ? 'Recuperação indisponível' : 'Defina uma nova senha'}</h1>
    {state.recovery === 'active' && <form className="stack" onSubmit={submit}>
      <label>Nova senha<input type="password" autoComplete="new-password" minLength="6" value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} required /></label>
      <label>Confirme a nova senha<input type="password" autoComplete="new-password" minLength="6" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} disabled={busy} required /></label>
      <button disabled={busy}>{busy ? 'Aguarde…' : 'Salvar nova senha'}</button>
    </form>}
    {state.recovery === 'closing' && <p>Encerre a sessão de recuperação antes de continuar.</p>}
    {(error || state.recoveryError) && <p className="error" role="alert">{error || state.recoveryError}</p>}
    {state.recovery === 'error'
      ? <button className="link" onClick={() => controller.dismissError()}>Voltar para entrar</button>
      : <button className="link" disabled={busy} onClick={cancel}>{state.recovery === 'closing' ? 'Tentar encerrar sessão' : 'Cancelar recuperação'}</button>}
  </section></main>;
}

function App() {
  const [authState, setAuthState] = useState({ session: null, loading: true, recovery: 'none' });
  const recoveryController = useRef(null);
  const session = authState.recovery === 'none' ? authState.session : null;
  const [spaces, setSpaces] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [spaceId, setSpaceId] = useState('');
  const [area, setArea] = useState('financas');
  const [entries, setEntries] = useState([]);
  const [entriesStatus, setEntriesStatus] = useState('idle');
  const [dataSpaceId, setDataSpaceId] = useState('');
  const [dataUserId, setDataUserId] = useState('');
  const [dataContext, setDataContext] = useState(null);
  const [members, setMembers] = useState([]);
  const [pendingInvites, setPendingInvites] = useState([]);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showSharing, setShowSharing] = useState(false);
  const [spaceName, setSpaceName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('viewer');
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const [editing, setEditing] = useState(null);
  const [filters, setFilters] = useState({ query: '', kind: 'todos', status: 'todos' });
  const [form, setForm] = useState({ kind: 'despesa', title: '', category: '', details: '', entry_date: localDate(), amount: '', finance_account_id: '' });
  const formBaseline = useRef(form);
  const [pendingTarget, setPendingTarget] = useState(null);
  const entryNodes = useRef(new Map());
  const csvImportRef = useRef(null);
  const financeAccountsRef = useRef(null);
  const [accountVersion, setAccountVersion] = useState(0);
  const [accountsState, setAccountsState] = useState({ status: 'idle', spaceId: '', userId: '', items: [] });
  const [today, setToday] = useState(localDate);
  const contextRef = useRef({ spaceId, userId: session?.user?.id });
  const contextGeneration = useRef(0);
  contextRef.current = { spaceId, userId: session?.user?.id };
  const active = spaces.find((space) => space.id === spaceId);
  const canEdit = active && active.role !== 'viewer';
  const entriesReady = pendingDataReady({ active, session, status: entriesStatus, spaceId, dataSpaceId,
    dataUserId, dataContext, version, generation: contextGeneration.current, loading });
  const entriesMounted = Boolean(active && session && dataSpaceId === spaceId && dataUserId === session.user.id
    && dataContext?.generation === contextGeneration.current);
  const refresh = () => setVersion((value) => value + 1);
  function changeSpace(nextSpace) {
    if (contextRef.current.spaceId !== nextSpace) {
      contextGeneration.current += 1;
      contextRef.current = { ...contextRef.current, spaceId: nextSpace };
    }
    setSpaceId(nextSpace);
  }

  useEffect(() => {
    if (!client) return;
    const controller = createRecoveryAuth(client.auth, (next) => {
      const userId = next.recovery === 'none' ? next.session?.user?.id : undefined;
      if (contextRef.current.userId !== userId) {
        contextGeneration.current += 1;
        contextRef.current = { spaceId: '', userId };
      }
      setAuthState(next);
    }, {
      ...recoveryLanding,
      clearMarker: () => clearRecoveryMarker(window.location, window.history),
      hasPending: () => window.localStorage.getItem('entre-nos:recuperacao-pendente') === '1',
      markPending: () => window.localStorage.setItem('entre-nos:recuperacao-pendente', '1'),
      clearPending: () => window.localStorage.removeItem('entre-nos:recuperacao-pendente'),
      createIsolatedAuth: () => createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'entre-nos:recuperacao-isolada' },
      }).auth,
    });
    recoveryController.current = controller;
    return () => { controller.dispose(); recoveryController.current = null; };
  }, []);

  useEffect(() => {
    if (!session) { setSpaces([]); setInvitations([]); changeSpace(''); setEntries([]); return; }
    let current = true;
    async function load() {
      setLoading(true);
      if (!session.user.email) {
        setSpaces([]); setInvitations([]); changeSpace('');
        setError('Sua conta não possui um e-mail disponível para convites.');
        setLoading(false);
        return;
      }
      try {
        const [memberships, invites] = await Promise.all([
          client.from('space_members').select('role, spaces(id, name, owner_id)').eq('user_id', session.user.id),
          client.from('space_invitations').select('id, role, created_at').eq('email', session.user.email.toLowerCase()),
        ]);
        if (memberships.error || invites.error) throw memberships.error || invites.error;
        if (!current) return;
        const nextSpaces = memberships.data.filter((item) => item.spaces).map((item) => ({ ...item.spaces, role: item.role }));
        setSpaces(nextSpaces); setInvitations(invites.data);
        const previous = contextRef.current.spaceId;
        changeSpace(nextSpaces.some((item) => item.id === previous) ? previous : nextSpaces[0]?.id || '');
      } catch (loadError) {
        if (!current) return;
        setSpaces([]); setInvitations([]); changeSpace('');
        setError(messageOf(loadError));
      } finally {
        if (current) setLoading(false);
      }
    }
    load();
    return () => { current = false; };
  }, [session, version]);

  useEffect(() => {
    if (!session || dataSpaceId !== spaceId || dataUserId !== session.user.id || dataContext?.generation !== contextGeneration.current) {
      setEntries([]); setMembers([]); setPendingInvites([]); setDataSpaceId(''); setDataUserId(''); setDataContext(null);
    }
    setEntriesStatus('idle');
    if (!session || !spaceId) return;
    let current = true;
    const generation = contextGeneration.current;
    async function load() {
      setLoading(true); setEntriesStatus('loading');
      try {
        const [loaded, membershipResult, invitationResult] = await Promise.all([
          allEntries(spaceId),
          client.from('space_members').select('user_id, role').eq('space_id', spaceId),
          client.from('space_invitations').select('id, email, role').eq('space_id', spaceId),
        ]);
        if (membershipResult.error) throw membershipResult.error;
        if (invitationResult.error) throw invitationResult.error;
        if (current) { setEntries(loaded); setMembers(membershipResult.data); setPendingInvites(invitationResult.data); setDataSpaceId(spaceId); setDataUserId(session.user.id); setDataContext({ session, version, generation }); setEntriesStatus('ready'); }
      } catch (loadError) {
        if (current) { setError(messageOf(loadError)); setEntriesStatus('error'); }
      } finally {
        if (current) setLoading(false);
      }
    }
    load();
    return () => { current = false; };
  }, [session, spaceId, version]);

  useEffect(() => {
    if (!financeAccountsEnabled || !session || !spaceId || area !== 'financas') return;
    let current = true;
    setAccountsState({ status: 'loading', spaceId, userId: session.user.id, items: [] });
    loadFinanceAccounts(client, spaceId, session.user.id).then((result) => {
      if (current) setAccountsState({ status: 'ready', spaceId, userId: session.user.id, items: result.accounts });
    }).catch(() => {
      if (current) setAccountsState({ status: 'error', spaceId, userId: session.user.id, items: [] });
    });
    return () => { current = false; };
  }, [session, spaceId, area, accountVersion]);

  useEffect(() => {
    if (!entriesReady || !pendingTarget || pendingTarget.spaceId !== spaceId
      || pendingTarget.userId !== session?.user?.id || pendingTarget.generation !== contextGeneration.current
      || pendingTarget.area !== area) return;
    const node = entryNodes.current.get(pendingTarget.id);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      node.focus({ preventScroll: true });
    } else setError('Esta tarefa não está disponível nos dados carregados.');
  }, [pendingTarget, entriesReady, spaceId, session, area]);

  useEffect(() => watchCivilDay({
    now: () => new Date(), schedule: (callback, delay) => window.setTimeout(callback, delay),
    cancel: (timer) => window.clearTimeout(timer), document, window, update: setToday,
  }), []);

  useEffect(() => {
    if (!month && isCalendarDate(today)) setMonth(today.slice(0, 7));
  }, [month, today]);

  function resetForm(nextArea = area) {
    setEditing(null);
    const empty = { kind: nextArea === 'financas' ? 'despesa' : 'tarefa', title: '', category: '', details: '', entry_date: nextArea === 'financas' ? localDate() : '', amount: '', finance_account_id: '' };
    formBaseline.current = empty;
    setForm(empty);
  }
  function financeNavigationBlocked() {
    if (area !== 'financas' || !financeAccountsRef.current?.isNavigationBlocked()) return false;
    setError('Há uma operação de conta em andamento ou com resultado incerto. Confira e resolva seu estado antes de sair de Finanças.');
    return true;
  }
  function hasOtherDrafts() {
    return area === 'financas' && (Boolean(csvImportRef.current?.hasUnsavedChanges()) || Boolean(financeAccountsRef.current?.hasUnsavedChanges()));
  }
  function hasFormChanges() {
    return ['kind', 'title', 'category', 'details', 'entry_date', 'amount', 'finance_account_id']
      .some((key) => (form[key] ?? '') !== (formBaseline.current[key] ?? ''));
  }
  function canNavigateArea(nextArea) {
    if (nextArea !== area && financeNavigationBlocked()) return false;
    return !(hasFormChanges() || (nextArea !== area && hasOtherDrafts()))
      || window.confirm('Ao mudar de área, edições e rascunhos abertos serão descartados. Deseja continuar?');
  }
  function canChangeContext() {
    if (financeNavigationBlocked()) return false;
    return !(hasFormChanges() || hasOtherDrafts())
      || window.confirm('Ao sair deste espaço, edições e rascunhos abertos serão descartados. Deseja continuar?');
  }
  function navigatePending(id) {
    const contextCurrent = () => contextRef.current.spaceId === spaceId
      && contextRef.current.userId === session.user.id && contextGeneration.current === dataContext?.generation;
    if (!entriesReady || busy || !contextCurrent()) return;
    const entry = entries.find((item) => item.id === id && item.space_id === spaceId && item.kind === 'tarefa' && item.done === false && Object.hasOwn(areas, item.area));
    if (!entry) { setError('Esta tarefa não está disponível nos dados carregados.'); return; }
    if (entry.area !== area && financeNavigationBlocked()) return;
    const target = planPendingNavigation({ entries, id, area, spaceId, form, baseline: formBaseline.current,
      otherDraftsPossible: hasOtherDrafts(),
      confirmDiscard: () => window.confirm('Ao mudar de área, edições e rascunhos abertos serão descartados. Deseja continuar?') });
    if (!target || !contextCurrent()) return;
    const hidden = !filterEntries([entry], filters).length;
    if (target.resetForm) { setArea(target.area); resetForm(target.area); }
    if (target.resetForm || hidden) {
      setFilters({ query: '', kind: 'todos', status: 'todos' });
      if (hidden) setNotice('Filtros limpos para mostrar a tarefa selecionada.');
    }
    setPendingTarget({ ...target, spaceId, userId: session.user.id, generation: contextGeneration.current });
  }
  async function perform(action, success) {
    setBusy(true); setError(''); setNotice('');
    try {
      await action();
      if (success) setNotice(success);
      refresh();
    } catch (operationError) { setError(messageOf(operationError)); }
    finally { setBusy(false); }
  }
  function check(result) { if (result.error) throw result.error; return result.data; }

  async function createSpace(event) {
    event.preventDefault();
    if (!canChangeContext()) return;
    await perform(async () => {
      const id = check(await client.rpc('create_space', { space_name: spaceName }));
      setSpaceName(''); changeSpace(id); resetForm();
    }, 'Espaço criado. Ele é privado até você convidar alguém.');
  }
  async function sendInvite(event) {
    event.preventDefault();
    await perform(async () => {
      check(await client.from('space_invitations').insert({ space_id: spaceId, email: inviteEmail.trim().toLowerCase(), role: inviteRole }));
      setInviteEmail('');
    }, 'Convite criado. Avise a pessoa: o aplicativo ainda não envia e-mails de convite.');
  }
  async function saveEntry(event) {
    event.preventDefault();
    const financial = form.kind === 'receita' || form.kind === 'despesa';
    const amount = financial ? parseMoney(form.amount) : null;
    if (financial && !amount) { setError('Informe um valor positivo em reais, por exemplo 1.234,56.'); return; }
    if (financial && !form.entry_date) { setError('Informe a data do lançamento.'); return; }
    const payload = {
      space_id: spaceId, area, kind: form.kind, title: form.title.trim(),
      category: form.category.trim(), details: form.details.trim(),
      entry_date: form.entry_date || null, amount_cents: amount,
    };
    if (financeAccountsEnabled && area === 'financas') {
      if (financial && (accountsState.status !== 'ready' || accountsState.spaceId !== spaceId || accountsState.userId !== session.user.id)) {
        setError('Não foi possível confirmar as contas deste espaço. Aguarde o carregamento ou tente novamente.');
        return;
      }
      const selectedAccount = accountsState.items.find((item) => item.id === form.finance_account_id);
      const originalAccount = entries.find((entry) => entry.id === editing)?.finance_account_id;
      if (financial && form.finance_account_id && (!selectedAccount || (selectedAccount.archived_at && selectedAccount.id !== originalAccount))) {
        setError('Escolha uma conta ativa ou mantenha a conta arquivada deste lançamento.');
        return;
      }
      payload.finance_account_id = financial ? form.finance_account_id || null : null;
    }
    if (!payload.title) { setError('Informe um título.'); return; }
    await perform(async () => {
      if (editing) check(await client.from('entries').update(payload).eq('id', editing).select('id').single());
      else check(await client.from('entries').insert({ ...payload, created_by: session.user.id }));
      resetForm();
    }, editing ? 'Registro atualizado.' : 'Registro salvo.');
  }
  function editEntry(entry) {
    const financial = entry.kind === 'receita' || entry.kind === 'despesa';
    const cents = financial ? financialCents(entry.amount_cents) : null;
    if (financial && cents === null) {
      setError('Não é possível editar este lançamento: o valor está indisponível ou é inválido.');
      return;
    }
    setEditing(entry.id);
    const amount = cents === null ? '' : `${cents / 100n},${String(cents % 100n).padStart(2, '0')}`;
    const edited = { ...entry, entry_date: isCalendarDate(entry.entry_date) ? entry.entry_date : '', amount, finance_account_id: entry.finance_account_id || '' };
    formBaseline.current = edited;
    setForm(edited);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function deleteEntry(entry) {
    if (!window.confirm(`Excluir “${entry.title}”? Esta ação não pode ser desfeita.`)) return;
    await perform(async () => {
      check(await client.from('entries').delete().eq('id', entry.id).select('id').single());
      if (editing === entry.id) resetForm();
    }, 'Registro excluído.');
  }
  async function toggleEntry(entry) {
    await perform(async () => { check(await client.from('entries').update({ done: !entry.done }).eq('id', entry.id).select('id').single()); });
  }
  async function importEntries(rows) {
    const targetSpace = spaceId;
    const targetUser = session.user.id;
    const generation = contextGeneration.current;
    const isCurrent = () => contextGeneration.current === generation && contextRef.current.spaceId === targetSpace && contextRef.current.userId === targetUser;
    setBusy(true); setError(''); setNotice('');
    try {
      const current = await allEntries(targetSpace);
      if (!isCurrent()) throw new Error('O contexto da importação mudou.');
      const candidates = rows.map((entry, index) => ({ line: index + 1, entry }));
      if (markCsvDuplicates(candidates, current, targetSpace).some((row) => row.duplicate)) {
        setEntries(current);
        throw new Error('Uma duplicata foi encontrada após a prévia.');
      }
      check(await client.from('entries').insert(rows));
      if (!isCurrent()) return;
      setNotice(`${rows.length} lançamento(s) importado(s).`);
      refresh();
    } finally { setBusy(false); }
  }
  function download(data, type, extension) {
    const blob = new Blob([data], { type });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl; link.download = `entre-nos-${localDate()}.${extension}`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    setNotice('Exportação iniciada. O arquivo não é criptografado; guarde-o em local seguro.');
  }
  function exportSpace() {
    download(JSON.stringify({ format: 'entre-nos-entries-v1', exported_at: new Date().toISOString(), space_name: active.name, entries }, null, 2), 'application/json', 'json');
  }
  function exportCsv() {
    setError(''); setNotice('');
    try {
      download(entriesCsv(entries), 'text/csv;charset=utf-8', 'csv');
    } catch (exportError) {
      setError(exportError instanceof InvalidCsvFinancialValue ? exportError.message : 'Não foi possível exportar o CSV.');
    }
  }

  if (!client) return <Setup />;
  if (authState.loading || authState.recovery === 'pending') return <main className="center" role="status">Carregando…</main>;
  if (authState.recovery !== 'none') return <Recovery state={authState} controller={recoveryController.current} />;
  if (!session) return <Auth sessionError={authState.recoveryError || error} sessionNotice={authState.notice} />;

  const areaEntries = entries.filter((entry) => entry.space_id === spaceId && entry.area === area);
  const displayed = filterEntries(areaEntries, filters)
    .sort((a, b) => String(typeof b.entry_date === 'string' && b.entry_date ? b.entry_date : b.created_at ?? '')
      .localeCompare(String(typeof a.entry_date === 'string' && a.entry_date ? a.entry_date : a.created_at ?? '')));
  const summary = totals(areaEntries, month);
  const validMonth = typeof month === 'string' && isCalendarDate(`${month}-01`);
  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><span className="brand-icon">✳</span><div><strong>entre nós</strong><small>seu espaço de planos</small></div></div>
      <p className="nav-label">ORGANIZAÇÃO</p>
      <nav>{Object.entries(areas).map(([id, item]) =>
        <button key={id} disabled={busy} className={`nav-item ${area === id ? 'selected' : ''}`} onClick={() => { if (!canNavigateArea(id)) return; setArea(id); resetForm(id); setFilters({ query: '', kind: 'todos', status: 'todos' }); }}>
          <span>{item.icon}</span>{item.label}
        </button>)}</nav>
      <div className="sidebar-bottom"><span className="nav-label">SUA CONTA</span><p className="account">{session.user.email}</p>
        <button className="link" disabled={busy} onClick={() => { if (canChangeContext()) perform(async () => { check(await client.auth.signOut()); }); }}>Sair</button></div>
    </aside>
    <main className="content">
      <header className="topbar"><div><span className="eyebrow">SEU ORGANIZADOR PESSOAL</span><h1>{areas[area].label}</h1>
        <p>{areas[area].description}</p></div><div className="space-picker">
          <label>Espaço<select value={spaceId} disabled={busy} onChange={(e) => { if (e.target.value !== spaceId && !canChangeContext()) return; changeSpace(e.target.value); setShowSharing(false); resetForm(); setFilters({ query: '', kind: 'todos', status: 'todos' }); }}>
            {!spaces.length && <option value="">Nenhum espaço</option>}
            {spaces.map((space) => <option value={space.id} key={space.id}>{space.name} · {roleLabels[space.role]}</option>)}
          </select></label>
          {active && <button className="secondary" onClick={() => setShowSharing(!showSharing)}>Compartilhamento</button>}
        </div></header>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {loading && <p className="muted" role="status">Atualizando informações…</p>}
      <section className="card space-section">
        <div><h2>Seus espaços</h2><p>Crie espaços separados para informações privadas e compartilhadas. O convite concede acesso a <strong>todas as áreas</strong> do espaço.</p></div>
        <form className="inline" onSubmit={createSpace}><input aria-label="Nome do novo espaço" placeholder="Ex.: Pessoal ou Nosso lar" maxLength="80" value={spaceName} onChange={(e) => setSpaceName(e.target.value)} required /><button disabled={busy}>Criar espaço</button></form>
        {invitations.map((invite) => <div className="invite-row" key={invite.id}><span>Você recebeu um convite · {roleLabels[invite.role]}</span><button disabled={busy} onClick={() => canChangeContext() && perform(async () => {
          const id = check(await client.rpc('accept_invitation', { invitation_id: invite.id })); changeSpace(id); resetForm();
        }, 'Convite aceito.')}>Aceitar convite</button></div>)}
      </section>
      {active && showSharing && dataSpaceId === spaceId && dataUserId === session.user.id && <section className="card sharing">
        <div className="section-title"><div><h2>Compartilhamento de {active.name}</h2><p>Permissões valem para todas as áreas deste espaço.</p></div><span className="tag">{roleLabels[active.role]}</span></div>
        <p className="muted">Participantes: {members.length}. Identificadores são exibidos até existir uma lista de perfis.</p>
        {members.map((member) => <div className="member" key={member.user_id}><span>{member.user_id === session.user.id ? 'Você' : member.user_id} · {roleLabels[member.role]}</span>
          {active.role === 'owner' && member.role !== 'owner' && <button className="link danger" disabled={busy} onClick={() => {
            if (window.confirm('Remover o acesso desta pessoa ao espaço?')) perform(async () => { check(await client.rpc('remove_member', { target_space: spaceId, target_user: member.user_id })); }, 'Acesso removido.');
          }}>Remover acesso</button>}</div>)}
        {active.role === 'owner' && <><form className="inline" onSubmit={sendInvite}>
          <input type="email" aria-label="E-mail da pessoa convidada" placeholder="E-mail da pessoa" maxLength="254" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required />
          <select aria-label="Permissão do convite" value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}><option value="viewer">Somente leitura</option><option value="editor">Pode editar</option></select>
          <button disabled={busy}>Criar convite</button></form>
          {pendingInvites.map((invite) => <div className="member" key={invite.id}><span>Convite pendente: {invite.email} · {roleLabels[invite.role]}</span><button className="link danger" disabled={busy} onClick={() => perform(async () => {
            check(await client.from('space_invitations').delete().eq('id', invite.id).select('id').single());
          }, 'Convite cancelado.')}>Cancelar</button></div>)}</>}
      </section>}
      {active && entriesStatus === 'error' && <p className="error">Não foi possível carregar os registros. Atualize a página para tentar novamente.</p>}
      {entriesMounted && <div hidden={!entriesReady}>
        <PendingTasks entries={entries} spaceId={spaceId} spaceName={active.name} onNavigate={navigatePending} disabled={busy} />
        <div className="export-row"><button className="secondary" onClick={exportSpace}>Exportar JSON do espaço</button>
          <button className="secondary" onClick={exportCsv}>Exportar CSV do espaço</button>
          <span>Registros carregados, sem criptografia; não inclui contas nem permissões e não é backup.</span></div>
        {area === 'financas' && <section className="financial-summary">
          <div className="summary-heading"><div><span className="eyebrow">VISÃO DO MÊS</span><h2>Um retrato das suas movimentações</h2></div>
            <label>Mês<input type="month" value={month} onChange={(e) => { if (e.target.value) setMonth(e.target.value); }} /></label></div>
          <FinancialDateWarning entries={areaEntries} />
          {validMonth ? <div className="metrics"><div className="metric"><span>Receitas com data válida</span><strong>{summary.income === null ? 'Valor indisponível' : currency(summary.income)}</strong></div>
            <div className="metric"><span>Despesas com data válida</span><strong>{summary.expense === null ? 'Valor indisponível' : currency(summary.expense)}</strong></div>
            <div className="metric"><span>Diferença no mês</span><strong>{summary.income === null || summary.expense === null ? 'Valor indisponível' : currency(summary.income - summary.expense)}</strong></div></div> :
            <p className="error" role="alert">Não foi possível determinar o mês. Escolha um mês válido.</p>}
          <p>Considera somente receitas e despesas com data válida neste espaço e mês. Não representa saldo bancário, patrimônio ou fatura.</p>
          <ExpenseTrend entries={areaEntries} spaceId={spaceId} month={month} today={today} ready={entriesReady} />
        </section>}
        {area === 'financas' && canEdit && <CsvImport ref={csvImportRef} existingEntries={entries} spaceId={spaceId} userId={session.user.id} disabled={busy} onImport={importEntries} />}
        {area === 'financas' && financeAccountsEnabled && <FinanceAccounts ref={financeAccountsRef} client={client} spaceId={spaceId} userId={session.user.id} canEdit={canEdit}
          onAccountsChange={() => setAccountVersion((value) => value + 1)} />}
        <AreaOverview area={area} entries={areaEntries} month={month} today={today} />
        <MonthlyCalendar key={`calendar-${spaceId}-${area}`} entries={areaEntries} area={area} today={today} />
        <CalendarExport key={`calendar-export-${spaceId}-${area}`} entries={entries} spaceId={spaceId} area={area} disabled={busy || loading} />
        <div className="workspace-grid">
          <section className="card">
            <div className="section-title"><div><span className="eyebrow">SEUS REGISTROS</span><h2>{area === 'financas' ? 'Movimentações e tarefas' : 'Planos e tarefas'}</h2></div><span className="tag">{displayed.length} registros</span></div>
            <div className="filters">
              <label>Buscar<input value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} placeholder="Título, categoria ou observação" /></label>
              <label>Tipo<select value={filters.kind} onChange={(e) => setFilters({ ...filters, kind: e.target.value })}><option value="todos">Todos</option>
                {area === 'financas' && <><option value="receita">Receita</option><option value="despesa">Despesa</option></>}
                <option value="tarefa">Tarefa</option><option value="nota">Nota</option></select></label>
              <label>Situação<select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}><option value="todos">Todos</option><option value="pendente">Tarefas pendentes</option><option value="concluida">Tarefas concluídas</option></select></label>
            </div>
            {!displayed.length && <div className="empty"><span>✳</span><h3>{areaEntries.length ? 'Nenhum registro corresponde aos filtros.' : 'Um bom começo é por aqui.'}</h3><p>{areaEntries.length ? 'Ajuste a busca ou os filtros para ver outros registros.' : 'Adicione o primeiro registro para tirar seus planos do papel.'}</p></div>}
            {displayed.map((entry) => <article className={`entry ${pendingTarget?.id === entry.id && pendingTarget.area === area && pendingTarget.spaceId === spaceId && pendingTarget.userId === session.user.id && pendingTarget.generation === contextGeneration.current ? 'entry-highlight' : ''}`}
              key={entry.id} tabIndex={-1} ref={(node) => { if (node) entryNodes.current.set(entry.id, node); else entryNodes.current.delete(entry.id); }}>
              <div className="entry-main"><span className={`entry-icon ${entry.kind}`}>{entry.kind === 'tarefa' ? '✓' : entry.kind === 'receita' ? '↗' : entry.kind === 'despesa' ? '↘' : '✎'}</span>
                <div><h3 className={entry.done && entry.kind === 'tarefa' ? 'done' : ''}>{entry.title}</h3>
                  <p>{kindLabels[entry.kind]}{entry.category ? ` · ${entry.category}` : ''}{entry.entry_date == null || entry.entry_date === '' ? '' : isCalendarDate(entry.entry_date) ? ` · ${entry.entry_date.split('-').reverse().join('/')}` : ' · Data inválida'}</p>
                  {financeAccountsEnabled && area === 'financas' && (entry.kind === 'receita' || entry.kind === 'despesa') && <p>Conta: {!entry.finance_account_id
                    ? 'Sem conta'
                    : accountsState.spaceId === spaceId && accountsState.userId === session.user.id && accountsState.status === 'ready'
                      ? accountsState.items.find((account) => account.id === entry.finance_account_id)?.name || 'não encontrada'
                      : 'indisponível'}</p>}
                  {entry.details && <p className="entry-details">{entry.details}</p>}</div></div>
              <div className="entry-actions">{entryAmountLabel(entry) !== null && <strong>{entryAmountLabel(entry)}</strong>}
                {canEdit && <div>{entry.kind === 'tarefa' && <button className="link" disabled={busy} onClick={() => toggleEntry(entry)}>{entry.done ? 'Reabrir' : 'Concluir'}</button>}
                  <button className="link" onClick={() => editEntry(entry)}>Editar</button><button className="link danger" disabled={busy} onClick={() => deleteEntry(entry)}>Excluir</button></div>}</div>
            </article>)}
          </section>
          <section className="card form-card"><span className="eyebrow">{editing ? 'ALTERAR REGISTRO' : 'NOVO REGISTRO'}</span><h2>{editing ? 'Editar' : 'Vamos organizar?'}</h2>
            {!canEdit ? <p>Seu acesso a este espaço é somente para leitura.</p> : <form className="stack" onSubmit={saveEntry}>
              <label>Tipo<select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                {area === 'financas' && <><option value="despesa">Despesa</option><option value="receita">Receita</option></>}
                <option value="tarefa">Tarefa</option><option value="nota">Nota</option>
              </select></label>
              <label>Título<input value={form.title} maxLength="120" onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: mercado, visita, reunião…" required /></label>
              <label>Categoria <span className="muted">opcional; escolha uma sugestão ou crie a sua</span><input list="category-suggestions" value={form.category} maxLength="80" onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Ex.: alimentação" /></label>
              <datalist id="category-suggestions">{suggestedCategories[area].map((category) => <option key={category} value={category} />)}</datalist>
              {(form.kind === 'receita' || form.kind === 'despesa') && <label>Valor em R$<input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0,00" required /></label>}
              {financeAccountsEnabled && area === 'financas' && (form.kind === 'receita' || form.kind === 'despesa') && <>
                <label>Conta financeira<select value={form.finance_account_id} disabled={accountsState.status !== 'ready' || accountsState.spaceId !== spaceId || accountsState.userId !== session.user.id}
                  onChange={(e) => setForm({ ...form, finance_account_id: e.target.value })}>
                  <option value="">Sem conta</option>
                  {accountsState.spaceId === spaceId && accountsState.userId === session.user.id && accountsState.items.filter((item) =>
                    !item.archived_at || item.id === entries.find((entry) => entry.id === editing)?.finance_account_id)
                    .map((item) => <option key={item.id} value={item.id}>{item.name}{item.archived_at ? ' · Arquivada' : ''}</option>)}
                </select></label>
                {accountsState.status === 'error' && <>
                  <p className="error" role="alert">Não foi possível carregar as contas. Verifique a migração e as permissões.</p>
                  <button type="button" onClick={() => setAccountVersion((value) => value + 1)}>Tentar carregar contas novamente</button>
                </>}
              </>}
              <label>Data{form.kind === 'nota' || form.kind === 'tarefa' ? ' (opcional)' : ''}<input type="date" value={form.entry_date} onChange={(e) => setForm({ ...form, entry_date: e.target.value })} /></label>
              <label>Observações <span className="muted">opcional</span><textarea rows="3" maxLength="4000" value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} /></label>
              <button disabled={busy}>{editing ? 'Salvar alterações' : 'Adicionar registro'}</button>
              {editing && <button type="button" className="secondary" onClick={() => resetForm()}>Cancelar edição</button>}
            </form>}</section>
        </div>
        <p className="footnote">Esta é uma versão inicial. Importação OFX/PDF, recorrências, cartões, aprovações, anexos, investimentos e integrações ainda não estão disponíveis. Os painéis consideram somente este espaço e não alteram registros.</p>
      </div>}
    </main>
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
