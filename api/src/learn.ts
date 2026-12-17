// صفحة الطالب (المرحلة 3): على عنوانها لوحده (LEARN_HOST) ومن غير Cloudflare Access، والدخول بالإيميل وكلمة المرور.
// العنوان ده ما بيوصّلش لأي حاجة من لوحة الأدمن: صفحة الطالب وملفها و/api بتاعته بس، والباقي 404.
// الكوكي HttpOnly + SameSite=Strict، والكتابة من نفس الموقع بس (Origin)، والتوكنات بتتخزن SHA-256.
// التطبيق (x-madar-client: app): نفس الـ API، بس الجلسة توكن في Authorization: Bearer بدل الكوكي، فمفيش CSRF ومفيش داعي لـ Origin.
import type { Env } from './worker.ts';
import { normEmail, okEmail, PW_ITER } from './student.ts';
import { vdoOtp } from './video.ts';

const COOKIE = 'madar_s';
const SEC = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-src https://www.youtube-nocookie.com https://player.vdocipher.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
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

  if (req.method === 'GET' && (path === '/' || path === '/learn.js' || path === '/learn-more.js')) {
    const r = await env.ASSETS.fetch(new Request(new URL(path === '/' ? '/learn.html' : path, url.origin)));
    const h = new Headers(r.headers);
    for (const [k, v] of Object.entries(SEC)) h.set(k, v);
    h.set('cache-control', 'no-cache');
    return new Response(r.body, { status: r.status, headers: h });
  }
  if (req.method === 'GET' && (path === '/pdf.min.mjs' || path === '/pdf.worker.min.mjs')) {
    const r = await env.ASSETS.fetch(new Request(new URL(path, url.origin)));
    const h = new Headers(r.headers);
    for (const [k, v] of Object.entries(SEC)) h.set(k, v);
    h.set('content-type', 'text/javascript; charset=utf-8');
    h.set('cache-control', 'public, max-age=86400');
    return new Response(r.body, { status: r.status, headers: h });
  }
  if (!path.startsWith('/api/')) return new Response('Not found', { status: 404, headers: SEC });

  const app = req.headers.get('x-madar-client') === 'app';
  const bearer = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('authorization') ?? '')?.[1] ?? '';
  const cookie = app ? bearer : /(?:^|;\s*)madar_s=([0-9a-f]{64})(?:;|$)/.exec(req.headers.get('cookie') ?? '')?.[1] ?? '';
  const sessionHash = cookie ? await sha256hex(cookie) : '';
  const setCookie = (tok: string, age: number): Record<string, string> => app ? {} : ({ 'set-cookie': `${COOKIE}=${tok}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}` });
  // بعد الدخول: المتصفح بياخد كوكي، والتطبيق بياخد التوكن في الرد
  const signedIn = (tok: string) => json({ data: app ? { token: tok } : true }, 200, setCookie(tok, 30 * 86400));
  const portal = (op: string, ...a: unknown[]): Promise<{ data?: any; error?: string }> => (stub as any).portal(sessionHash, op, ...a);
  const out = (r: { data?: any; error?: string }) => r.error === 'signed_out' ? json({ error: 'signed_out' }, 401, setCookie('', 0))
    : r.error ? json({ error: r.error }, r.error === 'not_found' ? 404 : 400) : json({ data: r.data });
  const newSession = async () => { const tok = randomHex(32); return { tok, hash: await sha256hex(tok) }; };

  if (req.method === 'GET' && path === '/api/me') {
    if (!sessionHash) return json({ error: 'signed_out' }, 401);
    const r = await auth('me', sessionHash);
    if (r.error || !r.data) return json({ error: 'signed_out' }, 401, setCookie('', 0));
    return json({ data: r.data });
  }
  // إعدادات التطبيق (من غير دخول): الواتساب والعلامة المائية والتعليمات، من غير أسعار
  if (req.method === 'GET' && path === '/api/app-settings') {
    return json({ data: await (stub as any).publicSettings() }, 200, { 'cache-control': 'public, max-age=300' });
  }
  const KNOWN_GET = /^\/api\/(courses(\/[0-9a-f-]{36})?|support(\/[0-9a-f-]{36})?|quizzes\/[0-9a-f-]{36}|files\/[0-9a-f-]{36}|qbank\/[0-9a-f-]{36}\/[0-9a-f]{64}\.(png|jpg|jpeg|webp))$/;
  const KNOWN_POST = /^\/api\/(login|signup|setup-info|setup|logout|password|support(\/[0-9a-f-]{36}\/reply)?|quizzes\/[0-9a-f-]{36}\/submit|self-mark|video|device|device\/state|events|playback\/heartbeat|playback\/end|reopen|account\/delete|app\/[a-z_]{3,40})$/;
  if (req.method === 'GET') {
    if (!KNOWN_GET.test(path)) return json({ error: 'not_found' }, 404);
    if (!sessionHash) return json({ error: 'signed_out' }, 401);
    if (path === '/api/courses') return out(await portal('courses'));
    if (path === '/api/support') return out(await portal('tickets'));
    let m = /^\/api\/courses\/([0-9a-f-]{36})$/.exec(path);
    if (m) return out(await portal('course_get', m[1]));
    m = /^\/api\/support\/([0-9a-f-]{36})$/.exec(path);
    if (m) return out(await portal('ticket_get', m[1]));
    m = /^\/api\/quizzes\/([0-9a-f-]{36})$/.exec(path);
    if (m) return out(await portal('quiz_get', m[1]));
    // ملف PDF: بيتفتح جوه الصفحة، ومن غير كاش
    m = /^\/api\/files\/([0-9a-f-]{36})$/.exec(path);
    if (m) {
      const r = await portal('file_key', m[1]);
      if (r.error) return out(r);
      const o = await env.FILES.get(r.data.key);
      if (!o) return json({ error: 'not_found' }, 404);
      return new Response(o.body, { headers: { ...SEC, 'content-type': 'application/pdf', 'cache-control': 'private, no-store', 'x-madar-wm': encodeURIComponent(String(r.data.wm ?? '')),
        'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(String(r.data.title).slice(0, 80))}.pdf` } });
    }
    // صور الأسئلة: لو المادة من مواده بس
    m = /^\/api\/(qbank\/([0-9a-f-]{36})\/[0-9a-f]{64}\.(png|jpg|jpeg|webp))$/.exec(path);
    if (m) {
      const r = await portal('course_ok', m[2]);
      if (r.error) return out(r);
      const o = await env.FILES.get(m[1]);
      if (!o) return json({ error: 'not_found' }, 404);
      return new Response(o.body, { headers: { ...SEC, 'content-type': o.httpMetadata?.contentType ?? 'image/png', 'cache-control': 'private, max-age=86400' } });
    }
    return json({ error: 'not_found' }, 404);
  }
  if (req.method !== 'POST' || !KNOWN_POST.test(path)) return json({ error: 'not_found' }, 404);
  if (!app && req.headers.get('origin') !== url.origin) return json({ error: 'forbidden' }, 403);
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
    if (!c) {   // مفيش حساب: لو فيه طلب تسجيل بنفس الإيميل وكلمة المرور، نقول له حالته
      const p = (await auth('signupCheck', email)).data;
      if (p && same(await pbkdf2(pw, p.salt, p.iter), p.hash)) return json({ error: p.status === 'pending' ? 'pending' : 'signup_rejected' }, 403);
    }
    if (!c || !same(got, c.hash)) { await auth('loginFailed', email, ip); return json({ error: 'bad_login' }, 401); }
    const s = await newSession();
    const ok = await auth('loginOk', email, c.student_id, s.hash);
    if (ok.error) return json({ error: ok.error }, 500);
    return signedIn(s.tok);
  }
  if (path === '/api/signup') {
    if (!okPw(b.password)) return json({ error: 'weak_password' }, 400);
    const salt = randomHex(16);
    const r = await auth('signup', { full_name: b.full_name, phone: b.phone, university: b.university, email: b.email }, { hash: await pbkdf2(b.password, salt), salt, iter: PW_ITER }, ip);
    if (r.error) return json({ error: r.error }, r.error === 'locked' ? 429 : 400);
    return json({ data: { status: 'pending' } });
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
    return signedIn(s.tok);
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
    return signedIn(s.tok);
  }
  let m0: RegExpExecArray | null;
  if (!sessionHash) return json({ error: 'signed_out' }, 401);
  // التطبيق بشاشاته القديمة: /api/app/<اسم الدالة القديمة> والمعاملات في الـ body (للتطبيق بس)
  m0 = /^\/api\/app\/([a-z_]{3,40})$/.exec(path);
  if (m0) {
    if (!app) return json({ error: 'not_found' }, 404);
    const r = await (stub as any).compat(sessionHash, m0[1], b) as { data?: any; error?: string };
    return r.error === 'signed_out' ? json({ error: 'signed_out' }, 401) : r.error ? json({ error: r.error }, r.error === 'not_found' ? 404 : 400) : json({ data: r.data });
  }
  // حذف الحساب من الموقع: نفس طلب التطبيق (قفل فوري + تذكرة للأدمن)
  if (path === '/api/account/delete') {
    const r = await (stub as any).compat(sessionHash, 'delete_my_account', {}) as { data?: any; error?: string };
    return r.error ? json({ error: r.error }, r.error === 'signed_out' ? 401 : 400) : json({ data: true });
  }
  if (path === '/api/support') return out(await portal('ticket_create', { category: b.category, subject: b.subject, body: b.body }));
  let m = /^\/api\/support\/([0-9a-f-]{36})\/reply$/.exec(path);
  if (m) return out(await portal('ticket_reply', m[1], b.body));
  if (path === '/api/self-mark') return out(await portal('self_mark', b.attempt, b.question, b.ok));
  m = /^\/api\/quizzes\/([0-9a-f-]{36})\/submit$/.exec(path);
  if (m) return out(await portal('quiz_submit', m[1], b.answers));
  // الفيديو: YouTube بيرجع الكود والعلامة المائية، وVdoCipher محتاج OTP (لو المفتاح مش موجود = video_unavailable)
  if (path === '/api/video') {
    const r = await portal('video', b.topic, { device_id: b.device_id, app_version: b.app_version, ip });
    if (r.error) return out(r);
    const v = r.data;
    // رفض من فحوص الجهاز والجلسة: 403 بالسبب (device_not_allowed، concurrent_session، view_limit، ...)
    if (!v.allowed) { const { allowed, reason, ...extra } = v; return json({ error: reason, ...extra }, 403); }
    const pb = { log_id: v.log_id, session_code: v.session_code };
    if (v.provider === 'youtube') return json({ data: { provider: 'youtube', youtube_id: v.video_id, watermark: v.watermark, ...pb } });
    if (!env.VDOCIPHER_API_SECRET) { await portal('playback_end', v.log_id); return json({ error: 'video_unavailable' }, 503); }
    const otp = await vdoOtp(env.VDOCIPHER_API_SECRET, v.video_id, v.watermark);
    if (!otp) { await portal('playback_end', v.log_id); return json({ error: 'provider_error' }, 502); }
    return json({ data: { provider: 'vdocipher', otp: otp.otp, playbackInfo: otp.playbackInfo, watermark: v.watermark, ...pb } });
  }
  // الجهاز: التطبيق (أو المتصفح) بيسجّل جهازه بعد الدخول، وبيبلّغ بحالته وبالأحداث
  if (path === '/api/device') {
    const r = await portal('device_bind', { device_id: b.device_id, name: b.name, app_version: b.app_version, os_version: b.os_version });
    if (!r.error && r.data?.status === 'device_limit') return json({ error: 'device_limit', max: r.data.max }, 403);
    return out(r);
  }
  if (path === '/api/device/state') return out(await portal('device_state', { device_id: b.device_id, state: b.state, reason: b.reason }));
  if (path === '/api/events') return out(await portal('log_event', { type: b.type, entity_id: b.entity_id, data: b.data, device_id: b.device_id }));
  if (path === '/api/playback/heartbeat') return out(await portal('playback_heartbeat', b.log_id, b.seconds));
  if (path === '/api/playback/end') return out(await portal('playback_end', b.log_id));
  if (path === '/api/reopen') return out(await portal('reopen_request', b.topic, b.reason));
  return json({ error: 'not_found' }, 404);
}
