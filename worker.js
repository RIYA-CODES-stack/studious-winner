/**
 * Cloudflare Worker: server-side Turnstile verification + per-IP rate limit.
 * Required bindings/secrets:
 *   Secret: TURNSTILE_SECRET
 *   Variable: ALLOWED_ORIGIN (exact published website origin, no trailing slash)
 *   KV namespace binding: RATE_LIMIT
 */
const corsHeaders = (origin) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin',
  'Cache-Control': 'no-store'
});

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (!env.ALLOWED_ORIGIN || origin !== env.ALLOWED_ORIGIN) {
      return new Response('Forbidden origin', { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }
    const headers = corsHeaders(env.ALLOWED_ORIGIN);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return Response.json({ ok: false, message: 'Method not allowed' }, { status: 405, headers });

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const bucket = `ip:${ip}`;
    const now = Date.now();
    const windowMs = 10 * 60 * 1000;
    const maxRequests = 25;
    let record = { count: 0, start: now };
    try { record = await env.RATE_LIMIT.get(bucket, 'json') || record; } catch {}
    if (now - record.start > windowMs) record = { count: 0, start: now };
    if (record.count >= maxRequests) {
      return Response.json({ ok: false, message: 'Too many run attempts. Please wait 10 minutes and try again.' }, { status: 429, headers });
    }

    let body;
    try { body = await request.json(); } catch { return Response.json({ ok: false, message: 'Invalid request.' }, { status: 400, headers }); }
    if (typeof body.token !== 'string' || body.token.length < 10 || body.token.length > 4096) {
      return Response.json({ ok: false, message: 'Human verification is required.' }, { status: 400, headers });
    }

    const form = new FormData();
    form.append('secret', env.TURNSTILE_SECRET);
    form.append('response', body.token);
    form.append('remoteip', ip);
    let result;
    try {
      const verifyResponse = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
      result = await verifyResponse.json();
    } catch {
      return Response.json({ ok: false, message: 'Verification service temporarily unavailable.' }, { status: 503, headers });
    }
    if (!result.success) {
      return Response.json({ ok: false, message: 'Human verification failed. Please try again.' }, { status: 403, headers });
    }

    record.count += 1;
    await env.RATE_LIMIT.put(bucket, JSON.stringify(record), { expirationTtl: 600 });
    return Response.json({ ok: true }, { status: 200, headers });
  }
};
