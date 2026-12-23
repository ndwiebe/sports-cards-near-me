/**
 * Saves newsletter sign-ups to a private D1 database. It only ever writes: there
 * is no route that reads the list back, and it has no way to send email. The IP
 * address is used in passing to slow down abuse and is never stored.
 */
const ALLOWED_ORIGIN = 'https://sportscardsnearme.ca';
const EMAIL_RE = /^[^\s@<>"',;:\\()[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,63}$/;
const PAGE_RE = /^\/[a-z0-9\-/]{0,150}$/;
const CONSENT_RE = /^\d{4}-\d{2}-\d{2}[a-z]?$/;
const MAX_BODY = 1000;

/** @param {unknown} value */
export function cleanEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

export default {
  async fetch(request, env) {
    const headers = {
      'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
    };
    const reply = (status) => new Response(null, { status, headers });

    if (request.method === 'OPTIONS') return reply(204);
    if (request.method !== 'POST') return reply(405);
    // CORS headers alone do not stop a request being processed, so refuse here.
    if (request.headers.get('Origin') !== ALLOWED_ORIGIN) return reply(403);

    const { success } = await env.LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
    if (!success) return reply(429);

    let body;
    try {
      const text = await request.text();
      if (text.length > MAX_BODY) return reply(413);
      body = JSON.parse(text);
    } catch {
      return reply(400);
    }

    // The form hides this field, so only a script fills it in. Answer as normal.
    if (body?.website) return reply(204);

    const email = cleanEmail(body?.email);
    const consent = body?.consent;
    if (email === null || typeof consent !== 'string' || !CONSENT_RE.test(consent)) return reply(400);
    const page = typeof body.page === 'string' && PAGE_RE.test(body.page) ? body.page : null;

    // A repeat sign-up keeps the first record and gets the same answer as a new
    // one, so the form can't be used to find out who is on the list.
    try {
      await env.DB.prepare(
        'INSERT INTO signups (email, signed_up_at, consent_version, page) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING',
      ).bind(email, new Date().toISOString(), consent, page).run();
    } catch {
      console.error('sign-up not saved');
      return reply(500);
    }
    return reply(204);
  },
};
