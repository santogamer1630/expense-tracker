import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  loginWithCredentials,
  registerAccount,
  requestPasswordReset,
  resendVerificationEmail,
  resetPasswordWithToken,
} from '../utils/authClient';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export function AuthView({
  initialResetToken = '',
  referralName = '',
  referredBy = '',
}: {
  initialResetToken?: string;
  referralName?: string;
  referredBy?: string;
}) {
  const { authEnv, completeAuthLogin } = useFinance();

  const [mode, setMode] = useState<AuthMode>(() => (initialResetToken ? 'reset' : referredBy ? 'register' : 'login'));
  const [name, setName] = useState(() => referralName || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [honeypot, setHoneypot] = useState('');
  const [showPw, setShowPw] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [needsVerifyEmail, setNeedsVerifyEmail] = useState<string | null>(null);

  const passwordRules = {
    len: password.length >= 10,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setNeedsVerifyEmail(null);
    setLoading(true);
    const res = await loginWithCredentials(email, password, honeypot);
    setLoading(false);

    if (!res.ok) {
      if (res.data.code === 'EMAIL_NOT_VERIFIED') {
        setNeedsVerifyEmail(email);
      }
      setError(res.data.error || 'Sign-in failed.');
      return;
    }

    if (res.data.user) {
      await completeAuthLogin(res.data.user);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    const res = await registerAccount({
      name,
      email,
      password,
      referredBy: referredBy || undefined,
      ...(honeypot ? { website: honeypot } : {}),
    });
    setLoading(false);

    if (!res.ok) {
      setError(res.data.error || 'Could not create account.');
      return;
    }

    setNeedsVerifyEmail(email);
    setNotice(res.data.message || 'Verification email sent. Check your inbox (valid for 30 minutes).');
    setPassword('');
    setMode('login');
  };

  const handleResend = async () => {
    const target = needsVerifyEmail || email;
    if (!target) return;
    setError(null);
    setLoading(true);
    const res = await resendVerificationEmail(target);
    setLoading(false);
    if (!res.ok) {
      setError(res.data.error || 'Could not resend verification email.');
      return;
    }
    setNotice(res.data.message || 'Verification link sent.');
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    const res = await requestPasswordReset(email);
    setLoading(false);
    if (!res.ok) {
      setError(res.data.error || 'Could not send reset email.');
      return;
    }
    setNotice(res.data.message || 'Password reset link sent (expires in 15 minutes).');
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    const res = await resetPasswordWithToken(resetToken, password);
    setLoading(false);
    if (!res.ok) {
      setError(res.data.error || 'Password reset failed.');
      return;
    }
    setNotice(res.data.message || 'Password updated. Sign in with your new password.');
    setPassword('');
    setResetToken('');
    setMode('login');
  };

  return (
    <div className="min-h-dvh bg-black text-zinc-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-zinc-950 border border-zinc-800 shadow-2xl p-6 sm:p-7 space-y-5">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-700 flex items-center justify-center">
            <Lock className="w-5 h-5 text-zinc-100" />
          </div>
          <h1 className="text-lg font-bold text-white">Personal Expense Tracker</h1>
          {referredBy && (
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-200">
              Referred by {referredBy}
            </span>
          )}
          <p className="text-xs text-zinc-400">
            {mode === 'login' && 'Sign in to your encrypted, session-protected ledger.'}
            {mode === 'register' && 'Create a verified personal account.'}
            {mode === 'forgot' && 'Request a 15-minute single-use password reset link.'}
            {mode === 'reset' && 'Set a new strong password for your account.'}
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black border border-zinc-800 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-2 rounded-lg font-semibold ${
              mode === 'login' ? 'bg-zinc-200 text-black font-bold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`py-2 rounded-lg font-semibold ${
              mode === 'register' ? 'bg-zinc-200 text-black font-bold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        {authEnv && !authEnv.emailProviderConfigured && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Server email delivery is not configured yet. Configure an email provider in your server deployment environment variables to send verification and reset emails.
            </span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
            {error}
          </div>
        )}

        {notice && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {needsVerifyEmail && (
          <button
            type="button"
            onClick={handleResend}
            disabled={loading}
            className="w-full py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-200 flex items-center justify-center gap-1.5"
          >
            <Mail className="w-3.5 h-3.5" /> Resend verification email to {needsVerifyEmail}
          </button>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-3.5">
            <div className="sr-only" aria-hidden="true">
              <label htmlFor="login_website_hp">Website</label>
              <input
                id="login_website_hp"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Email</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Password</label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-zinc-200 hover:bg-white disabled:opacity-50 text-black font-bold text-sm flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              {loading ? 'Signing in...' : 'Sign In'}
            </button>

            <div className="flex justify-between text-[11px] text-zinc-400 pt-1">
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setError(null);
                  setNotice(null);
                }}
                className="hover:text-white underline"
              >
                Forgot password?
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setError(null);
                  setNotice(null);
                }}
                className="hover:text-white underline"
              >
                Have a reset token?
              </button>
            </div>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div className="sr-only" aria-hidden="true">
              <label htmlFor="reg_website_hp">Website</label>
              <input
                id="reg_website_hp"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Your Name</label>
              <input
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Santo"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Email</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Strong Password</label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 10 chars, upper, lower, number"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1 mt-2 text-[10.5px]">
                <span className={passwordRules.len ? 'text-emerald-400' : 'text-zinc-500'}>
                  {passwordRules.len ? '✓' : '•'} 10+ characters
                </span>
                <span className={passwordRules.upper ? 'text-emerald-400' : 'text-zinc-500'}>
                  {passwordRules.upper ? '✓' : '•'} Uppercase letter
                </span>
                <span className={passwordRules.lower ? 'text-emerald-400' : 'text-zinc-500'}>
                  {passwordRules.lower ? '✓' : '•'} Lowercase letter
                </span>
                <span className={passwordRules.digit ? 'text-emerald-400' : 'text-zinc-500'}>
                  {passwordRules.digit ? '✓' : '•'} At least 1 number
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-zinc-200 hover:bg-white disabled:opacity-50 text-black font-bold text-sm flex items-center justify-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              {loading ? 'Creating account...' : 'Create Verified Account'}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} className="space-y-3.5">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Account Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-zinc-200 hover:bg-white disabled:opacity-50 text-black font-bold text-sm flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              {loading ? 'Sending...' : 'Send 15-Min Reset Link'}
            </button>

            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full text-center text-xs text-zinc-400 hover:text-white underline"
            >
              Back to Sign In
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset} className="space-y-3.5">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Reset Token</label>
              <input
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                placeholder="Paste reset token from email"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">New Strong Password</label>
              <input
                type={showPw ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 10 chars, upper, lower, number"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-zinc-200 hover:bg-white disabled:opacity-50 text-black font-bold text-sm"
            >
              {loading ? 'Resetting...' : 'Reset Password'}
            </button>
          </form>
        )}

        <div className="pt-3 border-t border-zinc-800/80 text-[10.5px] text-zinc-500 text-center leading-relaxed">
          Protected with server-side scrypt hashing, HttpOnly expiring sessions, verified emails, and rate-limited login protection.
        </div>
      </div>
    </div>
  );
}
