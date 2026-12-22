const LINK_ERROR = 'O link de recuperação é inválido ou expirou. Solicite outro link.';
const SESSION_ERROR = 'A sessão de recuperação expirou ou não está disponível. Solicite outro link.';
const UNKNOWN_UPDATE = 'Não foi possível confirmar a alteração por falha de rede. Ela pode ter sido aplicada; tente entrar ou solicite outro link.';

export function recoveryCallback(location, history) {
  const url = new URL(location.href);
  const marked = url.searchParams.get('recuperacao') === '1';
  const hash = new URLSearchParams(url.hash.slice(1));
  const failed = marked && (hash.has('error') || url.searchParams.has('error'));
  if (failed) {
    url.hash = '';
    url.searchParams.delete('error');
    url.searchParams.delete('error_code');
    url.searchParams.delete('error_description');
    url.searchParams.delete('recuperacao');
    history.replaceState(history.state, '', url.pathname + url.search);
  }
  return { marked, failed };
}

export function clearRecoveryMarker(location, history) {
  const url = new URL(location.href);
  url.searchParams.delete('recuperacao');
  const hash = new URLSearchParams(url.hash.slice(1));
  if (hash.has('access_token') || hash.has('refresh_token') || hash.has('error')) url.hash = '';
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
}

export async function requestPasswordRecovery(auth, email, origin, pathname) {
  const redirect = new URL(origin);
  redirect.pathname = pathname;
  redirect.searchParams.set('recuperacao', '1');
  let error;
  try {
    ({ error } = await auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect.href }));
  } catch (failure) {
    if (failure?.name === 'AuthRetryableFetchError' || typeof failure?.status === 'number' ||
        typeof failure?.code === 'string') error = failure;
    else throw new Error('Não foi possível conectar. Verifique sua rede e tente novamente.');
  }
  if (error?.status === 0 || error?.name === 'AuthRetryableFetchError' ||
      [502, 503, 504].includes(error?.status)) {
    throw new Error('Não foi possível conectar. Verifique sua rede e tente novamente.');
  }
  if (['email_provider_disabled', 'bad_jwt', 'no_authorization'].includes(error?.code)) {
    throw new Error('Não foi possível solicitar a recuperação. Verifique a configuração do serviço.');
  }
  if (error?.code === 'over_request_rate_limit') {
    throw new Error('Não foi possível concluir a solicitação. Aguarde e tente novamente.');
  }
  // Sucesso e falhas ambíguas têm a mesma resposta para não identificar contas.
  return { message: 'Não é possível confirmar o envio. Se houver instruções disponíveis, confira o e-mail informado.' };
}

export function createRecoveryAuth(auth, callback, options) {
  let persisted;
  try { persisted = options.hasPending(); } catch { persisted = true; }
  let state = {
    session: null, loading: !(options.failed || (persisted && !options.marked)),
    recovery: options.marked && !options.failed ? 'pending' : persisted ? 'closing' : options.failed ? 'error' : 'none',
    recoveryError: options.failed ? LINK_ERROR : '', notice: '',
  };
  let live = true;
  let eventSeen = false;
  let timer;
  let busy = false;
  let generation = 0;
  let passwordUpdated = false;
  let abandoned = options.failed;
  const publish = (next) => {
    state = { ...state, ...next };
    if (live) callback(state);
  };
  const subscription = auth.onAuthStateChange((event, session) => {
    if (!live) return;
    if (event === 'PASSWORD_RECOVERY' && session?.user?.id) {
      if (state.recovery === 'closing' && busy) return;
      generation += 1;
      passwordUpdated = false;
      eventSeen = true;
      clearTimeout(timer);
      options.clearMarker();
      try { options.markPending(); } catch {
        publish({ session, loading: false, recovery: 'closing', recoveryError: 'Não foi possível iniciar a recuperação com segurança. Encerre a sessão e tente novamente.' });
        return;
      }
      if (abandoned) {
        publish({ session, loading: false, recovery: 'closing', recoveryError: 'A recuperação foi interrompida. Encerre a sessão e solicite outro link.' });
        return;
      }
      publish({ session, loading: false, recovery: 'active', recoveryError: '' });
      return;
    }
    if (state.recovery === 'pending' || state.recovery === 'error') return;
    if (state.recovery === 'active' || state.recovery === 'closing') {
      if (state.recovery === 'closing' && (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED')) return;
      if (event === 'SIGNED_OUT' && state.recovery === 'closing') {
        publish({ session: null });
        return;
      }
      if (event === 'SIGNED_OUT' || !session || session.user?.id !== state.session?.user?.id ||
          event === 'SIGNED_IN') {
        generation += 1;
        publish({ session: null, loading: false, recovery: 'closing', recoveryError: SESSION_ERROR });
      } else {
        publish({ session });
      }
      return;
    }
    eventSeen = true;
    publish({ session, loading: false });
  }).data.subscription;

  publish({});
  if (state.recovery === 'pending') {
    timer = setTimeout(() => {
      if (!live || state.recovery !== 'pending') return;
      abandoned = true;
      options.clearMarker();
      publish({ loading: false, recovery: persisted ? 'closing' : 'error', recoveryError: 'O link é inválido ou expirou, ou não foi possível conectar. Solicite outro link e verifique sua rede.' });
    }, options.timeoutMs ?? 15000);
  }
  auth.getSession().then(({ data, error }) => {
    if (!live || state.recovery === 'error' || state.recovery === 'closing') return;
    if (state.recovery === 'pending') {
      if (error) {
        clearTimeout(timer);
        abandoned = true;
        options.clearMarker();
        publish({ loading: false, recovery: persisted ? 'closing' : 'error', recoveryError: LINK_ERROR });
      }
      return;
    }
    if (!eventSeen) publish({ session: data?.session || null, loading: false, recoveryError: error ? 'Não foi possível verificar a sessão.' : '' });
  }).catch(() => {
    if (!live || eventSeen || state.recovery === 'error' || state.recovery === 'closing') return;
    clearTimeout(timer);
    abandoned = true;
    options.clearMarker();
    publish({ loading: false, recovery: persisted ? 'closing' : 'error', recoveryError: 'Não foi possível verificar a sessão. Verifique sua rede e tente novamente.' });
  });

  async function close() {
    if (busy) return;
    busy = true;
    abandoned = true;
    const currentGeneration = generation;
    publish({ recovery: 'closing', recoveryError: '' });
    try {
      const { error } = await auth.signOut({ scope: 'local' });
      if (!live || currentGeneration !== generation) return;
      if (error) throw error;
      options.clearPending();
      options.clearMarker();
      publish({ session: null, loading: false, recovery: 'none', recoveryError: '', notice: passwordUpdated ? 'Senha atualizada. Entre novamente.' : 'Recuperação cancelada. Entre novamente.' });
    } catch {
      if (live && currentGeneration === generation) publish({ recovery: 'closing', recoveryError: 'Não foi possível encerrar a sessão de recuperação. Verifique sua rede e tente novamente.' });
    } finally { busy = false; }
  }

  return {
    async update(password, confirmation) {
      if (busy || state.recovery !== 'active' || !state.session?.user?.id) return;
      if (password.length < 6) throw new Error('A senha deve ter pelo menos 6 caracteres.');
      if (password !== confirmation) throw new Error('As senhas não coincidem.');
      busy = true;
      const currentGeneration = generation;
      const recoverySession = state.session;
      try {
        const isolated = options.createIsolatedAuth();
        const { data, error: sessionError } = await isolated.setSession({
          access_token: recoverySession.access_token, refresh_token: recoverySession.refresh_token,
        });
        if (!live || currentGeneration !== generation) return;
        if (sessionError && (sessionError.status === 0 || sessionError.status >= 500 || sessionError.name === 'AuthRetryableFetchError')) {
          throw new Error('Não foi possível atualizar a senha. Verifique a rede e tente novamente.');
        }
        if (sessionError || data?.session?.user?.id !== recoverySession.user.id) throw new Error(SESSION_ERROR);
        const { error } = await isolated.updateUser({ password });
        if (!live || currentGeneration !== generation) return;
        if (error) {
          if (error.status === 401 || error.status === 403) throw new Error(SESSION_ERROR);
          if (error.status === 0 || error.status >= 500 || error.name === 'AuthRetryableFetchError') throw new Error(UNKNOWN_UPDATE);
          throw new Error('Não foi possível atualizar a senha. Verifique a rede e os requisitos de senha e tente novamente.');
        }
        passwordUpdated = true;
        publish({ recovery: 'closing', recoveryError: '' });
      } catch (error) {
        if (error.message === SESSION_ERROR || error.message === UNKNOWN_UPDATE || error.message?.startsWith('Não foi possível atualizar')) throw error;
        throw new Error(UNKNOWN_UPDATE);
      } finally { busy = false; }
      if (live && currentGeneration === generation) await close();
    },
    close,
    dismissError() {
      if (state.recovery !== 'error') return;
      options.clearMarker();
      publish({ session: null, recovery: 'none', recoveryError: '' });
    },
    dispose() { live = false; clearTimeout(timer); subscription.unsubscribe(); },
  };
}
