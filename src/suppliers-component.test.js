import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithOxc } from 'vite';

// Harness local de hooks: não substitui testes em navegador/React DOM.
const fakeReact = `const h = globalThis.__suppliersHooks;
export const useState = (...a) => h.useState(...a);
export const useRef = (...a) => h.useRef(...a);
export const useEffect = (...a) => h.useEffect(...a);
export default { createElement: (type, props, ...children) =>
  ({ type, props: { ...props, children: children.flat(Infinity) } }) };`;
const url = (source) => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
let source = await readFile(new URL('./Suppliers.jsx', import.meta.url), 'utf8');
const compileComponent = async (componentSource) => {
  componentSource = componentSource.replace("'react'", JSON.stringify(url(fakeReact)))
  .replace("'./suppliersApi.js'", JSON.stringify(url('export const placeholder = true;')))
  .replace("'./suppliers.js'", JSON.stringify(new URL('./suppliers.js', import.meta.url).href));
  const compiled = await transformWithOxc(componentSource, 'Suppliers.jsx', { jsx: { runtime: 'classic' } });
  return import(url(compiled.code));
};
const testSource = source.replace('const SUPPLIERS_INTEGRATION_BLOCKED = true;',
  'const SUPPLIERS_INTEGRATION_BLOCKED = false;');
assert.notEqual(testSource, source, 'A trava fixa precisa existir no componente');
globalThis.__suppliersHooks = {};
const [{ default: Suppliers }, { default: ProductionSuppliers }] = await Promise.all([
  compileComponent(testSource), compileComponent(source),
]);

function harness(initialProps, Component = Suppliers) {
  let props = initialProps;
  let current;
  const parent = { hooks: [] };
  let child;
  let childKey;
  let tree;
  function activateHooks() {
    Object.assign(globalThis.__suppliersHooks, {
    useState(initial) {
      const state = current;
      const index = state.index++;
      if (!(index in state.hooks)) state.hooks[index] = initial;
      return [state.hooks[index], (value) => {
        state.hooks[index] = typeof value === 'function' ? value(state.hooks[index]) : value;
      }];
    },
    useRef(initial) {
      const index = current.index++;
      return current.hooks[index] ||= { current: initial };
    },
    useEffect(effect) {
      const state = current;
      const index = state.index++;
      if (!(index in state.hooks)) state.effects.push(() => { state.hooks[index] = effect(); });
    },
    });
  }
  function invoke(state, component, componentProps) {
    current = state;
    state.index = 0;
    state.effects = [];
    const result = component(componentProps);
    for (const effect of state.effects) effect();
    return result;
  }
  function render(nextProps = props) {
    activateHooks();
    props = nextProps;
    const element = invoke(parent, Component, props);
    const key = element?.props.key;
    if (!element || !child || key !== childKey) {
      if (child) for (const hook of child.hooks) if (typeof hook === 'function') hook();
      child = element ? { hooks: [] } : null;
      childKey = key;
    }
    tree = element && typeof element.type === 'function'
      ? invoke(child, element.type, element.props) : element;
    return tree;
  }
  function unmount() {
    if (child) for (const hook of child.hooks) if (typeof hook === 'function') hook();
    child = null;
  }
  return { render, unmount };
}

function all(node, predicate, result = []) {
  if (!node || typeof node !== 'object') return result;
  if (predicate(node)) result.push(node);
  for (const child of node.props?.children || []) all(child, predicate, result);
  return result;
}
function text(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  return (node?.props?.children || []).map(text).join('');
}
function button(tree, label) {
  const node = all(tree, (item) => item.type === 'button' && text(item) === label)[0];
  assert.ok(node, `Botão não encontrado: ${label}`);
  return node;
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const base = { client: {}, spaceId: 's', userId: 'u', sessionKey: 'sessão',
  spaceName: 'Espaço', area: 'casamento', today: '2026-12-22', enabled: true, canEdit: true };
const supplier = (id) => ({ id, space_id: 's', area: 'casamento', name: `Fornecedor ${id}` });
const proposal = (id, supplierId, cents) => ({ id, supplier_id: supplierId, space_id: 's',
  area: 'casamento', description: `Proposta ${id}`, amount_cents: cents, valid_until: null });

test('componente exportado mantém integração e escritas incondicionalmente bloqueadas', async () => {
  let calls = 0;
  const api = { loadSuppliers: async () => { calls += 1; return {}; },
    createSupplier: async () => { calls += 1; return { id: 'x' }; } };
  const h = harness({ ...base, enabled: true, api }, ProductionSuppliers);
  const tree = h.render();
  assert.match(text(tree), /integração está bloqueada/);
  assert.match(text(tree), /Nenhuma leitura ou escrita será executada/);
  assert.equal(calls, 0);
});

test('componente bloqueado fica oculto quando não está explicitamente habilitado', () => {
  let calls = 0;
  const api = { loadSuppliers: () => { calls += 1; }, createSupplier: () => { calls += 1; } };
  const h = harness({ ...base, enabled: false, api }, ProductionSuppliers);
  for (const enabled of [false, undefined, 'true', null]) {
    assert.equal(h.render({ ...base, enabled, api }), null);
  }
  assert.match(text(h.render({ ...base, enabled: true, api })), /integração está bloqueada/);
  assert.equal(calls, 0);
});

test('flag estrita, permissões e validação de contexto da leitura', async () => {
  let calls = 0;
  const api = { loadSuppliers: async () => { calls += 1; return { role: 'viewer', suppliers: [supplier('1')], proposals: [] }; } };
  const h = harness({ ...base, enabled: 'true', api });
  assert.equal(h.render(), null);
  assert.equal(calls, 0);
  h.render({ ...base, api });
  await settle();
  let tree = h.render();
  assert.match(text(tree), /Somente leitura/);
  assert.equal(all(tree, (item) => item.type === 'form').length, 0);
  const bad = { loadSuppliers: async () => ({ role: 'owner', suppliers: [{ ...supplier('1'), space_id: 'outro' }], proposals: [] }) };
  h.render({ ...base, api: bad });
  await settle();
  tree = h.render();
  assert.doesNotMatch(text(tree), /Fornecedor 1/);
  assert.match(text(tree), /Não foi possível confirmar/);
});

test('troca A → B → A ignora resultados tardios e limpa antes do effect', async () => {
  const requests = [];
  const api = { loadSuppliers: () => { const request = deferred(); requests.push(request); return request.promise; } };
  const h = harness({ ...base, api });
  h.render();
  requests[0].resolve({ role: 'owner', suppliers: [supplier('antigo')], proposals: [] });
  await settle();
  assert.match(text(h.render()), /Fornecedor antigo/);
  let tree = h.render({ ...base, area: 'apartamento', api });
  assert.doesNotMatch(text(tree), /Fornecedor antigo/);
  tree = h.render({ ...base, api });
  assert.doesNotMatch(text(tree), /Fornecedor antigo/);
  requests[1].resolve({ role: 'owner', suppliers: [], proposals: [] });
  requests[2].resolve({ role: 'viewer', suppliers: [supplier('novo')], proposals: [] });
  await settle();
  tree = h.render();
  assert.match(text(tree), /Fornecedor novo/);
  assert.doesNotMatch(text(tree), /Fornecedor antigo/);
});

test('seleção entre páginas conserva nulo, zero e comparação sem soma', async () => {
  const suppliers = Array.from({ length: 11 }, (_, i) => supplier(String(i)));
  const api = { loadSuppliers: async () => ({ role: 'viewer', suppliers,
    proposals: [proposal('a', '0', null), proposal('b', '10', '0')] }) };
  const h = harness({ ...base, api });
  h.render();
  await settle();
  let tree = h.render();
  all(tree, (item) => item.type === 'input' && item.props.type === 'checkbox')[0].props.onChange({ target: { checked: true } });
  tree = h.render();
  button(tree, 'Próxima').props.onClick();
  tree = h.render();
  all(tree, (item) => item.type === 'input' && item.props.type === 'checkbox')[0].props.onChange({ target: { checked: true } });
  tree = h.render();
  assert.match(text(tree), /Comparação \(2\/10\)/);
  assert.match(text(tree), /Não informado/);
  assert.match(text(tree), /R\$ 0,00/);
  assert.doesNotMatch(text(tree), /Total/);
});

test('duplo envio e resultado ambíguo exigem revisão explícita, sem retry', async () => {
  let writes = 0;
  let reads = 0;
  const pending = deferred();
  const api = { loadSuppliers: async () => { reads += 1; return { role: 'owner', suppliers: [], proposals: [] }; },
    createSupplier: () => { writes += 1; return pending.promise; } };
  const h = harness({ ...base, api });
  h.render();
  await settle();
  let tree = h.render();
  all(tree, (item) => item.type === 'input')[0].props.onChange({ target: { value: 'Nome' } });
  tree = h.render();
  const form = all(tree, (item) => item.type === 'form')[0];
  form.props.onSubmit({ preventDefault() {} });
  form.props.onSubmit({ preventDefault() {} });
  assert.equal(writes, 1);
  pending.reject({ kind: 'uncertain', message: 'não exibir' });
  await settle();
  tree = h.render();
  assert.match(text(tree), /Resultado desconhecido/);
  assert.doesNotMatch(text(tree), /não exibir/);
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, true);
  await button(tree, 'Recarregar para revisar').props.onClick();
  tree = h.render();
  assert.equal(reads, 2);
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, true);
  button(tree, 'Revisei e quero liberar ações').props.onClick();
  tree = h.render();
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, false);
  assert.equal(all(tree, (item) => item.type === 'input')[0].props.value, 'Nome');
  assert.equal(writes, 1);
});

test('incerteza permanece isolada por contexto e só pode ser revisada no contexto original', async () => {
  let writes = 0;
  const pending = deferred();
  const api = {
    loadSuppliers: async () => ({ role: 'owner', suppliers: [], proposals: [] }),
    createSupplier: () => { writes += 1; return pending.promise; },
  };
  const h = harness({ ...base, api });
  h.render(); await settle();
  let tree = h.render();
  all(tree, (item) => item.type === 'input')[0].props.onChange({ target: { value: 'Nome' } });
  tree = h.render();
  all(tree, (item) => item.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  pending.reject({ kind: 'uncertain' });
  await settle();
  h.render();
  h.render({ ...base, area: 'apartamento', api });
  await settle();
  tree = h.render();
  assert.doesNotMatch(text(tree), /Recarregue e revise os dados/);
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, false);
  assert.equal(all(tree, (item) => item.type === 'button' && text(item) === 'Recarregar para revisar').length, 0);
  h.render({ ...base, api });
  await settle();
  tree = h.render();
  assert.match(text(tree), /Recarregue e revise os dados/);
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, true);
  assert.equal(all(tree, (item) => item.type === 'input')[0].props.value, '');
  await button(tree, 'Recarregar para revisar').props.onClick();
  tree = h.render();
  button(tree, 'Revisei e quero liberar ações').props.onClick();
  tree = h.render();
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, false);
  assert.equal(writes, 1);
});

test('troca de sessionKey durante gravação em voo bloqueia o mesmo contexto', async () => {
  const pending = deferred();
  const api = { loadSuppliers: async () => ({ role: 'owner', suppliers: [], proposals: [] }),
    createSupplier: () => pending.promise };
  const h = harness({ ...base, api });
  h.render(); await settle();
  let tree = h.render();
  all(tree, (item) => item.type === 'input')[0].props.onChange({ target: { value: 'Nome' } });
  tree = h.render();
  all(tree, (item) => item.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  h.render({ ...base, sessionKey: 'sessão-nova', api });
  await settle();
  tree = h.render();
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, true);
  pending.resolve({ id: 'feito' });
  await settle();
  tree = h.render();
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, false);
  assert.doesNotMatch(text(tree), /Alteração confirmada/);
});

test('remontagem durante voo mantém a trava compartilhada e ignora resposta na nova instância', async () => {
  const pending = deferred();
  let writes = 0;
  let reads = 0;
  const api = {
    loadSuppliers: async () => { reads += 1; return { role: 'owner', suppliers: [], proposals: [] }; },
    createSupplier: () => { writes += 1; return pending.promise; },
  };
  const h = harness({ ...base, api });
  h.render(); await settle();
  let tree = h.render();
  all(tree, (item) => item.type === 'input')[0].props.onChange({ target: { value: 'Rascunho antigo' } });
  tree = h.render();
  all(tree, (item) => item.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  assert.equal(writes, 1);

  h.render({ ...base, sessionKey: 'sessão-trocada', api });
  await settle();
  tree = h.render();
  assert.equal(reads, 2);
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, true);
  assert.equal(all(tree, (item) => item.type === 'input')[0].props.value, '');
  pending.resolve({ id: 'feito' });
  await settle();
  tree = h.render();
  assert.doesNotMatch(text(tree), /Alteração confirmada/);
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, false);
  assert.equal(writes, 1);
});

test('resultado incerto sobrevive remontagem e permite revisão no mesmo client/contexto após troca de sessão', async () => {
  const pending = deferred();
  let binding;
  const api = {
    loadSuppliers: async () => ({ role: 'owner', suppliers: [], proposals: [], sessionBinding: 'binding-atual' }),
    createSupplier: (_client, ctx) => { binding = ctx.binding; return pending.promise; },
  };
  const h = harness({ ...base, api });
  h.render(); await settle();
  let tree = h.render();
  all(tree, (item) => item.type === 'input')[0].props.onChange({ target: { value: 'Nome' } });
  tree = h.render();
  all(tree, (item) => item.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  pending.reject({ kind: 'uncertain' });
  await settle();
  assert.equal(binding, 'binding-atual');
  h.render({ ...base, sessionKey: 'sessão-nova', api });
  await settle();
  tree = h.render();
  assert.match(text(tree), /Recarregue e revise os dados/);
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, true);
  assert.equal(all(tree, (item) => item.type === 'input')[0].props.value, '');
  await button(tree, 'Recarregar para revisar').props.onClick();
  tree = h.render();
  button(tree, 'Revisei e quero liberar ações').props.onClick();
  tree = h.render();
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, false);
});

test('desmontagem completa e nova raiz preservam voo e incerteza na mesma página', async () => {
  const pending = deferred();
  let writes = 0;
  const api = {
    loadSuppliers: async () => ({ role: 'owner', suppliers: [], proposals: [] }),
    createSupplier: () => { writes += 1; return pending.promise; },
  };
  const first = harness({ ...base, api });
  first.render(); await settle();
  let tree = first.render();
  all(tree, (item) => item.type === 'input')[0].props.onChange({ target: { value: 'Rascunho' } });
  tree = first.render();
  all(tree, (item) => item.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  first.unmount();
  const second = harness({ ...base, sessionKey: 'renovada', api });
  second.render(); await settle();
  tree = second.render();
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, true);
  assert.equal(all(tree, (item) => item.type === 'input')[0].props.value, '');
  pending.reject({ kind: 'uncertain' }); await settle();
  tree = second.render();
  assert.match(text(tree), /Recarregue e revise os dados/);
  assert.equal(button(tree, 'Salvar fornecedor').props.disabled, true);
  await button(tree, 'Recarregar para revisar').props.onClick();
  tree = second.render();
  button(tree, 'Revisei e quero liberar ações').props.onClick();
  assert.equal(button(second.render(), 'Salvar fornecedor').props.disabled, false);
  assert.equal(writes, 1);
  second.unmount();
});

test('duas instâncias não podem gravar simultaneamente no mesmo contexto', async () => {
  const pending = deferred();
  let writes = 0;
  const api = { loadSuppliers: async () => ({ role: 'owner', suppliers: [], proposals: [] }),
    createSupplier: () => { writes += 1; return pending.promise; } };
  const first = harness({ ...base, api });
  const second = harness({ ...base, api });
  first.render(); second.render();
  await settle();
  let firstTree = first.render();
  let secondTree = second.render();
  all(firstTree, (item) => item.type === 'input')[0].props.onChange({ target: { value: 'Primeiro' } });
  firstTree = first.render();
  all(firstTree, (item) => item.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  const staleSecondSubmit = all(secondTree, (item) => item.type === 'form')[0].props.onSubmit;
  staleSecondSubmit({ preventDefault() {} });
  secondTree = second.render();
  assert.equal(button(secondTree, 'Salvar fornecedor').props.disabled, true);
  assert.equal(writes, 1);
  pending.resolve({ id: 'feito' });
  await settle();
  secondTree = second.render();
  assert.equal(button(secondTree, 'Salvar fornecedor').props.disabled, false);
});

test('limite explícito não é exibido como lista vazia', async () => {
  const api = { loadSuppliers: async () => { throw { kind: 'limit' }; } };
  const h = harness({ ...base, api });
  h.render(); await settle();
  const tree = h.render();
  assert.match(text(tree), /100.000 registros por entidade/);
  assert.doesNotMatch(text(tree), /Nenhum fornecedor cadastrado/);
});

test('exclusões exigem confirmação e fornecedor com proposta permanece bloqueado', async () => {
  let deletes = 0;
  const api = { loadSuppliers: async () => ({ role: 'editor', suppliers: [supplier('1')],
    proposals: [proposal('a', '1', null)] }),
  deleteProposal: async () => { deletes += 1; return { id: 'a' }; } };
  const h = harness({ ...base, api });
  h.render();
  await settle();
  let tree = h.render();
  assert.equal(button(tree, 'Excluir fornecedor').props.disabled, true);
  assert.match(text(tree), /Exclusão de fornecedores bloqueada até decisão de produto/);
  button(tree, 'Excluir proposta').props.onClick();
  tree = h.render();
  assert.match(text(tree), /Confirma a exclusão de proposta: Proposta a/);
  button(tree, 'Cancelar exclusão').props.onClick();
  tree = h.render();
  assert.equal(deletes, 0);
  button(tree, 'Excluir proposta').props.onClick();
  tree = h.render();
  button(tree, 'Confirmar exclusão').props.onClick();
  await settle();
  assert.equal(deletes, 1);
});

test('exclusão de fornecedor vazio permanece bloqueada até decisão de produto', async () => {
  let deletes = 0;
  const api = { loadSuppliers: async () => ({ role: 'owner', suppliers: [supplier('vazio')], proposals: [] }),
    deleteSupplier: async () => { deletes += 1; return { id: 'vazio' }; } };
  const h = harness({ ...base, api });
  h.render(); await settle();
  let tree = h.render();
  const deleteButton = button(tree, 'Excluir fornecedor');
  assert.equal(deleteButton.props.disabled, true);
  assert.match(text(tree), /Exclusão de fornecedores bloqueada até decisão de produto/);
  deleteButton.props.onClick();
  tree = h.render();
  assert.doesNotMatch(text(tree), /Confirma a exclusão de fornecedor/);
  assert.equal(deletes, 0);
});

test('corrida de FK recusada não expõe erro; sucesso com recarga falha é distinto', async () => {
  let reads = 0;
  let deletes = 0;
  const api = {
    loadSuppliers: async () => {
      reads += 1;
      if (reads > 1) throw new Error('segredo de rede');
      return { role: 'owner', suppliers: [supplier('1')], proposals: [proposal('p', '1', null)] };
    },
    deleteProposal: async () => { deletes += 1; throw { kind: 'rejected', message: 'detalhe FK' }; },
    createSupplier: async () => ({ id: 'novo' }),
  };
  const h = harness({ ...base, api });
  h.render();
  await settle();
  let tree = h.render();
  button(tree, 'Excluir proposta').props.onClick();
  tree = h.render();
  button(tree, 'Confirmar exclusão').props.onClick();
  await settle();
  tree = h.render();
  assert.equal(deletes, 1);
  assert.match(text(tree), /Alteração recusada/);
  assert.doesNotMatch(text(tree), /detalhe FK/);
  all(tree, (item) => item.type === 'input')[0].props.onChange({ target: { value: 'Novo' } });
  tree = h.render();
  all(tree, (item) => item.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  await settle();
  tree = h.render();
  assert.match(text(tree), /Alteração confirmada, mas não foi possível atualizar a lista/);
  assert.doesNotMatch(text(tree), /segredo de rede/);
});
