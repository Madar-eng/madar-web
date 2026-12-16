// صفحة الطالب (المرحلة 3): على عنوانها لوحده (LEARN_HOST) ومن غير Cloudflare Access، والدخول بالإيميل وكلمة المرور.
// العنوان ده ما بيوصّلش لأي حاجة من لوحة الأدمن: صفحة الطالب وملفها و/api بتاعته بس، والباقي 404.
// الكوكي HttpOnly + SameSite=Strict، والكتابة من نفس الموقع بس (Origin)، والتوكنات بتتخزن SHA-256.
import type { Env } from './worker.ts';
import { normEmail, okEmail, PW_ITER } from './student.ts';

const COOKIE = 'madar_s';
const SEC = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};
const json = (d: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(d), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SEC, ...extra } });

const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const unhex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], x => parseInt(x, 16));
export const randomHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
export const sha256hex = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export async function pbkdf2(pw: string, saltHex: string, iter = PW_ITER) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(saltHex), iterations: iter }, key, 256));
}
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const okPw = (p: unknown): p is string => typeof p === 'string' && p.length >= 8 && p.length <= 128;
const DUMMY_SALT = '00'.repeat(16);

export async function learn(req: Request, env: Env, url: URL, base: string, secure: boolean): Promise<Response> {
  if (base && url.pathname === base) return Response.redirect(url.origin + base + '/', 302);
  const path = url.pathname.slice(base.length) || '/';
  const stub = env.BILLING.get(env.BILLING.idFromName('billing'));
  const auth = (op: string, ...a: unknown[]): Promise<{ data?: any; error?: string }> => (stub as any).auth(op, ...a);

  if (req.method === 'GET' && (path === '/' || path === '/learn.js')) {
    const r = await env.ASSETS.fetch(new Request(new URL(path === '/' ? '/learn.html' : '/learn.js', url.origin)));
    const h = new Headers(r.headers);
    for (const [k, v] of Object.entries(SEC)) h.set(k, v);
    h.set('cache-control', 'no-cache');
    return new Response(r.body, { status: r.status, headers: h });
  }
  if (!path.startsWith('/api/')) return new Response('Not found', { status: 404, headers: SEC });

  const cookie = /(?:^|;\s*)madar_s=([0-9a-f]{64})(?:;|$)/.exec(req.headers.get('cookie') ?? '')?.[1] ?? '';
  const sessionHash = cookie ? await sha256hex(cookie) : '';
  const setCookie = (tok: string, age: number) => ({ 'set-cookie': `${COOKIE}=${tok}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}` });
  const newSession = async () => { const tok = randomHex(32); return { tok, hash: await sha256hex(tok) }; };

  if (req.method === 'GET' && path === '/api/me') {
    if (!sessionHash) return json({ error: 'signed_out' }, 401);
    const r = await auth('me', sessionHash);
    if (r.error || !r.data) return json({ error: 'signed_out' }, 401, setCookie('', 0));
    return json({ data: r.data });
  }
  if (req.method !== 'POST') return json({ error: 'not_found' }, 404);
  if (req.headers.get('origin') !== url.origin) return json({ error: 'forbidden' }, 403);
  const text = await req.text();
  if (text.length > 4000) return json({ error: 'too_large' }, 413);
  let b: any = {};
  try { b = text ? JSON.parse(text) : {}; } catch { return json({ error: 'bad_request' }, 400); }
  const ip = req.headers.get('cf-connecting-ip') ?? 'local';

  if (path === '/api/login') {
    const email = normEmail(b.email), pw = b.password;
    if (!okEmail(email) || typeof pw !== 'string' || !pw || pw.length > 128) return json({ error: 'bad_login' }, 400);
    const r = await auth('lookup', email, ip);
    if (r.data?.locked) return json({ error: 'locked' }, 429);
    const c = r.data;
    const got = await pbkdf2(pw, c?.salt ?? DUMMY_SALT, c?.iter ?? PW_ITER);
    if (!c || !same(got, c.hash)) { await auth('loginFailed', email, ip); return json({ error: 'bad_login' }, 401); }
    const s = await newSession();
    const ok = await auth('loginOk', email, c.student_id, s.hash);
    if (ok.error) return json({ error: ok.error }, 500);
    return json({ data: true }, 200, setCookie(s.tok, 30 * 86400));
  }
  if (path === '/api/setup-info') {
    const r = typeof b.token === 'string' && /^[0-9a-f]{64}$/.test(b.token) ? await auth('setupInfo', await sha256hex(b.token)) : { data: null };
    if (!r.data) return json({ error: 'bad_token' }, 400);
    return json({ data: { email: r.data.email, full_name: r.data.full_name } });
  }
  if (path === '/api/setup') {
    if (typeof b.token !== 'string' || !/^[0-9a-f]{64}$/.test(b.token)) return json({ error: 'bad_token' }, 400);
    if (!okPw(b.password)) return json({ error: 'weak_password' }, 400);
    const salt = randomHex(16), s = await newSession();
    const r = await auth('setupFinish', await sha256hex(b.token), { hash: await pbkdf2(b.password, salt), salt, iter: PW_ITER }, s.hash);
    if (r.error) return json({ error: r.error }, 400);
    return json({ data: true }, 200, setCookie(s.tok, 30 * 86400));
  }
  if (path === '/api/logout') {
    if (sessionHash) await auth('logout', sessionHash);
    return json({ data: true }, 200, setCookie('', 0));
  }
  if (path === '/api/password') {
    if (!sessionHash) return json({ error: 'signed_out' }, 401);
    const who = await auth('session', sessionHash);
    if (!who.data) return json({ error: 'signed_out' }, 401);
    if (!okPw(b.new_password)) return json({ error: 'weak_password' }, 400);
    const c = (await auth('creds', who.data)).data;
    if (!c || typeof b.password !== 'string' || !same(await pbkdf2(b.password, c.salt, c.iter), c.hash)) {
      await auth('loginFailed', c?.email ?? '', ip);
      return json({ error: 'bad_login' }, 401);
    }
    const salt = randomHex(16), s = await newSession();
    const r = await auth('changePassword', who.data, { hash: await pbkdf2(b.new_password, salt), salt, iter: PW_ITER }, s.hash);
    if (r.error) return json({ error: r.error }, 400);
    return json({ data: true }, 200, setCookie(s.tok, 30 * 86400));
  }
  return json({ error: 'not_found' }, 404);
}
