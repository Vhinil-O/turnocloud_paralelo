import { computed } from 'vue';
import type { AuthSession } from '@turnocloud/shared';

export const useOperatorAuth = () => {
  const session = useCookie<AuthSession | null>('tc_auth', {
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 8,
    default: () => null
  });

  const isAuthenticated = computed<boolean>(() => Boolean(session.value?.token));

  const sessionLabel = computed<string>(() => {
    if (!session.value) return '';
    if (session.value.role === 'admin') {
      return 'Administrador';
    }
    return session.value.window_number
      ? `${session.value.window_number} · ${session.value.operator_name}`
      : session.value.operator_name;
  });

  const setSession = (data: AuthSession) => {
    session.value = data;
  };

  const clearSession = () => {
    session.value = null;
  };

  const logout = async () => {
    clearSession();
    await navigateTo('/login');
  };

  return {
    session,
    isAuthenticated,
    sessionLabel,
    setSession,
    clearSession,
    logout
  };
};
