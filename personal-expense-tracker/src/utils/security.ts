export interface SecurityConfig {
  enabled: boolean;
  authHash: string;
  autoLockMinutes: number; // 0 = lock on every new tab/session only
  hint?: string;
}

const SECURITY_KEY = 'pet_security_config_v1';
const SESSION_UNLOCK_KEY = 'pet_session_unlocked_v1';

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function deriveLedgerAuthHash(syncId: string, passcode: string): Promise<string> {
  const cleanSync = (syncId || 'santo-ledger').trim().toLowerCase() || 'santo-ledger';
  return sha256Hex(`pet-auth-v1:${cleanSync}:${passcode}`);
}

export function loadSecurityConfig(): SecurityConfig {
  try {
    const raw = localStorage.getItem(SECURITY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SecurityConfig;
      if (parsed && typeof parsed.enabled === 'boolean') {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return { enabled: false, authHash: '', autoLockMinutes: 5 };
}

export function saveSecurityConfig(cfg: SecurityConfig): void {
  try {
    localStorage.setItem(SECURITY_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function getSessionAuthToken(): string {
  try {
    return sessionStorage.getItem(SESSION_UNLOCK_KEY) || '';
  } catch {
    return '';
  }
}

export function setSessionAuthToken(token: string): void {
  try {
    if (token) {
      sessionStorage.setItem(SESSION_UNLOCK_KEY, token);
    } else {
      sessionStorage.removeItem(SESSION_UNLOCK_KEY);
    }
  } catch {
    // ignore
  }
}
