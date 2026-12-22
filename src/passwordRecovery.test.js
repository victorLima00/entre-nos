import test from 'node:test';
import assert from 'node:assert/strict';
import { clearRecoveryMarker, createRecoveryAuth, recoveryCallback, requestPasswordRecovery } from './passwordRecovery.js';

const session = { user: { id: 'ficticio' }, access_token: 'token-ficticio', refresh_token: 'renovacao-ficticia' };
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
function fakeAuth(initial = Promise.resolve({ data: { session: null }, error: null })) {
  let listener;
  const calls = [];
  return {
    calls,
    emit(event, next = session) { listener(event, next); },
    getSession: () => initial,
    onAuthStateChange(fn) { listener = fn; return { data: { subscription: { unsubscribe() { calls.push(['unsubscribe']); } } } }; },
    async updateUser(data) { calls.push(['updateUser', data]); return { error: null }; },
    async signOut(options) { calls.push(['signOut', options]); return { error: null }; },
    async resetPasswordForEmail(email, options) { calls.push(['reset', email, options]); return { error: null }; },
  };
}
function setup(auth, options = {}) {
  let current;
  let cleared = 0;
  const storage = options.storage || { pending: false };
  const controller = createRecoveryAuth(auth, (state) => { current = state; }, {
    marked: false, failed: false, ...options, clearMarker: () => { cleared += 1; },
    hasPending: () => storage.pending,
    markPending: () => { storage.pending = true; },
    clearPending: () => { storage.pending = false; },
    createIsolatedAuth: options.createIsolatedAuth || (() => ({
      async setSession() { return { data: { session }, error: null }; },
      updateUser: (data) => auth.updateUser(data),
    })),
  });
  return { controller, get state() { return current; }, get cleared() { return cleared; } };
}

test('solicitação usa URL explícita e não revela respostas específicas de contas', async () => {
  const auth = fakeAuth();
  const normal = await requestPasswordRecovery(auth, '  teste@example.invalid ', 'https://app.example.invalid', '/');
  assert.deepEqual(auth.calls[0], ['reset', 'teste@example.invalid', { redirectTo: 'https://app.example.invalid/?recuperacao=1' }]);
  await requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '//outra.example.invalid/');
  assert.equal(new URL(auth.calls[1][2].redirectTo).origin, 'https://app.example.invalid');
  auth.resetPasswordForEmail = async () => ({ error: { status: 400, message: 'conta inexistente' } });
  assert.deepEqual(await requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '/'), normal);
  assert.match(normal.message, /não é possível confirmar o envio/i);
  auth.resetPasswordForEmail = async () => ({ error: { status: 403, message: 'detalhe privado' } });
  assert.deepEqual(await requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '/'), normal);
  auth.resetPasswordForEmail = async () => ({ error: { status: 403, code: 'user_banned' } });
  assert.deepEqual(await requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '/'), normal);
  auth.resetPasswordForEmail = async () => { throw { status: 403, code: 'user_banned', message: 'detalhe privado' }; };
  assert.deepEqual(await requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '/'), normal);
  auth.resetPasswordForEmail = async () => ({ error: { status: 500, code: 'email_address_not_authorized' } });
  assert.deepEqual(await requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '/'), normal);
  auth.resetPasswordForEmail = async () => ({ error: { status: 403, code: 'email_provider_disabled', message: 'detalhe privado' } });
  await assert.rejects(requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '/'), (error) =>
    /configuração/i.test(error.message) && !error.message.includes('detalhe privado'));
  auth.resetPasswordForEmail = async () => ({ error: { status: 429 } });
  assert.deepEqual(await requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '/'), normal);
  auth.resetPasswordForEmail = async () => ({ error: { status: 429, code: 'over_request_rate_limit' } });
  await assert.rejects(requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '/'), /aguarde/i);
  auth.resetPasswordForEmail = async () => ({ error: { status: 503 } });
  await assert.rejects(requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '/'), /rede/i);
  auth.resetPasswordForEmail = async () => { throw new Error('detalhe privado'); };
  await assert.rejects(requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '/'), /rede/i);
});

test('evento tardio durante cancelamento não reativa formulário nem invalida signOut concluído', async () => {
  const auth = fakeAuth();
  const pending = deferred();
  const storage = { pending: false };
  const flow = setup(auth, { storage });
  auth.emit('PASSWORD_RECOVERY');
  auth.signOut = () => pending.promise;
  const closing = flow.controller.close();
  assert.equal(flow.state.recovery, 'closing');
  auth.emit('PASSWORD_RECOVERY');
  assert.equal(flow.state.recovery, 'closing');
  await flow.controller.update('abcdef', 'abcdef');
  assert.equal(auth.calls.length, 0);
  pending.resolve({ error: null });
  await closing;
  assert.equal(flow.state.recovery, 'none');
  assert.equal(storage.pending, false);
  assert.match(flow.state.notice, /cancelada/i);
  auth.emit('PASSWORD_RECOVERY');
  assert.equal(flow.state.recovery, 'closing');
  await flow.controller.update('abcdef', 'abcdef');
  assert.equal(auth.calls.length, 0);
  flow.controller.dispose();
});

test('falha global de configuração 403 não é apresentada como envio confirmado', async () => {
  const auth = fakeAuth();
  auth.resetPasswordForEmail = async () => ({ error: { status: 403, code: 'email_provider_disabled', message: 'detalhe privado' } });
  await assert.rejects(requestPasswordRecovery(auth, 'teste@example.invalid', 'https://app.example.invalid', '/'), /configuração/i);
});

test('somente PASSWORD_RECOVERY permite atualização; valida e encerra sessão local', async () => {
  const auth = fakeAuth(Promise.resolve({ data: { session }, error: null }));
  const flow = setup(auth);
  await tick();
  await flow.controller.update('abcdef', 'abcdef');
  assert.equal(auth.calls.length, 0);
  auth.emit('SIGNED_IN');
  await flow.controller.update('abcdef', 'abcdef');
  assert.equal(auth.calls.length, 0);
  auth.emit('PASSWORD_RECOVERY');
  await assert.rejects(flow.controller.update('abc', 'abc'), /6 caracteres/);
  await assert.rejects(flow.controller.update('abcdef', 'diferente'), /não coincidem/);
  assert.equal(auth.calls.length, 0);
  await flow.controller.update('abcdef', 'abcdef');
  assert.deepEqual(auth.calls, [['updateUser', { password: 'abcdef' }], ['signOut', { scope: 'local' }]]);
  assert.equal(flow.state.recovery, 'none');
  assert.match(flow.state.notice, /atualizada/);
  flow.controller.dispose();
});

test('getSession atrasado não sobrescreve evento de recuperação e carregamento não expõe sessão', async () => {
  const pending = deferred();
  const auth = fakeAuth(pending.promise);
  const flow = setup(auth, { marked: true });
  auth.emit('INITIAL_SESSION');
  assert.equal(flow.state.recovery, 'pending');
  auth.emit('PASSWORD_RECOVERY');
  pending.resolve({ data: { session: null }, error: null });
  await tick();
  assert.equal(flow.state.recovery, 'active');
  assert.equal(flow.state.session, session);
  flow.controller.dispose();
});

test('cancelamento e erro no encerramento impedem nova alteração até sair', async () => {
  const auth = fakeAuth();
  const flow = setup(auth);
  auth.emit('PASSWORD_RECOVERY');
  let fail = true;
  auth.signOut = async () => ({ error: fail ? new Error('rede') : null });
  await flow.controller.close();
  assert.equal(flow.state.recovery, 'closing');
  assert.match(flow.state.recoveryError, /encerrar/);
  await flow.controller.update('abcdef', 'abcdef');
  assert.equal(auth.calls.length, 0);
  fail = false;
  await flow.controller.close();
  assert.equal(flow.state.recovery, 'none');
  flow.controller.dispose();
});

test('rede, sessão expirada e troca de conta não vazam detalhes ou atualizam outra sessão', async () => {
  const auth = fakeAuth();
  const flow = setup(auth);
  auth.emit('PASSWORD_RECOVERY');
  auth.updateUser = async () => ({ error: { status: 401, message: 'privado' } });
  await assert.rejects(flow.controller.update('abcdef', 'abcdef'), /expirou/);
  auth.updateUser = async () => { throw new Error('privado'); };
  await assert.rejects(flow.controller.update('abcdef', 'abcdef'), /rede/);
  const pending = deferred();
  auth.updateUser = () => pending.promise;
  const update = flow.controller.update('abcdef', 'abcdef');
  auth.emit('SIGNED_IN', { user: { id: 'outra' } });
  pending.resolve({ error: null });
  await update;
  assert.equal(flow.state.recovery, 'closing');
  assert.equal(auth.calls.length, 0);
  flow.controller.dispose();
});

test('erros do link são exibidos sem reproduzir dados da URL e marcadores são removidos', () => {
  const history = { state: null, replaceState(_state, _title, url) { this.url = url; } };
  const location = { href: 'https://app.example.invalid/?recuperacao=1#' + new URLSearchParams({ error: 'access_denied', error_description: 'privado' }) };
  assert.deepEqual(recoveryCallback(location, history), { marked: true, failed: true });
  assert.equal(history.url, '/');
  const flow = setup(fakeAuth(), { marked: true, failed: true });
  assert.equal(flow.state.recovery, 'error');
  assert.match(flow.state.recoveryError, /expirou/);
  flow.controller.dismissError();
  assert.equal(flow.state.recovery, 'none');
  flow.controller.dispose();
  clearRecoveryMarker({ href: 'https://app.example.invalid/?recuperacao=1#access_token=ficticio' }, history);
  assert.equal(history.url, '/');
});

test('dupla submissão e cancelamento durante atualização não disparam operações paralelas', async () => {
  const auth = fakeAuth();
  const flow = setup(auth);
  const pending = deferred();
  auth.emit('PASSWORD_RECOVERY');
  auth.updateUser = (data) => { auth.calls.push(['updateUser', data]); return pending.promise; };
  const update = flow.controller.update('abcdef', 'abcdef');
  await tick();
  await flow.controller.update('abcdef', 'abcdef');
  await flow.controller.close();
  assert.equal(auth.calls.length, 1);
  pending.resolve({ error: null });
  await update;
  assert.equal(auth.calls.length, 2);
  flow.controller.dispose();
});

test('recarga bloqueia sessão de recuperação até encerramento local', async () => {
  const storage = { pending: false };
  const auth = fakeAuth();
  const flow = setup(auth, { storage });
  auth.emit('PASSWORD_RECOVERY');
  assert.equal(storage.pending, true);
  flow.controller.dispose();
  const reloaded = setup(fakeAuth(Promise.resolve({ data: { session }, error: null })), { storage });
  await tick();
  assert.equal(reloaded.state.recovery, 'closing');
  await reloaded.controller.update('abcdef', 'abcdef');
  await reloaded.controller.close();
  assert.equal(storage.pending, false);
  assert.equal(reloaded.state.recovery, 'none');
  reloaded.controller.dispose();
});

test('evento após abandono não reabre troca de senha', async () => {
  const auth = fakeAuth();
  const flow = setup(auth, { marked: true, timeoutMs: 1 });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(flow.state.recovery, 'error');
  flow.controller.dismissError();
  auth.emit('PASSWORD_RECOVERY');
  assert.equal(flow.state.recovery, 'closing');
  await flow.controller.update('abcdef', 'abcdef');
  assert.equal(auth.calls.length, 0);
  flow.controller.dispose();
});

test('recarga com recuperação pendente não libera sessão quando novo link expira', async () => {
  const auth = fakeAuth();
  const flow = setup(auth, { marked: true, timeoutMs: 1, storage: { pending: true } });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(flow.state.recovery, 'closing');
  flow.controller.dismissError();
  assert.equal(flow.state.recovery, 'closing');
  flow.controller.dispose();
});

test('troca concorrente da conta não muda a sessão isolada da atualização', async () => {
  const auth = fakeAuth();
  const ready = deferred();
  const seen = [];
  const flow = setup(auth, { createIsolatedAuth: () => ({
    async setSession(tokens) { seen.push(tokens); return { data: { session }, error: null }; },
    async updateUser(data) { await ready.promise; seen.push(data); return { error: null }; },
  }) });
  auth.emit('PASSWORD_RECOVERY');
  const update = flow.controller.update('abcdef', 'abcdef');
  await tick();
  auth.emit('SIGNED_IN', { user: { id: 'outra' } });
  ready.resolve();
  await update;
  assert.deepEqual(seen, [{ access_token: 'token-ficticio', refresh_token: 'renovacao-ficticia' }, { password: 'abcdef' }]);
  assert.equal(flow.state.recovery, 'closing');
  assert.equal(auth.calls.length, 0);
  flow.controller.dispose();
});
