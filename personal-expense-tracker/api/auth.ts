import crypto from 'node:crypto';
import {
  authenticateRequest,
  checkIpRateLimit,
  checkLoginRateLimit,
  checkScopedRateLimit,
  clearLoginFailures,
  consumeEmailVerificationToken,
  consumePasswordResetToken,
  createEmailVerificationToken,
  createPasswordResetToken,
  createSession,
  detectForeignObjectReference,
  escapeHtml,
  getAuthEnvironmentStatus,
  getDummyVerifyDelay,
  getUserByEmail,
  guardApiRequest,
  hashPassword,
  isAllowedJsonContentType,
  isHoneypotTriggered,
  isHttpsRequest,
  isSameOriginPost,
  isValidEmail,
  normalizeEmail,
  recordLoginFailure,
  revokeSessionFromCookie,
  sanitizeUser,
  saveUser,
  sendTransactionalEmail,
  sha256Hex,
  validatePasswordStrength,
  verifyPassword,
  type ServerUserRecord,
} from './_lib/authEngine.js';
import {
  buildSafeApiErrorResponse,
  logSecurityEvent,
  recordSuspiciousActivity,
} from './_lib/securityLogger.js';

const MAX_AUTH_BODY_BYTES = 16 * 1024;
const PRIVILEGED_BODY_FIELDS = ['emailVerified', 'sessionVersion', 'passwordHash', 'verificationNonce', 'resetNonce', 'role'] as const;

function hasPrivilegedBodyFields(body: Record<string, unknown>): boolean {
  return PRIVILEGED_BODY_FIELDS.some((key) => Object.prototype.hasOwnProperty.call(body, key));
}

function getAppOrigin(request: Request): string {
  const explicit = process.env.APP_BASE_URL?.trim();
  if (explicit) {
    const clean = explicit.replace(/\/+$/, '');
    if (process.env.VERCEL === '1' && clean.startsWith('http://') && !clean.includes('localhost')) {
      return `https://${clean.slice('http://'.length)}`;
    }
    return clean;
  }
  const origin = request.headers.get('origin');
  if (origin) return origin.replace(/\/+$/, '');
  const host =
    (request.headers.get('x-forwarded-host') || '').split(',')[0].trim() ||
    request.headers.get('host') ||
    'localhost:5173';
  const proto = isHttpsRequest(request.url, request.headers) ? 'https' : 'http';
  return `${proto}://${host}`;
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function getAction(request: Request): string {
  try {
    return new URL(request.url, 'https://localhost').searchParams.get('action') || '';
  } catch {
    return '';
  }
}

export async function GET(request: Request): Promise<Response> {
  const action = getAction(request);
  const guard = await guardApiRequest(request, '/api/auth', {
    action: action || 'me',
    burstLimit: 15,
    sustainedLimit: 45,
  });
  if (guard.blockedResponse) return guard.blockedResponse;
  const { ip, secure } = guard;

  try {
    if (action === 'me' || !action) {
      const auth = await authenticateRequest(request.headers.get('cookie'), secure);
      const idorError = detectForeignObjectReference(request, null, auth?.user.id);
      if (idorError) {
        await recordSuspiciousActivity({
          ip,
          path: '/api/auth',
          method: 'GET',
          action: action || 'me',
          event: 'idor_attempt_blocked',
          status: 403,
          userId: auth?.user.id,
          reason: idorError,
        });
        return jsonResponse({ error: idorError }, 403);
      }
      const env = getAuthEnvironmentStatus();
      if (!auth) {
        return jsonResponse({ authenticated: false, user: null, env }, 200);
      }
      const headers: Record<string, string> = {};
      if (auth.refreshedCookie) {
        headers['Set-Cookie'] = auth.refreshedCookie;
      }
      return jsonResponse(
        {
          authenticated: true,
          user: sanitizeUser(auth.user, auth.session.expiresAt),
          env,
        },
        200,
        headers
      );
    }

    return jsonResponse({ error: 'Unsupported GET action' }, 400);
  } catch (error) {
    return buildSafeApiErrorResponse({ path: '/api/auth', method: 'GET', ip, action, error });
  }
}

export async function POST(request: Request): Promise<Response> {
  const action = getAction(request);
  const guard = await guardApiRequest(request, '/api/auth', {
    action,
    burstLimit: 20,
    sustainedLimit: 60,
  });
  if (guard.blockedResponse) return guard.blockedResponse;
  const { ip, secure } = guard;
  const appOrigin = getAppOrigin(request);

  try {
    if (!isSameOriginPost(request)) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action,
        event: 'csrf_origin_blocked',
        status: 403,
        reason: 'Cross-origin POST rejected.',
      });
      return jsonResponse({ error: 'Cross-origin request blocked.' }, 403);
    }

    return await handleAuthPost({ request, action, ip, secure, appOrigin });
  } catch (error) {
    return buildSafeApiErrorResponse({ path: '/api/auth', method: 'POST', ip, action, error });
  }
}

async function handleAuthPost(ctx: {
  request: Request;
  action: string;
  ip: string;
  secure: boolean;
  appOrigin: string;
}): Promise<Response> {
  const { request, action, ip, secure, appOrigin } = ctx;

  let body: Record<string, unknown> = {};
  try {
    const raw = await request.text();
    if (raw.length > MAX_AUTH_BODY_BYTES) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action,
        event: 'payload_too_large',
        status: 413,
      });
      return jsonResponse({ error: 'Request payload too large.' }, 413);
    }
    if (raw.length > 0 && !isAllowedJsonContentType(request, true)) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action,
        event: 'unsupported_media_type',
        status: 415,
      });
      return jsonResponse({ error: 'Unsupported Content-Type. Expected application/json.' }, 415);
    }
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return jsonResponse({ error: 'Invalid JSON request object.' }, 400);
      }
      body = parsed as Record<string, unknown>;
    }
  } catch {
    await recordSuspiciousActivity({
      ip,
      path: '/api/auth',
      method: 'POST',
      action,
      event: 'malformed_json_body',
      status: 400,
    });
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  if (isHoneypotTriggered(body)) {
    await recordSuspiciousActivity({
      ip,
      path: '/api/auth',
      method: 'POST',
      action,
      event: 'bot_honeypot_triggered',
      status: 403,
      reason: 'Hidden honeypot field populated by automated bot.',
    });
    return jsonResponse({ error: 'Automated submission blocked.' }, 403);
  }

  if (hasPrivilegedBodyFields(body)) {
    await recordSuspiciousActivity({
      ip,
      path: '/api/auth',
      method: 'POST',
      action,
      event: 'mass_assignment_blocked',
      status: 403,
      reason: 'Protected account fields supplied by client.',
    });
    return jsonResponse({ error: 'Forbidden: protected account fields cannot be set by client.' }, 403);
  }

  const isAuthSessionAction = action === 'change-password' || action === 'logout-all' || action === 'logout';
  if (!isAuthSessionAction) {
    const unauthIdorError = detectForeignObjectReference(request, body, undefined);
    if (unauthIdorError) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action,
        event: 'idor_attempt_blocked',
        status: 403,
        reason: unauthIdorError,
      });
      return jsonResponse({ error: unauthIdorError }, 403);
    }
  }

  if (action === 'register') {
    const retryAfter =
      (await checkIpRateLimit(ip, 'register_burst_ip', 3, 60)) ||
      (await checkIpRateLimit(ip, 'register_ip', 5));
    if (retryAfter) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action,
        event: 'register_rate_limited',
        status: 429,
      });
      return jsonResponse(
        { error: `Too many signup attempts. Try again in ${retryAfter}s.` },
        429,
        { 'Retry-After': String(retryAfter) }
      );
    }

    const name = String(body.name || '').trim().slice(0, 60);
    const email = normalizeEmail(String(body.email || ''));
    const password = String(body.password || '');
    const referredBy = String(body.referredBy || '').trim().slice(0, 60) || undefined;

    if (!name) return jsonResponse({ error: 'Name is required.' }, 400);
    if (!isValidEmail(email)) return jsonResponse({ error: 'Enter a valid email address.' }, 400);

    const emailRetryAfter = await checkScopedRateLimit(`register_email:${sha256Hex(email)}`, 3);
    if (emailRetryAfter) {
      return jsonResponse(
        { error: `Too many signup attempts for this email. Try again in ${emailRetryAfter}s.` },
        429,
        { 'Retry-After': String(emailRetryAfter) }
      );
    }

    const pwErr = validatePasswordStrength(password);
    if (pwErr) return jsonResponse({ error: pwErr }, 400);

    const existing = await getUserByEmail(email);
    if (existing) {
      if (!existing.emailVerified) {
        // Overwrite unverified placeholder so a prior squatter cannot hijack verification
        existing.name = name;
        existing.referredBy = referredBy;
        existing.passwordHash = hashPassword(password);
        existing.sessionVersion += 1;
        existing.resetNonce = undefined;
        existing.updatedAt = new Date().toISOString();
        await saveUser(existing);

        const token = await createEmailVerificationToken(existing);
        const link = `${appOrigin}/?verifyToken=${encodeURIComponent(token)}`;
        const safeName = escapeHtml(existing.name);
        const safeLink = escapeHtml(link);
        const sent = await sendTransactionalEmail({
          to: existing.email,
          subject: 'Verify your Personal Expense Tracker email',
          html: `<p>Hi ${safeName},</p><p>Verify your email within 30 minutes:</p><p><a href="${safeLink}">${safeLink}</a></p>`,
          text: `Hi ${existing.name}, verify your email within 30 minutes: ${link}`,
          linkForDevLog: link,
        });
        if (sent.missingProvider) {
          return jsonResponse(
            { error: 'Email delivery is not configured on the server.' },
            503
          );
        }
      }
      return jsonResponse({
        ok: true,
        requiresVerification: true,
        message: 'Check your email inbox for a verification link (expires in 30 minutes).',
      });
    }

    const user: ServerUserRecord = {
      id: `usr_${crypto.randomBytes(12).toString('hex')}`,
      email,
      name,
      referredBy,
      passwordHash: hashPassword(password),
      emailVerified: false,
      sessionVersion: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveUser(user);

    const token = await createEmailVerificationToken(user);
    const link = `${appOrigin}/?verifyToken=${encodeURIComponent(token)}`;
    const safeName = escapeHtml(user.name);
    const safeLink = escapeHtml(link);
    const sent = await sendTransactionalEmail({
      to: user.email,
      subject: 'Verify your Personal Expense Tracker email',
      html: `<p>Hi ${safeName},</p><p>Click below to verify your email (valid for 30 minutes):</p><p><a href="${safeLink}">${safeLink}</a></p>`,
      text: `Hi ${user.name}, verify your email within 30 minutes: ${link}`,
      linkForDevLog: link,
    });

    if (sent.missingProvider) {
      return jsonResponse(
        { error: 'Email delivery is not configured on the server (set RESEND_API_KEY in Vercel).' },
        503
      );
    }

    logSecurityEvent({
      event: 'register_account_created',
      severity: 'info',
      ip,
      method: 'POST',
      path: '/api/auth',
      action: 'register',
      status: 200,
      userId: user.id,
      email: user.email,
    });

    return jsonResponse({
      ok: true,
      requiresVerification: true,
      message: 'Account created! Check your email for the verification link (expires in 30 minutes).',
    });
  }

  if (action === 'verify-email') {
    const verifyRetry = await checkIpRateLimit(ip, 'verify_ip', 10);
    if (verifyRetry) {
      return jsonResponse(
        { error: `Too many verification attempts. Try again in ${verifyRetry}s.` },
        429,
        { 'Retry-After': String(verifyRetry) }
      );
    }
    const token = String(body.token || '').trim();
    const user = await consumeEmailVerificationToken(token);
    if (!user) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action: 'verify-email',
        event: 'verify_email_failed',
        status: 400,
      });
      return jsonResponse({ error: 'Verification link is invalid or has expired.' }, 400);
    }
    const { setCookie, expiresAt } = await createSession(user, secure);
    logSecurityEvent({
      event: 'verify_email_success',
      severity: 'info',
      ip,
      method: 'POST',
      path: '/api/auth',
      action: 'verify-email',
      status: 200,
      userId: user.id,
      email: user.email,
    });
    return jsonResponse(
      { ok: true, user: sanitizeUser(user, expiresAt), message: 'Email verified and signed in!' },
      200,
      { 'Set-Cookie': setCookie }
    );
  }

  if (action === 'resend-verification') {
    const email = normalizeEmail(String(body.email || ''));
    const retryAfter =
      (await checkIpRateLimit(ip, 'resend_ip', 5)) ||
      (await checkIpRateLimit(ip, `resend_${sha256Hex(email)}`, 3));
    if (retryAfter) {
      return jsonResponse(
        { error: `Please wait ${retryAfter}s before requesting another email.` },
        429,
        { 'Retry-After': String(retryAfter) }
      );
    }
    if (isValidEmail(email)) {
      const user = await getUserByEmail(email);
      if (user && !user.emailVerified) {
        const token = await createEmailVerificationToken(user);
        const link = `${appOrigin}/?verifyToken=${encodeURIComponent(token)}`;
        const safeName = escapeHtml(user.name);
        const safeLink = escapeHtml(link);
        const sent = await sendTransactionalEmail({
          to: user.email,
          subject: 'Verify your Personal Expense Tracker email',
          html: `<p>Hi ${safeName},</p><p>Verify your email (expires in 30 minutes):</p><p><a href="${safeLink}">${safeLink}</a></p>`,
          text: `Verify your email within 30 minutes: ${link}`,
          linkForDevLog: link,
        });
        if (sent.missingProvider) {
          return jsonResponse(
            { error: 'Email delivery is not configured on the server.' },
            503
          );
        }
      }
    }
    return jsonResponse({
      ok: true,
      message: 'If an unverified account exists for that email, a verification link has been sent.',
    });
  }

  if (action === 'login') {
    const email = normalizeEmail(String(body.email || ''));
    const password = String(body.password || '');

    const retryAfter =
      (await checkIpRateLimit(ip, 'login_burst_ip', 8, 60)) ||
      (await checkLoginRateLimit(ip, email));
    if (retryAfter) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action: 'login',
        event: 'login_rate_limited',
        status: 429,
        email,
      });
      return jsonResponse(
        { error: `Too many failed login attempts. Try again in ${retryAfter} seconds.` },
        429,
        { 'Retry-After': String(retryAfter) }
      );
    }

    if (!isValidEmail(email) || !password || password.length > 128) {
      return jsonResponse({ error: 'Valid email and password are required.' }, 400);
    }

    const respondInvalidLogin = async (reason: string, userId?: string) => {
      const { remaining, retryAfter: lockoutAfter } = await recordLoginFailure(ip, email);
      const status = remaining > 0 ? 401 : 429;
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action: 'login',
        event: remaining > 0 ? 'login_failed' : 'login_account_locked',
        status,
        userId,
        email,
        reason,
      });
      if (remaining > 0) {
        return jsonResponse(
          { error: `Invalid email or password. ${remaining} attempt(s) remaining before lockout.` },
          401
        );
      }
      return jsonResponse(
        { error: 'Too many failed login attempts. Try again in 15 minutes.' },
        429,
        { 'Retry-After': String(lockoutAfter) }
      );
    };

    const user = await getUserByEmail(email);
    if (!user) {
      getDummyVerifyDelay(password);
      return respondInvalidLogin('unknown_email');
    }

    const valid = verifyPassword(password, user.passwordHash);
    if (!valid) {
      return respondInvalidLogin('invalid_password', user.id);
    }

    if (!user.emailVerified) {
      logSecurityEvent({
        event: 'login_blocked_unverified',
        severity: 'warn',
        ip,
        method: 'POST',
        path: '/api/auth',
        action: 'login',
        status: 403,
        userId: user.id,
        email: user.email,
      });
      return jsonResponse(
        {
          error: 'Please verify your email address before signing in.',
          code: 'EMAIL_NOT_VERIFIED',
        },
        403
      );
    }

    await clearLoginFailures(ip, email);
    const { setCookie, expiresAt } = await createSession(user, secure);
    logSecurityEvent({
      event: 'login_success',
      severity: 'info',
      ip,
      method: 'POST',
      path: '/api/auth',
      action: 'login',
      status: 200,
      userId: user.id,
      email: user.email,
    });
    return jsonResponse(
      { ok: true, user: sanitizeUser(user, expiresAt) },
      200,
      { 'Set-Cookie': setCookie }
    );
  }

  if (action === 'forgot-password') {
    const email = normalizeEmail(String(body.email || ''));
    const retryAfter =
      (await checkIpRateLimit(ip, 'forgot_ip', 5)) ||
      (await checkIpRateLimit(ip, `forgot_${sha256Hex(email)}`, 3));
    if (retryAfter) {
      return jsonResponse(
        { error: `Too many reset requests. Try again in ${retryAfter}s.` },
        429,
        { 'Retry-After': String(retryAfter) }
      );
    }

    if (isValidEmail(email)) {
      const user = await getUserByEmail(email);
      if (user) {
        const token = await createPasswordResetToken(user);
        const link = `${appOrigin}/?resetToken=${encodeURIComponent(token)}`;
        const safeName = escapeHtml(user.name);
        const safeLink = escapeHtml(link);
        const sent = await sendTransactionalEmail({
          to: user.email,
          subject: 'Reset your Personal Expense Tracker password',
          html: `<p>Hi ${safeName},</p><p>Reset your password within 15 minutes:</p><p><a href="${safeLink}">${safeLink}</a></p><p>If you did not request this, ignore this email.</p>`,
          text: `Reset your password within 15 minutes: ${link}`,
          linkForDevLog: link,
        });
        if (sent.missingProvider) {
          return jsonResponse(
            { error: 'Email delivery is not configured on the server.' },
            503
          );
        }
      }
    }

    return jsonResponse({
      ok: true,
      message: 'If an account exists for that email, a password reset link (valid 15 minutes) has been sent.',
    });
  }

  if (action === 'reset-password') {
    const retryAfter = await checkIpRateLimit(ip, 'reset_ip', 10);
    if (retryAfter) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action: 'reset-password',
        event: 'reset_rate_limited',
        status: 429,
      });
      return jsonResponse(
        { error: `Too many attempts. Try again in ${retryAfter}s.` },
        429,
        { 'Retry-After': String(retryAfter) }
      );
    }

    const token = String(body.token || '').trim();
    const newPassword = String(body.newPassword || '');
    const result = await consumePasswordResetToken(token, newPassword);
    if (!result.ok) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action: 'reset-password',
        event: 'reset_password_failed',
        status: 400,
        reason: result.error,
      });
      return jsonResponse({ error: result.error || 'Password reset failed.' }, 400);
    }

    const clearedCookie = await revokeSessionFromCookie(request.headers.get('cookie'), secure);
    logSecurityEvent({
      event: 'reset_password_success',
      severity: 'info',
      ip,
      method: 'POST',
      path: '/api/auth',
      action: 'reset-password',
      status: 200,
    });
    return jsonResponse(
      { ok: true, message: 'Password updated and all prior sessions revoked. Please sign in.' },
      200,
      { 'Set-Cookie': clearedCookie }
    );
  }

  if (action === 'change-password') {
    const auth = await authenticateRequest(request.headers.get('cookie'), secure);
    if (!auth) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action: 'change-password',
        event: 'unauthorized_auth_action',
        status: 401,
      });
      return jsonResponse({ error: 'Authentication required.' }, 401);
    }

    const idorError = detectForeignObjectReference(request, body, auth.user.id);
    if (idorError) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action: 'change-password',
        event: 'idor_attempt_blocked',
        status: 403,
        userId: auth.user.id,
        reason: idorError,
      });
      return jsonResponse({ error: idorError }, 403);
    }

    const retryAfter = await checkScopedRateLimit(`change_pw:${auth.user.id}`, 8);
    if (retryAfter) {
      return jsonResponse(
        { error: `Too many password change attempts. Try again in ${retryAfter}s.` },
        429,
        { 'Retry-After': String(retryAfter) }
      );
    }

    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    if (!currentPassword || currentPassword.length > 128 || !verifyPassword(currentPassword, auth.user.passwordHash)) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action: 'change-password',
        event: 'change_password_failed',
        status: 401,
        userId: auth.user.id,
      });
      return jsonResponse({ error: 'Current password is incorrect.' }, 401);
    }

    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) return jsonResponse({ error: strengthErr }, 400);

    auth.user.passwordHash = hashPassword(newPassword);
    auth.user.resetNonce = undefined;
    auth.user.sessionVersion += 1;
    auth.user.updatedAt = new Date().toISOString();
    await saveUser(auth.user);

    const { setCookie, expiresAt } = await createSession(auth.user, secure);
    logSecurityEvent({
      event: 'change_password_success',
      severity: 'info',
      ip,
      method: 'POST',
      path: '/api/auth',
      action: 'change-password',
      status: 200,
      userId: auth.user.id,
    });
    return jsonResponse(
      { ok: true, user: sanitizeUser(auth.user, expiresAt), message: 'Password changed and other sessions revoked.' },
      200,
      { 'Set-Cookie': setCookie }
    );
  }

  if (action === 'logout') {
    const auth = await authenticateRequest(request.headers.get('cookie'), secure);
    const idorError = detectForeignObjectReference(request, body, auth?.user.id);
    if (idorError) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action: 'logout',
        event: 'idor_attempt_blocked',
        status: 403,
        userId: auth?.user.id,
        reason: idorError,
      });
      return jsonResponse({ error: idorError }, 403);
    }

    const clearedCookie = await revokeSessionFromCookie(request.headers.get('cookie'), secure, auth?.user.id);
    logSecurityEvent({
      event: 'logout',
      severity: 'info',
      ip,
      method: 'POST',
      path: '/api/auth',
      action: 'logout',
      status: 200,
      userId: auth?.user.id,
    });
    return jsonResponse({ ok: true }, 200, { 'Set-Cookie': clearedCookie });
  }

  if (action === 'logout-all') {
    const auth = await authenticateRequest(request.headers.get('cookie'), secure);
    if (!auth) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action: 'logout-all',
        event: 'unauthorized_auth_action',
        status: 401,
      });
      return jsonResponse({ error: 'Authentication required.' }, 401);
    }

    const idorError = detectForeignObjectReference(request, body, auth.user.id);
    if (idorError) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/auth',
        method: 'POST',
        action: 'logout-all',
        event: 'idor_attempt_blocked',
        status: 403,
        userId: auth.user.id,
        reason: idorError,
      });
      return jsonResponse({ error: idorError }, 403);
    }

    auth.user.sessionVersion += 1;
    auth.user.updatedAt = new Date().toISOString();
    await saveUser(auth.user);
    const clearedCookie = await revokeSessionFromCookie(request.headers.get('cookie'), secure, auth.user.id);
    logSecurityEvent({
      event: 'logout_all',
      severity: 'info',
      ip,
      method: 'POST',
      path: '/api/auth',
      action: 'logout-all',
      status: 200,
      userId: auth.user.id,
    });
    return jsonResponse({ ok: true }, 200, { 'Set-Cookie': clearedCookie });
  }

  return jsonResponse({ error: 'Unsupported POST action.' }, 400);
}
