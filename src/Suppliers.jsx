import React, { useEffect, useRef, useState } from 'react';
import * as suppliersApi from './suppliersApi.js';
import { compareProposals, proposalValidity, validateProposal, validateSupplier } from './suppliers.js';

const EMPTY_PROPOSAL = { description: '', amount: '', validUntil: '' };
const PAGE_SIZE = 10;
const SUPPLIERS_INTEGRATION_BLOCKED = true;

// A trava é de módulo: sobrevive a remontagens e é compartilhada pelas
// instâncias deste componente na página. Não é persistida entre recargas.
const writeGuards = new Map();
const guardListeners = new Set();

function guardAt(client, spaceId, userId, area, create = false) {
  let spaces = writeGuards.get(client);
  if (!spaces && create) writeGuards.set(client, spaces = new Map());
  let users = spaces?.get(spaceId);
  if (!users && create) spaces.set(spaceId, users = new Map());
  let areas = users?.get(userId);
  if (!areas && create) users.set(userId, areas = new Map());
  let guard = areas?.get(area);
  if (!guard && create) areas.set(area, guard = { status: 'idle', token: null });
  return guard || null;
}

function publishGuard(guard) {
  for (const listener of guardListeners) {
    if (listener.guard === guard) listener.notify();
  }
}

function clearGuard(client, spaceId, userId, area, guard, token) {
  if (guardAt(client, spaceId, userId, area) !== guard || guard.token !== token) return false;
  // Preserve a identidade observada por todas as instâncias inscritas.
  guard.status = 'idle';
  guard.token = null;
  publishGuard(guard);
  return true;
}

// Uma chave nova em toda transição, inclusive A → B → A, impede que dados da
// instância anterior sejam exibidos antes da execução dos effects.
export default function Suppliers(props) {
  const identity = [props.client, props.spaceId, props.userId, props.sessionKey,
    props.area, props.enabled, props.api, props.today];
  const previous = useRef({ identity, generation: 0 });
  if (identity.some((value, index) => !Object.is(value, previous.current.identity[index]))) {
    previous.current = { identity, generation: previous.current.generation + 1 };
  }
  if (props.enabled !== true) return null;
  if (SUPPLIERS_INTEGRATION_BLOCKED) {
    return <section className="card" role="status" aria-label="Fornecedores indisponíveis">
      <h2>Fornecedores e propostas indisponíveis</h2>
      <p>A integração está bloqueada. Nenhuma leitura ou escrita será executada; a revisão de uma operação incerta não sobrevive a uma recarga.</p>
    </section>;
  }
  return <SuppliersView key={previous.current.generation} {...props} api={props.api || suppliersApi}
  />;
}

function amountInput(cents) {
  if (cents === null) return '';
  const padded = cents.padStart(3, '0');
  return `${padded.slice(0, -2)},${padded.slice(-2)}`;
}

function amountLabel(cents) {
  return cents === null ? 'Não informado' : `R$ ${amountInput(cents)}`;
}

// A API fornece todas as páginas, ou falha. Não interpretar leitura parcial
// como lista completa; detectar também respostas inconsistentes ou órfãs.
function checkResult(result, spaceId, area, today) {
  if (!spaceId || !['casamento', 'apartamento'].includes(area)
    || !result || !['owner', 'editor', 'viewer'].includes(result.role)
    || !Array.isArray(result.suppliers) || !Array.isArray(result.proposals)) throw new Error();
  proposalValidity(null, today);
  const suppliers = new Map();
  for (const supplier of result.suppliers) {
    if (!supplier.id || supplier.space_id !== spaceId || supplier.area !== area
      || suppliers.has(supplier.id)
      || validateSupplier({ area, name: supplier.name }).name !== supplier.name) throw new Error();
    suppliers.set(supplier.id, supplier);
  }
  const proposals = new Set();
  for (const proposal of result.proposals) {
    if (!proposal.id || proposals.has(proposal.id) || proposal.space_id !== spaceId
      || proposal.area !== area || !suppliers.has(proposal.supplier_id)
      || (proposal.amount_cents !== null && (typeof proposal.amount_cents !== 'string'
        || !/^(?:0|[1-9]\d*)$/.test(proposal.amount_cents)
        || BigInt(proposal.amount_cents) > 9000000000000n))) throw new Error();
    const validated = validateProposal({ description: proposal.description,
      amount: amountInput(proposal.amount_cents), validUntil: proposal.valid_until });
    if (validated.description !== proposal.description || validated.amount_cents !== proposal.amount_cents
      || validated.valid_until !== proposal.valid_until) throw new Error();
    proposals.add(proposal.id);
  }
  return result;
}

function SuppliersView({ client, spaceId, spaceName, userId, sessionKey, area, today, canEdit, api }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [name, setName] = useState('');
  const [supplierEdit, setSupplierEdit] = useState(null);
  const [proposalForm, setProposalForm] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [selected, setSelected] = useState([]);
  const [page, setPage] = useState(0);
  const [supplierError, setSupplierError] = useState('');
  const [proposalError, setProposalError] = useState('');
  const [, setGuardRevision] = useState(0);
  const alive = useRef(false);
  const generation = useRef(0);
  const ctx = { spaceId, userId, area };
  const writeCtx = { ...ctx, binding: data?.sessionBinding };
  const guard = guardAt(client, spaceId, userId, area);
  const uncertain = guard?.status === 'uncertain';
  const busy = guard?.status === 'inFlight';

  async function refresh() {
    const request = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const result = checkResult(await api.loadSuppliers(client, ctx), spaceId, area, today);
      if (!alive.current || request !== generation.current) return false;
      setData(result);
      setSelected((old) => old.filter((id) => result.proposals.some((proposal) => proposal.id === id)));
      setPage((old) => Math.min(old, Math.max(0, Math.ceil(result.suppliers.length / PAGE_SIZE) - 1)));
      return true;
    } catch (failure) {
      if (alive.current && request === generation.current) {
        setData(null);
        setError(failure?.kind === 'limit'
          ? 'Limite de leitura excedido: no máximo 100.000 registros por entidade. Nenhuma lista foi carregada.'
          : 'Não foi possível confirmar o acesso ou carregar fornecedores e propostas.');
      }
      return false;
    } finally {
      if (alive.current && request === generation.current) setLoading(false);
    }
  }

  useEffect(() => {
    alive.current = true;
    const subscription = {
      guard: guardAt(client, spaceId, userId, area, true),
      notify: () => setGuardRevision((revision) => revision + 1),
    };
    guardListeners.add(subscription);
    refresh();
    return () => {
      alive.current = false;
      generation.current += 1;
      guardListeners.delete(subscription);
    };
    // A instância é substituída pelo componente pai em toda troca de identidade.
  }, []);

  const writable = Boolean(data && canEdit === true && ['owner', 'editor'].includes(data.role));
  const disabled = !writable || loading || busy || uncertain;
  const originalContext = Boolean(guard && guard.status === 'uncertain');
  const counts = new Map();
  for (const proposal of data?.proposals || []) {
    counts.set(proposal.supplier_id, (counts.get(proposal.supplier_id) || 0) + 1);
  }

  async function write(operation, onSuccess, supplierDelete = false) {
    if (disabled || supplierDelete) return;
    const currentGuard = guardAt(client, spaceId, userId, area, true);
    if (currentGuard.status === 'inFlight' || currentGuard.status === 'uncertain') return;
    const token = {};
    currentGuard.status = 'inFlight';
    currentGuard.token = token;
    publishGuard(currentGuard);
    setError('');
    setNotice('');
    const request = generation.current;
    try {
      const record = await operation();
      if (!record || !record.id) throw new Error();
    } catch (failure) {
      if (currentGuard.token === token) {
        if (failure?.kind === 'rejected') {
          clearGuard(client, spaceId, userId, area, currentGuard, token);
        } else {
          currentGuard.status = 'uncertain';
          publishGuard(currentGuard);
        }
      }
      if (alive.current && request === generation.current) {
        if (failure?.kind === 'rejected') {
          setError(supplierDelete
            ? 'Exclusão recusada. O fornecedor pode ter recebido uma proposta; recarregue para conferir.'
            : 'Alteração recusada. Revise os dados e o acesso antes de tentar novamente.');
        } else {
          setReviewed(false);
          setError('Resultado desconhecido: a alteração pode ou não ter sido aplicada.');
        }
      }
      return;
    }
    try {
      if (alive.current && request === generation.current) {
        onSuccess();
        setNotice('Alteração confirmada.');
        const loaded = await refresh();
        if (alive.current && request + 1 === generation.current && !loaded) {
          setNotice('Alteração confirmada, mas não foi possível atualizar a lista.');
        }
      }
    } finally {
      clearGuard(client, spaceId, userId, area, currentGuard, token);
    }
  }

  function saveSupplier(event) {
    event.preventDefault();
    if (disabled) return;
    try {
      const value = validateSupplier({ area, name: supplierEdit ? supplierEdit.name : name });
      setSupplierError('');
      if (supplierEdit) {
        write(() => api.updateSupplier(client, writeCtx, supplierEdit.id, { name: value.name }), () => setSupplierEdit(null));
      } else {
        write(() => api.createSupplier(client, writeCtx, { name: value.name }), () => setName(''));
      }
    } catch (validation) { setSupplierError(validation.message); }
  }

  function saveProposal(event) {
    event.preventDefault();
    if (disabled || !proposalForm) return;
    try {
      const value = validateProposal(proposalForm);
      setProposalError('');
      const payload = { description: value.description, amount: proposalForm.amount, validUntil: value.valid_until };
      if (proposalForm.id) {
        write(() => api.updateProposal(client, writeCtx, proposalForm.id, payload), () => setProposalForm(null));
      } else {
        write(() => api.createProposal(client, writeCtx, proposalForm.supplierId, payload), () => setProposalForm(null));
      }
    } catch (validation) { setProposalError(validation.message); }
  }

  function select(id, checked) {
    setSelected((old) => checked ? (old.length < 10 ? [...old, id] : old) : old.filter((item) => item !== id));
  }

  let comparison = [];
  let comparisonError = false;
  if (data && selected.length >= 2) {
    try {
      const suppliers = new Map(data.suppliers.map((supplier) => [supplier.id, supplier.name]));
      comparison = compareProposals(selected.map((id) => {
        const proposal = data.proposals.find((item) => item.id === id);
        return proposal && { ...proposal, supplier_name: suppliers.get(proposal.supplier_id) };
      }), spaceId, area, today);
    } catch { comparisonError = true; }
  }

  return <section className="card stack" aria-label="Fornecedores e propostas">
    <h2>Fornecedores e propostas</h2>
    <p>{spaceName} · {area === 'casamento' ? 'Casamento' : area === 'apartamento' ? 'Apartamento' : 'Área inválida'}</p>
    <p>Não inclua contatos ou dados sensíveis nos textos livres.</p>
    {loading && <p role="status">Carregando fornecedores e propostas…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {uncertain && <div>
      <p>Recarregue e revise os dados antes de uma nova ação. A operação anterior ainda pode ser concluída; a revisão não garante que repetir seja seguro.</p>
      {!originalContext && <p>Volte ao mesmo usuário, espaço, área e client para revisar a operação pendente.</p>}
      {originalContext && <button type="button" disabled={loading || busy} onClick={async () => {
        const pending = guardAt(client, spaceId, userId, area);
        if (pending?.status === 'uncertain' && await refresh()
          && guardAt(client, spaceId, userId, area) === pending && pending.status === 'uncertain') setReviewed(true);
      }}>Recarregar para revisar</button>}
      {originalContext && reviewed && data && <button type="button" disabled={loading || busy} onClick={() => {
        const pending = guardAt(client, spaceId, userId, area);
        if (pending?.status === 'uncertain') clearGuard(client, spaceId, userId, area, pending, pending.token);
        setReviewed(false); setError('');
      }}>Revisei e quero liberar ações</button>}
    </div>}
    {!data && !loading && !uncertain && <button type="button" disabled={busy} onClick={refresh}>Recarregar</button>}
    {data && !loading && <>
      {!writable && <p>Somente leitura.</p>}
      <p>{data.suppliers.length} fornecedor(es) · {data.proposals.length} proposta(s). A leitura não é um snapshot transacional.</p>
      {writable && <form onSubmit={saveSupplier} className="stack">
        <h3>{supplierEdit ? 'Editar fornecedor' : 'Cadastrar fornecedor'}</h3>
        <label>Nome do fornecedor (até 120 caracteres)
          <input value={supplierEdit ? supplierEdit.name : name} disabled={disabled}
            onChange={(event) => supplierEdit ? setSupplierEdit({ ...supplierEdit, name: event.target.value }) : setName(event.target.value)} />
        </label>
        {data.suppliers.some((supplier) => supplier.id !== supplierEdit?.id
          && supplier.name.toLocaleLowerCase('pt-BR') === (supplierEdit ? supplierEdit.name : name).trim().toLocaleLowerCase('pt-BR'))
          && <p>Já existe um fornecedor com este nome; os registros não serão mesclados.</p>}
        {supplierError && <p role="alert">{supplierError}</p>}
        <button type="submit" disabled={disabled}>Salvar fornecedor</button>
        {supplierEdit && <button type="button" disabled={disabled} onClick={() => { setSupplierEdit(null); setSupplierError(''); }}>Cancelar edição</button>}
      </form>}
      {data.suppliers.length === 0 && <p>Nenhum fornecedor cadastrado nesta área.</p>}
      {data.suppliers.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((supplier) => <article key={supplier.id}>
        <h3>{supplier.name}</h3>
        <p>{counts.get(supplier.id) || 0} proposta(s)</p>
        {writable && <>
          <button type="button" disabled={disabled} onClick={() => { setSupplierEdit({ id: supplier.id, name: supplier.name }); setSupplierError(''); }}>Editar fornecedor</button>
          <button type="button" disabled onClick={() => {}}>Excluir fornecedor</button>
          <p>Exclusão de fornecedores bloqueada até decisão de produto.</p>
          <button type="button" disabled={disabled} onClick={() => {
            setProposalForm({ ...EMPTY_PROPOSAL, supplierId: supplier.id }); setProposalError('');
          }}>Nova proposta</button>
        </>}
        {data.proposals.filter((proposal) => proposal.supplier_id === supplier.id).map((proposal) => <div key={proposal.id}>
          <p>{proposal.description} · {amountLabel(proposal.amount_cents)} · {proposal.valid_until || 'Não informada'} · {proposalValidity(proposal.valid_until, today)}</p>
          <label><input type="checkbox" checked={selected.includes(proposal.id)}
            disabled={!selected.includes(proposal.id) && selected.length >= 10}
            onChange={(event) => select(proposal.id, event.target.checked)} /> Selecionar para comparação</label>
          {writable && <>
            <button type="button" disabled={disabled} onClick={() => {
              setProposalForm({ id: proposal.id, supplierId: supplier.id, description: proposal.description,
                amount: amountInput(proposal.amount_cents), validUntil: proposal.valid_until || '' }); setProposalError('');
            }}>Editar proposta</button>
            <button type="button" disabled={disabled} onClick={() => setConfirm({ type: 'proposal', id: proposal.id, label: proposal.description })}>Excluir proposta</button>
          </>}
        </div>)}
      </article>)}
      {data.suppliers.length > PAGE_SIZE && <nav aria-label="Páginas de fornecedores">
        <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>
        <span> Página {page + 1} de {Math.ceil(data.suppliers.length / PAGE_SIZE)} </span>
        <button type="button" disabled={(page + 1) * PAGE_SIZE >= data.suppliers.length} onClick={() => setPage(page + 1)}>Próxima</button>
      </nav>}
      <h3>Comparação ({selected.length}/10)</h3>
      {selected.length < 2 && <p>Selecione de 2 a 10 propostas.</p>}
      {comparisonError && <p role="alert">Não foi possível comparar as propostas neste contexto.</p>}
      {comparison.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
        {comparison.map((proposal) => <article key={proposal.id}>
          <h4>{proposal.supplier_name}</h4>
          <p>{proposal.description}</p><p>{amountLabel(proposal.amount_cents)}</p>
          <p>{proposal.valid_until || 'Não informada'} · {proposal.validity}</p>
        </article>)}
      </div>}
      {writable && proposalForm && <form onSubmit={saveProposal} className="stack">
        <h3>{proposalForm.id ? 'Editar proposta' : 'Nova proposta'}</h3>
        <label>Descrição (até 4.000 caracteres)<textarea disabled={disabled} value={proposalForm.description}
          onChange={(event) => setProposalForm({ ...proposalForm, description: event.target.value })} /></label>
        <label>Valor em reais (opcional)<input disabled={disabled} value={proposalForm.amount}
          onChange={(event) => setProposalForm({ ...proposalForm, amount: event.target.value })} /></label>
        <label>Validade (opcional)<input type="date" disabled={disabled} value={proposalForm.validUntil}
          onChange={(event) => setProposalForm({ ...proposalForm, validUntil: event.target.value })} /></label>
        {proposalError && <p role="alert">{proposalError}</p>}
        <button type="submit" disabled={disabled}>Salvar proposta</button>
        <button type="button" disabled={disabled} onClick={() => { setProposalForm(null); setProposalError(''); }}>Cancelar proposta</button>
      </form>}
      {writable && confirm && <div>
        <p>Confirma a exclusão de {confirm.type === 'supplier' ? 'fornecedor' : 'proposta'}: {confirm.label}?</p>
        <button type="button" disabled={disabled || (confirm.type === 'supplier' && Boolean(counts.get(confirm.id)))}
          onClick={() => write(() => confirm.type === 'supplier'
            ? api.deleteSupplier(client, writeCtx, confirm.id) : api.deleteProposal(client, writeCtx, confirm.id),
          () => setConfirm(null), confirm.type === 'supplier')}>Confirmar exclusão</button>
        <button type="button" disabled={disabled} onClick={() => setConfirm(null)}>Cancelar exclusão</button>
        {confirm.type === 'supplier' && Boolean(counts.get(confirm.id)) && <p>Exclusão bloqueada: este fornecedor possui propostas.</p>}
      </div>}
    </>}
  </section>;
}
