export interface AuthUser {
  id: string;
  email: string;
  name: string;
  referredBy?: string;
  emailVerified: boolean;
  sessionExpiresAt: number;
}

export interface AuthEnvStatus {
  cloudStorage: boolean;
  emailProviderConfigured: boolean;
  geminiConfigured?: boolean;
  maxLoginAttempts: number;
  sessionTtlMinutes: number;
  verifyTtlMinutes: number;
  resetTtlMinutes: number;
}

export interface AuthMeResponse {
  authenticated: boolean;
  user: AuthUser | null;
  env?: AuthEnvStatus;
}

async function postAuth<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<{ ok: boolean; status: number; data: T & { error?: string; code?: string; message?: string } }> {
  const res = await fetch(`/api/auth?action=${encodeURIComponent(action)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  let data = {} as T & { error?: string; code?: string; message?: string };
  try {
    data = (await res.json()) as T & { error?: string; code?: string; message?: string };
  } catch {
    // ignore
  }
  return { ok: res.ok, status: res.status, data };
}

export async function fetchAuthSession(): Promise<AuthMeResponse> {
  const res = await fetch('/api/auth?action=me', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    return { authenticated: false, user: null };
  }
  return (await res.json()) as AuthMeResponse;
}

export function registerAccount(input: {
  name: string;
  email: string;
  password: string;
  referredBy?: string;
  website?: string;
}) {
  return postAuth<{ requiresVerification?: boolean }>('register', input);
}

export function verifyEmailToken(token: string) {
  return postAuth<{ user?: AuthUser }>('verify-email', { token });
}

export function resendVerificationEmail(email: string) {
  return postAuth('resend-verification', { email });
}

export function loginWithCredentials(email: string, password: string, website?: string) {
  return postAuth<{ user?: AuthUser }>('login', { email, password, ...(website ? { website } : {}) });
}

export function requestPasswordReset(email: string) {
  return postAuth('forgot-password', { email });
}

export function resetPasswordWithToken(token: string, newPassword: string) {
  return postAuth('reset-password', { token, newPassword });
}

export function changeAccountPassword(currentPassword: string, newPassword: string) {
  return postAuth<{ user?: AuthUser }>('change-password', { currentPassword, newPassword });
}

export function logoutSession() {
  return postAuth('logout', {});
}

export function logoutAllSessions() {
  return postAuth('logout-all', {});
}

export async function testServerGeminiConnection(): Promise<{
  available: boolean;
  ok: boolean;
  upstreamStatus?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/ai?action=test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({}),
    });
    const data = (await res.json()) as {
      available?: boolean;
      ok?: boolean;
      upstreamStatus?: number;
      error?: string;
    };
    return {
      available: Boolean(data.available),
      ok: Boolean(data.ok),
      upstreamStatus: data.upstreamStatus,
      error: data.error,
    };
  } catch {
    return { available: false, ok: false, error: 'Network error while testing server AI.' };
  }
}
