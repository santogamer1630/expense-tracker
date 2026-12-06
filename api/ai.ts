import {
  authenticateRequest,
  checkScopedRateLimit,
  detectForeignObjectReference,
  enforceProductionHttps,
  getClientIp,
  isAllowedJsonContentType,
  isHttpsRequest,
  isSameOriginPost,
  isValidUserId,
} from './_lib/authEngine.js';
import {
  buildSafeApiErrorResponse,
  logSecurityEvent,
  recordSuspiciousActivity,
  trackTrafficAndDetectAnomalies,
} from './_lib/securityLogger.js';

const MAX_AI_BODY_BYTES = 8 * 1024 * 1024; // 8 MB for base64 receipt images
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

function getServerGeminiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function getAction(request: Request): string {
  try {
    return new URL(request.url, 'https://localhost').searchParams.get('action') || '';
  } catch {
    return '';
  }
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

export async function GET(request: Request): Promise<Response> {
  const httpsViolation = enforceProductionHttps(request);
  if (httpsViolation) return httpsViolation;

  const ip = getClientIp(request.headers);
  const action = getAction(request);
  const secure = isHttpsRequest(request.url, request.headers);

  try {
    const traffic = await trackTrafficAndDetectAnomalies(ip, '/api/ai', 'GET');
    if (traffic.blocked) {
      return jsonResponse({ error: 'Too many requests. Please slow down.' }, 429, {
        'Retry-After': String(traffic.retryAfter || 60),
      });
    }

    const auth = await authenticateRequest(request.headers.get('cookie'), secure);
    if (!auth || !isValidUserId(auth.user.id)) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/ai',
        method: 'GET',
        action,
        event: 'unauthorized_ai_status',
        status: 401,
      });
      return jsonResponse({ error: 'Unauthorized: active verified session required.' }, 401);
    }

    const idorError = detectForeignObjectReference(request, null, auth.user.id);
    if (idorError) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/ai',
        method: 'GET',
        action,
        event: 'idor_attempt_blocked',
        status: 403,
        userId: auth.user.id,
        reason: idorError,
      });
      return jsonResponse({ error: idorError }, 403);
    }

    const headers: Record<string, string> = {};
    if (auth.refreshedCookie) headers['Set-Cookie'] = auth.refreshedCookie;

    return jsonResponse(
      { geminiConfigured: Boolean(getServerGeminiKey()) },
      200,
      headers
    );
  } catch (error) {
    return buildSafeApiErrorResponse({ path: '/api/ai', method: 'GET', ip, action, error });
  }
}

export async function POST(request: Request): Promise<Response> {
  const httpsViolation = enforceProductionHttps(request);
  if (httpsViolation) return httpsViolation;

  const ip = getClientIp(request.headers);
  const action = getAction(request);
  const secure = isHttpsRequest(request.url, request.headers);

  try {
    const traffic = await trackTrafficAndDetectAnomalies(ip, '/api/ai', 'POST');
    if (traffic.blocked) {
      return jsonResponse({ error: 'Too many requests. Please slow down.' }, 429, {
        'Retry-After': String(traffic.retryAfter || 60),
      });
    }

    if (!isSameOriginPost(request)) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/ai',
        method: 'POST',
        action,
        event: 'csrf_origin_blocked',
        status: 403,
      });
      return jsonResponse({ error: 'Cross-origin request blocked.' }, 403);
    }

    const auth = await authenticateRequest(request.headers.get('cookie'), secure);
    if (!auth || !isValidUserId(auth.user.id)) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/ai',
        method: 'POST',
        action,
        event: 'unauthorized_ai_call',
        status: 401,
      });
      return jsonResponse({ error: 'Unauthorized: active verified session required.' }, 401);
    }

    const headers: Record<string, string> = {};
    if (auth.refreshedCookie) headers['Set-Cookie'] = auth.refreshedCookie;

    const retryAfter = await checkScopedRateLimit(`ai_user:${auth.user.id}`, 30);
    if (retryAfter) {
      return jsonResponse(
        { error: `AI request limit reached. Try again in ${retryAfter}s.` },
        429,
        { ...headers, 'Retry-After': String(retryAfter) }
      );
    }

    const raw = await request.text();
    if (raw.length > MAX_AI_BODY_BYTES) {
      return jsonResponse({ error: 'AI payload too large.' }, 413, headers);
    }
    if (raw.length > 0 && !isAllowedJsonContentType(request, true)) {
      return jsonResponse({ error: 'Unsupported Content-Type. Expected application/json.' }, 415, headers);
    }

    let body: Record<string, unknown> = {};
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return jsonResponse({ error: 'Invalid JSON request object.' }, 400, headers);
      }
      body = parsed as Record<string, unknown>;
    }

    const idorError = detectForeignObjectReference(request, body, auth.user.id);
    if (idorError) {
      await recordSuspiciousActivity({
        ip,
        path: '/api/ai',
        method: 'POST',
        action,
        event: 'idor_attempt_blocked',
        status: 403,
        userId: auth.user.id,
        reason: idorError,
      });
      return jsonResponse({ error: idorError }, 403, headers);
    }

    const apiKey = getServerGeminiKey();
    if (!apiKey) {
      return jsonResponse(
        {
          available: false,
          ok: false,
          error: 'Server Gemini AI key is not configured. Using local intelligence mode.',
        },
        200,
        headers
      );
    }

    if (action === 'test') {
      const res = await fetch(GEMINI_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
          generationConfig: { maxOutputTokens: 10 },
        }),
      });
      if (!res.ok) {
        logSecurityEvent({
          event: 'ai_upstream_test_failed',
          severity: 'warn',
          ip,
          method: 'POST',
          path: '/api/ai',
          action: 'test',
          status: res.status,
          userId: auth.user.id,
        });
        return jsonResponse({ available: true, ok: false, upstreamStatus: res.status }, 200, headers);
      }
      return jsonResponse({ available: true, ok: true }, 200, headers);
    }

    if (action === 'cfo') {
      const question = String(body.question || '').trim().slice(0, 1500);
      if (!question) {
        return jsonResponse({ error: 'Question is required.' }, 400, headers);
      }
      const userName = String(body.userName || auth.user.name || 'User').slice(0, 60);
      const snapshot = body.contextSnapshot ?? {};

      const res = await fetch(GEMINI_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `You are Personal Expense Tracker AI CFO speaking directly to ${userName}. Be practical, concise, and cite exact numbers from the user's live financial snapshot below. Never use the term "net worth"; refer to Total Balance, Liquid Cash, and Investments.\n\nLIVE FINANCIAL SNAPSHOT:\n${JSON.stringify(snapshot)}\n\nUSER QUESTION: ${question}`,
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.35, maxOutputTokens: 700 },
        }),
      });

      if (!res.ok) {
        return jsonResponse({ available: false, upstreamStatus: res.status }, 200, headers);
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!text) {
        return jsonResponse({ available: false }, 200, headers);
      }
      return jsonResponse({ available: true, text }, 200, headers);
    }

    if (action === 'scan-bill') {
      const prompt = String(body.prompt || '').trim().slice(0, 12000);
      if (!prompt) {
        return jsonResponse({ error: 'Prompt is required.' }, 400, headers);
      }
      const parts: Array<Record<string, unknown>> = [{ text: prompt }];
      const base64 = typeof body.base64 === 'string' ? body.base64.trim() : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
      if (base64 && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(mimeType)) {
        parts.push({
          inline_data: {
            mime_type: mimeType,
            data: base64,
          },
        });
      }

      const res = await fetch(GEMINI_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!res.ok) {
        return jsonResponse({ available: false, upstreamStatus: res.status }, 200, headers);
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawJsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawJsonText) {
        return jsonResponse({ available: false }, 200, headers);
      }
      return jsonResponse({ available: true, rawJsonText }, 200, headers);
    }

    return jsonResponse({ error: 'Unsupported AI action.' }, 400, headers);
  } catch (error) {
    return buildSafeApiErrorResponse({ path: '/api/ai', method: 'POST', ip, action, error });
  }
}
