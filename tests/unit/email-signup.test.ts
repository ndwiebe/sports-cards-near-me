import { describe, expect, it } from 'vitest';
import { SIGNUP_CONSENT_VERSION } from '../../src/lib/signup';
// Plain Cloudflare Worker module — no types of its own, so `fetch` is untyped here.
import worker, { cleanEmail } from '../../worker/email-signup/index.js';

const SITE = 'https://sportscardsnearme.ca';

function fakeEnv({ allow = true, dbFails = false } = {}) {
  const rows: unknown[][] = [];
  return {
    rows,
    env: {
      LIMITER: { limit: async () => ({ success: allow }) },
      DB: {
        prepare: () => ({
          bind: (...row: unknown[]) => ({
            run: async () => {
              if (dbFails) throw new Error('down');
              rows.push(row);
            },
          }),
        }),
      },
    },
  };
}

const good = { email: 'Collector@Example.com ', consent: SIGNUP_CONSENT_VERSION, page: '/shows/', website: '' };
const signup = (body: unknown = good, origin = SITE, method = 'POST') =>
  new Request('https://signup.example/', {
    method,
    headers: { Origin: origin, 'CF-Connecting-IP': '203.0.113.9' },
    ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });

describe('email sign-up worker', () => {
  it('saves the address, time, wording version and page, and never the IP address', async () => {
    const { env, rows } = fakeEnv();
    expect((await worker.fetch(signup(), env)).status).toBe(204);
    expect(rows).toEqual([['collector@example.com', expect.stringMatching(/^\d{4}-.*Z$/), SIGNUP_CONSENT_VERSION, '/shows/']]);
    expect(JSON.stringify(rows)).not.toContain('203.0.113.9');
  });

  it('has no way to read the list', async () => {
    const { env, rows } = fakeEnv();
    const res = await worker.fetch(signup(undefined, SITE, 'GET'), env);
    expect(res.status).toBe(405);
    expect(await res.text()).toBe('');
    expect(rows).toEqual([]);
  });

  it.each([
    ['another site', signup(good, 'https://elsewhere.example'), {}, 403],
    ['too many tries', signup(), { allow: false }, 429],
    ['broken JSON', signup('{'), {}, 400],
    ['JSON null', signup('null'), {}, 400],
    ['no consent version', signup({ ...good, consent: undefined }), {}, 400],
    ['an oversized body', signup({ ...good, page: 'x'.repeat(2000) }), {}, 413],
    ['the hidden field filled in', signup({ ...good, website: 'spam' }), {}, 204],
  ])('saves nothing for %s', async (_why, request, options, status) => {
    const { env, rows } = fakeEnv(options);
    expect((await worker.fetch(request, env)).status).toBe(status);
    expect(rows).toEqual([]);
  });

  it('says so when the save fails', async () => {
    expect((await worker.fetch(signup(), fakeEnv({ dbFails: true }).env)).status).toBe(500);
  });

  it('drops a page value it does not recognise but keeps the sign-up', async () => {
    const { env, rows } = fakeEnv();
    await worker.fetch(signup({ ...good, page: '/x?email=a' }), env);
    expect(rows[0]?.[3]).toBeNull();
  });
});

describe('cleanEmail', () => {
  it.each(['a@b.ca', 'first.last+cards@mail.example.co'])('accepts %s', (e) => expect(cleanEmail(e)).toBe(e));
  it.each(['', 'a@b', 'a b@c.ca', 'a@b.ca,c@d.ca', '<a@b.ca>', 'a@.ca', 'a@@b.ca', `${'a'.repeat(250)}@b.ca`, 5, null])(
    'refuses %s',
    (e) => expect(cleanEmail(e)).toBeNull(),
  );
});
