import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithOxc } from 'vite';

// Harness local de hooks, como nos demais testes de componentes do projeto.
// Não substitui um teste com React DOM.
const url = (source) => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const react = url(`
const h = globalThis.__unsavedHooks;
export const forwardRef = (render) => ({ render });
export const useState = (...args) => h.useState(...args);
export const useRef = (...args) => h.useRef(...args);
export const useEffect = (...args) => h.useEffect(...args);
export const useMemo = (fn) => fn();
export const useImperativeHandle = (...args) => h.useImperativeHandle(...args);
export default { createElement: (type, props, ...children) =>
  ({ type, props: { ...props, children: children.flat(Infinity) } }) };
`);
const financeMock = url(`
export { ACCOUNT_TYPES, validateAccount } from ${JSON.stringify(new URL('./financeAccounts.js', import.meta.url).href)};
export const loadFinanceAccounts = (...args) => globalThis.__financeApi.load(...args);
export const createFinanceAccount = (...args) => globalThis.__financeApi.create(...args);
export const renameFinanceAccount = (...args) => globalThis.__financeApi.rename(...args);
export const archiveFinanceAccount = (...args) => globalThis.__financeApi.archive(...args);
`);
async function compile(file) {
  let source = await readFile(new URL(`./${file}`, import.meta.url), 'utf8');
  source = source.replace("'react'", JSON.stringify(react))
    .replace("'./financeAccounts.js'", JSON.stringify(financeMock))
    .replace("'./domain.js'", JSON.stringify(new URL('./domain.js', import.meta.url).href))
    .replace("'./csvImport.js'", JSON.stringify(new URL('./csvImport.js', import.meta.url).href));
  const compiled = await transformWithOxc(source, file, { jsx: { runtime: 'classic' } });
  return (await import(url(compiled.code))).default;
}
globalThis.__unsavedHooks = {};
const [CsvImport, FinanceAccounts] = await Promise.all([compile('CsvImport.jsx'), compile('FinanceAccounts.jsx')]);

function harness(Component, initialProps) {
  const ref = { current: null };
  let props = initialProps;
  let child;
  let key;
  let current;
  let tree;
  function installHooks() { Object.assign(globalThis.__unsavedHooks, {
    useState(initial) {
      const state = current;
      const index = state.index++;
      if (!(index in state.hooks)) state.hooks[index] = typeof initial === 'function' ? initial() : initial;
      return [state.hooks[index], (value) => {
        state.hooks[index] = typeof value === 'function' ? value(state.hooks[index]) : value;
      }];
    },
    useRef(initial) {
      const index = current.index++;
      return current.hooks[index] ||= { current: initial };
    },
    useEffect(effect, deps) {
      const state = current;
      const index = state.index++;
      const old = state.hooks[index];
      if (!old || deps.some((value, i) => value !== old.deps[i])) {
        state.effects.push(() => {
          old?.cleanup?.();
          state.hooks[index] = { deps, cleanup: effect() };
        });
      }
    },
    useImperativeHandle(target, create) {
      const state = current;
      const index = state.index++;
      state.effects.push(() => {
        target.current = create();
        state.hooks[index] = { cleanup: () => { target.current = null; } };
      });
    },
  }); }
  function cleanup() {
    if (child) for (const hook of child.hooks) hook?.cleanup?.();
  }
  function render(nextProps = props) {
    installHooks();
    props = nextProps;
    const element = Component.render(props, ref);
    if (!child || key !== element.props.key) {
      cleanup();
      child = { hooks: [] };
      key = element.props.key;
    }
    current = child;
    child.index = 0;
    child.effects = [];
    tree = element.type.render(element.props, element.props.ref);
    for (const effect of child.effects) effect();
    return tree;
  }
  return { ref, render, unmount: cleanup };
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
function field(tree, label) {
  const node = all(tree, (item) => item.type === 'label' && text(item).startsWith(label))[0];
  assert.ok(node, `Campo não encontrado: ${label}`);
  return all(node, (item) => item.type === 'input' || item.type === 'select')[0];
}
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const settle = () => new Promise((resolve) => setImmediate(resolve));
const csvProps = { existingEntries: [], spaceId: 's', userId: 'u', onImport: async () => {} };
const csvText = 'data;tipo;titulo;categoria;valor\n2026-01-01;despesa;Teste;;1';
const file = (textValue) => ({
  name: 'teste.csv', size: textValue.length,
  arrayBuffer: async () => new TextEncoder().encode(textValue).buffer,
});
const changeFile = (tree, inputFile) => field(tree, 'Arquivo CSV').props.onChange({
  target: { files: [inputFile], value: 'teste.csv' },
});
const risk = (h) => h.ref.current.hasUnsavedChanges();
const navigationBlocked = (h) => h.ref.current.isNavigationBlocked();
const change = (tree, label, value) => field(tree, label).props.onChange({ target: { value } });
const submitAccount = (tree) => all(tree, (item) => item.type === 'form')[0]
  .props.onSubmit({ preventDefault() {} });

test('CSV: ausência de prévia, leitura em curso, prévia inválida e troca de contexto', async () => {
  const h = harness(CsvImport, csvProps);
  let tree = h.render();
  assert.equal(risk(h), false);
  const reading = deferred();
  const pending = changeFile(tree, { name: 'invalido.csv', size: 10, arrayBuffer: () => reading.promise });
  h.render();
  assert.equal(risk(h), true);
  reading.resolve(new TextEncoder().encode('data;tipo;titulo;categoria;valor\ninválido;despesa;A;;1').buffer);
  await pending;
  tree = h.render();
  assert.match(text(tree), /1 inválidas/);
  assert.equal(risk(h), true);
  h.render({ ...csvProps, spaceId: 'outro' });
  assert.equal(risk(h), false);
  h.unmount();
  assert.equal(h.ref.current, null);
});

test('CSV: falha de leitura não deixa prévia; importação em curso e falha preservam risco', async () => {
  const importing = deferred();
  const h = harness(CsvImport, { ...csvProps, onImport: () => importing.promise });
  let tree = h.render();
  await changeFile(tree, { name: 'erro', size: 1, arrayBuffer: async () => { throw Error(); } });
  tree = h.render();
  assert.equal(risk(h), false);
  await changeFile(tree, file(csvText));
  tree = h.render();
  assert.equal(risk(h), true);
  all(tree, (item) => item.type === 'input' && item.props.type === 'checkbox')[0]
    .props.onChange({ target: { checked: true } });
  tree = h.render();
  const pending = button(tree, 'Confirmar importação (1)').props.onClick();
  h.render();
  assert.equal(risk(h), true);
  importing.reject(Error());
  await pending;
  tree = h.render();
  assert.equal(risk(h), true);
  assert.match(text(tree), /Não foi possível confirmar/);
});

test('CSV: importação confirmada remove risco', async () => {
  const h = harness(CsvImport, csvProps);
  let tree = h.render();
  await changeFile(tree, file(csvText));
  tree = h.render();
  all(tree, (item) => item.type === 'input' && item.props.type === 'checkbox')[0]
    .props.onChange({ target: { checked: true } });
  tree = h.render();
  await button(tree, 'Confirmar importação (1)').props.onClick();
  h.render();
  assert.equal(risk(h), false);
});

const account = { id: 'a', name: 'Conta', type: 'dinheiro', institution: '', archived_at: null };
const financeProps = { client: {}, spaceId: 's', userId: 'u', canEdit: true };
const loaded = { role: 'owner', accounts: [account] };
function financeApi(overrides = {}) {
  globalThis.__financeApi = {
    load: async () => loaded,
    create: async () => account,
    rename: async () => account,
    archive: async () => account,
    ...overrides,
  };
}
async function ready(h) {
  h.render();
  await settle();
  return h.render();
}

test('Contas: carregamento sem rascunho e campos do rascunho inclusive tipo', async () => {
  const loading = deferred();
  financeApi({ load: () => loading.promise });
  const h = harness(FinanceAccounts, financeProps);
  h.render();
  assert.equal(risk(h), false);
  loading.resolve(loaded);
  await settle();
  let tree = h.render();
  assert.equal(risk(h), false);
  for (const [label, value, initial] of [
    ['Nome', 'Nova', ''], ['Instituição', 'Banco', ''], ['Tipo', 'poupanca', 'dinheiro'],
  ]) {
    change(tree, label, value);
    tree = h.render();
    assert.equal(risk(h), true, label);
    change(tree, label, initial);
    tree = h.render();
    assert.equal(risk(h), false, label);
  }
  h.unmount();
  assert.equal(h.ref.current, null);
});

test('Contas: edição aberta sem alteração não é risco; cancelar ou restaurar limpa', async () => {
  financeApi();
  const h = harness(FinanceAccounts, financeProps);
  let tree = await ready(h);
  button(tree, 'Renomear').props.onClick();
  tree = h.render();
  assert.equal(risk(h), false);
  change(tree, 'Novo nome', 'Outro');
  tree = h.render();
  assert.equal(risk(h), true);
  change(tree, 'Novo nome', 'Conta');
  tree = h.render();
  assert.equal(risk(h), false);
  change(tree, 'Novo nome', 'Outro');
  tree = h.render();
  button(tree, 'Cancelar').props.onClick();
  h.render();
  assert.equal(risk(h), false);
});

test('Contas: operação em curso e resultado incerto até revisão explícita', async () => {
  const write = deferred();
  financeApi({ archive: () => write.promise });
  const h = harness(FinanceAccounts, financeProps);
  let tree = await ready(h);
  button(tree, 'Arquivar').props.onClick();
  tree = h.render();
  assert.equal(risk(h), false);
  button(tree, 'Confirmar arquivamento').props.onClick();
  tree = h.render();
  assert.equal(risk(h), true);
  write.reject(Error());
  await settle();
  tree = h.render();
  assert.equal(risk(h), true);
  await button(tree, 'Recarregar para conferir').props.onClick();
  tree = h.render();
  assert.equal(risk(h), true);
  button(tree, 'Conferi e quero liberar nova tentativa').props.onClick();
  h.render();
  assert.equal(risk(h), false);
});

test('Contas: criação confirmada mantém risco até terminar atualização da lista', async () => {
  const write = deferred();
  const refresh = deferred();
  let reads = 0;
  financeApi({
    load: () => (++reads === 1 ? Promise.resolve(loaded) : refresh.promise),
    create: () => write.promise,
  });
  const h = harness(FinanceAccounts, financeProps);
  let tree = await ready(h);
  change(tree, 'Nome', 'Nova');
  tree = h.render();
  all(tree, (item) => item.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  tree = h.render();
  assert.equal(risk(h), true);
  write.resolve(account);
  await settle();
  h.render();
  assert.equal(risk(h), true);
  refresh.resolve(loaded);
  await settle();
  h.render();
  assert.equal(risk(h), false);
});

test('Contas: troca de espaço reinicia rascunho e ref aponta ao novo componente', async () => {
  financeApi();
  const h = harness(FinanceAccounts, financeProps);
  let tree = await ready(h);
  change(tree, 'Tipo', 'poupanca');
  h.render();
  assert.equal(risk(h), true);
  h.render({ ...financeProps, spaceId: 'outro' });
  assert.equal(risk(h), false);
  await settle();
  h.render();
  assert.equal(risk(h), false);
});

test('Contas: escrita compartilhada sobrevive à remontagem e impede submissão concorrente', async () => {
  const pending = deferred();
  const props = { ...financeProps, client: {} };
  let writes = 0;
  let reads = 0;
  let callbacks = 0;
  financeApi({
    load: async () => { reads += 1; return loaded; },
    create: () => { writes += 1; return pending.promise; },
  });
  const first = harness(FinanceAccounts, { ...props, onAccountsChange: () => { callbacks += 1; } });
  let tree = await ready(first);
  change(tree, 'Nome', 'Teste');
  tree = first.render();
  assert.equal(navigationBlocked(first), false);
  submitAccount(tree);
  assert.equal(navigationBlocked(first), true);
  first.unmount();

  const second = harness(FinanceAccounts, props);
  tree = await ready(second);
  assert.equal(navigationBlocked(second), true);
  assert.equal(risk(second), true);
  assert.equal(button(tree, 'Cadastrar conta').props.disabled, true);
  // Mesmo um submit disparado sem respeitar o botão desabilitado não escreve.
  change(tree, 'Nome', 'Outra');
  tree = second.render();
  submitAccount(tree);
  assert.equal(writes, 1);
  pending.resolve(account);
  await settle();
  tree = second.render();
  assert.equal(navigationBlocked(second), false);
  assert.equal(button(tree, 'Cadastrar conta').props.disabled, false);
  assert.equal(callbacks, 0);
  assert.equal(reads, 3); // montagem, remontagem e confirmação tardia
  second.unmount();
});

test('Contas: instâncias simultâneas rejeitam submit com interface desatualizada', async () => {
  const pending = deferred();
  const props = { ...financeProps, client: {} };
  let writes = 0;
  financeApi({ create: () => { writes += 1; return pending.promise; } });
  const first = harness(FinanceAccounts, props);
  const second = harness(FinanceAccounts, props);
  let firstTree = await ready(first);
  let secondTree = await ready(second);
  change(firstTree, 'Nome', 'Primeira');
  firstTree = first.render();
  change(secondTree, 'Nome', 'Segunda');
  secondTree = second.render();
  submitAccount(firstTree);
  assert.equal(navigationBlocked(second), true);
  submitAccount(secondTree);
  assert.equal(writes, 1);
  pending.resolve(account);
  await settle();
  first.render();
  second.render();
  assert.equal(navigationBlocked(first), false);
  assert.equal(navigationBlocked(second), false);
  first.unmount();
  second.unmount();
});

test('Contas: timeout após desmontagem exige revisão e retorno tardio não libera nova escrita', async () => {
  const transport = deferred();
  const timeout = deferred();
  const next = deferred();
  const props = { ...financeProps, client: {} };
  let writes = 0;
  let callbacks = 0;
  financeApi({
    create: () => {
      writes += 1;
      return writes === 1 ? Promise.race([transport.promise, timeout.promise]) : next.promise;
    },
  });
  const first = harness(FinanceAccounts, { ...props, onAccountsChange: () => { callbacks += 1; } });
  let tree = await ready(first);
  change(tree, 'Nome', 'Primeira');
  tree = first.render();
  submitAccount(tree);
  first.unmount();

  const second = harness(FinanceAccounts, props);
  tree = await ready(second);
  assert.equal(navigationBlocked(second), true);
  timeout.reject(Error('timeout fictício'));
  await settle();
  tree = second.render();
  assert.equal(navigationBlocked(second), true);
  assert.match(text(tree), /operação anterior ainda pode ser concluída/);
  change(tree, 'Nome', 'Segunda');
  tree = second.render();
  submitAccount(tree);
  assert.equal(writes, 1);
  assert.equal(all(tree, (item) => item.type === 'button'
    && text(item) === 'Conferi e quero liberar nova tentativa').length, 0);
  await button(tree, 'Recarregar para conferir').props.onClick();
  tree = second.render();
  assert.equal(navigationBlocked(second), true);
  button(tree, 'Conferi e quero liberar nova tentativa').props.onClick();
  tree = second.render();
  assert.equal(navigationBlocked(second), false);
  submitAccount(tree);
  assert.equal(writes, 2);
  assert.equal(navigationBlocked(second), true);

  // Resolver o transporte original depois do timeout não cancela nem libera a nova operação.
  transport.resolve(account);
  await settle();
  tree = second.render();
  assert.equal(navigationBlocked(second), true);
  assert.equal(button(tree, 'Cadastrar conta').props.disabled, true);
  assert.equal(callbacks, 0);
  next.resolve(account);
  await settle();
  second.render();
  assert.equal(navigationBlocked(second), false);
  second.unmount();
});

test('Contas: trava é isolada por cliente, espaço e usuário e volta ao contexto original', async () => {
  const pending = deferred();
  const client = {};
  const props = { ...financeProps, client };
  financeApi({ create: () => pending.promise });
  const h = harness(FinanceAccounts, props);
  let tree = await ready(h);
  change(tree, 'Nome', 'Teste');
  tree = h.render();
  submitAccount(tree);
  assert.equal(navigationBlocked(h), true);
  for (const other of [
    { ...props, client: {} },
    { ...props, spaceId: 'outro' },
    { ...props, userId: 'outro' },
  ]) {
    h.render(other);
    await settle();
    h.render();
    assert.equal(navigationBlocked(h), false);
  }
  h.render(props);
  await settle();
  tree = h.render();
  assert.equal(navigationBlocked(h), true);
  assert.equal(button(tree, 'Cadastrar conta').props.disabled, true);
  pending.reject(Error('falha fictícia'));
  await settle();
  tree = h.render();
  assert.equal(navigationBlocked(h), true);
  await button(tree, 'Recarregar para conferir').props.onClick();
  tree = h.render();
  button(tree, 'Conferi e quero liberar nova tentativa').props.onClick();
  h.render();
  assert.equal(navigationBlocked(h), false);
  h.unmount();
});

test('Contas: revisão antiga não libera outra operação incerta compartilhada', async () => {
  const props = { ...financeProps, client: {} };
  let reads = 0;
  financeApi({
    load: async () => {
      reads += 1;
      if (reads === 2) throw Error('leitura fictícia');
      return loaded;
    },
    create: async () => { throw Error('falha fictícia'); },
  });
  const h = harness(FinanceAccounts, props);
  let tree = await ready(h);
  change(tree, 'Nome', 'Teste');
  tree = h.render();
  submitAccount(tree);
  await settle();
  tree = h.render();
  await button(tree, 'Recarregar para conferir').props.onClick();
  tree = h.render();
  assert.equal(navigationBlocked(h), true);
  assert.equal(all(tree, (item) => item.type === 'button'
    && text(item) === 'Conferi e quero liberar nova tentativa').length, 0);
  await button(tree, 'Tentar carregar novamente').props.onClick();
  tree = h.render();
  await button(tree, 'Recarregar para conferir').props.onClick();
  tree = h.render();
  const staleRelease = button(tree, 'Conferi e quero liberar nova tentativa').props.onClick;
  staleRelease();
  tree = h.render();
  submitAccount(tree);
  await settle();
  tree = h.render();
  assert.equal(navigationBlocked(h), true);
  staleRelease();
  tree = h.render();
  assert.equal(navigationBlocked(h), true);
  assert.equal(button(tree, 'Cadastrar conta').props.disabled, true);
  await button(tree, 'Recarregar para conferir').props.onClick();
  tree = h.render();
  button(tree, 'Conferi e quero liberar nova tentativa').props.onClick();
  h.render();
  assert.equal(navigationBlocked(h), false);
  h.unmount();
});
