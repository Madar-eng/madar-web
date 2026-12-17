// Worker الحسابات (المرحلة 1): لوحة الحسابات + /api، كله ورا Cloudflare Access ولإيميل أحمد بس.
// الـ Worker مش بيعتمد على Access لوحده: بيتحقق من توقيع التوكن والـ aud والإيميل في كل طلب.
// البيانات في Durable Object واحد (SQLite): كاتب واحد، وكل نداء transaction كاملة.
import { DurableObject } from 'cloudflare:workers';
import { type TxDb, migrate, call } from './rpc.ts';
import { Billing, BillingError } from './billing.ts';
import { verifyAccess } from './access.ts';
import { StudentAuth } from './student.ts';
import { Portal, publicSettings } from './portal.ts';
import { AppCompat, COMPAT_OPS } from './appcompat.ts';
import { Security } from './security.ts';
import { learn, randomHex, sha256hex } from './learn.ts';

export interface Env {
  BILLING: DurableObjectNamespace<BillingDO>;
  FILES: R2Bucket;               // الإيصالات والنسخ الاحتياطية
  APP_FILES?: R2Bucket;          // staging بس: ملفات التطبيق الحالي (Supabase) للقراية وقت النسخ. الكود ما بيكتبش فيه أبدًا.
  ASSETS: Fetcher;
  ACCESS_TEAM: string;           // مثلًا madar.cloudflareaccess.com
  ACCESS_AUD: string;            // Application Audience (AUD) Tag
  ADMIN_EMAIL: string;
  STAGING: string;
  CAL_HOST?: string;              // عنوان رابط التقويم (من غير Access)
  VDOCIPHER_API_SECRET?: string; // secret بيحطه أحمد (staging الأول). من غيره فيديو VdoCipher = video_unavailable
  LEARN_HOST?: string;            // صفحة الطالب (من غير Access، بدخول الطالب). staging بس لحد دلوقتي
  LOCAL_DEV?: string;            // .dev.vars بس
}

const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

// ------------------------------------------------------------------ الـ Worker
const RECEIPT_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf' };

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    // wrangler dev على الجهاز بس: LOCAL_DEV جاي من .dev.vars (ما بيترفعش)، والعنوان localhost
    const local = env.LOCAL_DEV === '1' && env.STAGING === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    // رابط التقويم: على عنوانه لوحده (من غير Access عشان Google يقدر يقراه)، وبالتوكن السري بس. أي حاجة تانية على العنوان ده = 404.
    const cal = /^\/cal\/([0-9a-f]{64})\.ics$/.exec(url.pathname);
    if ((env.CAL_HOST && url.host === env.CAL_HOST) || (local && cal)) {
      if (!cal || req.method !== 'GET') return new Response('Not found', { status: 404 });
      const ics = await env.BILLING.get(env.BILLING.idFromName('billing')).calendarIcs(cal[1]);
      if (!ics) return new Response('Not found', { status: 404 });
      return new Response(ics, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, max-age=300', 'x-robots-tag': 'noindex' } });
    }
    // صفحة الطالب: على عنوانها لوحده (وعلى الجهاز تحت /learn)، وما بتشوفش أي حاجة من الأدمن
    const learnLocal = local && (url.pathname === '/learn' || url.pathname.startsWith('/learn/'));
    if ((env.LEARN_HOST && url.host === env.LEARN_HOST) || learnLocal) return learn(req, env, url, learnLocal ? '/learn' : '', !local);
    if (url.pathname === '/learn.html' || url.pathname === '/learn.js' || url.pathname === '/learn-more.js') return new Response('Not found', { status: 404 });
    const email = local ? 'local@dev' : await verifyAccess(req, env);
    if (!email) return new Response('غير مسموح', { status: 403 });
    // صفحة إدخال التجربة وأمر المسح على staging بس
    const stagingOnly = /^\/(trial(\.html|\.js)?|scenario-close\.js|seed-demo\.js|api\/staging\/.*)$/.test(url.pathname);
    if (stagingOnly && env.STAGING !== '1') return new Response('Not found', { status: 404 });
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    // طلبات الكتابة من نفس الموقع بس
    if (req.method !== 'GET' && req.headers.get('origin') !== url.origin) return json({ error: 'forbidden' }, 403);

    // حساب دخول الطالب: التوكن بيتعمل هنا، والقاعدة بتاخد الـ SHA-256 بتاعه بس، والرابط بيرجع للأدمن مرة واحدة
    if (url.pathname === '/api/student-login-invite' && req.method === 'POST') {
      const b: any = await req.json().catch(() => ({}));
      if (!local && !env.LEARN_HOST) return json({ error: 'not_found' }, 404);
      const tok = randomHex(32);
      const stub = env.BILLING.get(env.BILLING.idFromName('billing'));
      const out: any = await stub.rpc(email, 'student_login_invite', { p_student: b.student, p_email: b.email, p_setup_hash: await sha256hex(tok) });
      if (out.data) out.data.link = (local ? `http://${url.host}/learn/` : `https://${env.LEARN_HOST}/`) + `#setup=${tok}`;
      return json(out, out.error ? 400 : 200);
    }
    const rpc = /^\/api\/rpc\/([a-z_]+)$/.exec(url.pathname);
    if (rpc && rpc[1] === 'student_login_invite') return json({ error: 'not_found' }, 404);
    if (rpc && req.method === 'POST') {
      const body = await req.text();
      if (body.length > 200_000) return json({ error: 'too_large' }, 413);
      const stub = env.BILLING.get(env.BILLING.idFromName('billing'));
      const out: any = await stub.rpc(email, rpc[1], body ? JSON.parse(body) : {});
      if ((rpc[1] === 'calendar_info' || rpc[1] === 'calendar_reset') && out.data) {
        const host = env.CAL_HOST || (local ? url.host : '');
        out.data.url = out.data.token && host ? `${local ? 'http' : 'https'}://${host}/cal/${out.data.token}.ics` : null;
        delete out.data.token;
      }
      return json(out);
    }
    // staging: مسح كل بيانات الحسابات (عشان نعيد التجربة من الأول). الإيصالات والنسخ في R2 زي ما هي.
    if (url.pathname === '/api/staging/wipe' && req.method === 'POST') {
      const stub = env.BILLING.get(env.BILLING.idFromName('billing'));
      return json(await stub.stagingWipe(email));
    }
    // staging: النسخ الاحتياطية اللي على R2، والرجوع من واحدة منها
    if (url.pathname === '/api/staging/backups' && req.method === 'GET') {
      const list = await env.FILES.list({ prefix: 'backups/billing-' });
      return json({ data: list.objects.map(o => ({ key: o.key, size: o.size, uploaded: o.uploaded })) });
    }
    if (url.pathname === '/api/staging/backup-now' && req.method === 'POST') return json({ data: await backup(env) });
    if (url.pathname === '/api/staging/restore' && req.method === 'POST') {
      const key = String((await req.json().catch(() => ({})) as any).key ?? '');
      if (!/^backups\/billing-\d{4}-\d{2}-\d{2}\.json$/.test(key)) return json({ error: 'bad_backup' }, 400);
      const o = await env.FILES.get(key);
      if (!o) return json({ error: 'not_found' }, 404);
      const stub = env.BILLING.get(env.BILLING.idFromName('billing'));
      return json(await stub.restore(email, await o.text()));
    }
    // الإيصالات: رفع (بيرجّع المسار) وفتح
    if (url.pathname === '/api/receipts' && req.method === 'POST') {
      const type = (req.headers.get('content-type') ?? '').split(';')[0].trim();
      const student = url.searchParams.get('student') ?? '';
      if (!RECEIPT_TYPES[type] || !/^[0-9a-f-]{36}$/.test(student)) return json({ error: 'bad_file' }, 400);
      const len = Number(req.headers.get('content-length') ?? 0);
      if (!len || len > 10 * 1024 * 1024) return json({ error: 'too_large' }, 413);
      const path = `receipts/${student}/${crypto.randomUUID()}.${RECEIPT_TYPES[type]}`;
      await env.FILES.put(path, req.body, { httpMetadata: { contentType: type } });
      return json({ path });
    }
    // ملفات المجموعة: PDF لحد 95 ميجا على R2، وبعدين بيتسجل في القايمة
    if (url.pathname === '/api/group-files' && req.method === 'POST') {
      const group = url.searchParams.get('group') ?? '', title = url.searchParams.get('title') ?? '';
      if ((req.headers.get('content-type') ?? '').split(';')[0].trim() !== 'application/pdf' || !/^[0-9a-f-]{36}$/.test(group)) return json({ error: 'bad_file' }, 400);
      const len = Number(req.headers.get('content-length') ?? 0);
      if (!len || len > 95 * 1024 * 1024) return json({ error: 'too_large' }, 413);
      const stub = env.BILLING.get(env.BILLING.idFromName('billing'));
      const key = `group-files/${group}/${crypto.randomUUID()}.pdf`;
      await env.FILES.put(key, req.body, { httpMetadata: { contentType: 'application/pdf' } });
      const out: any = await stub.rpc(email, 'group_file_add', { p_group: group, p_title: title, p_key: key, p_size: len });
      if (out.error) await env.FILES.delete(key);
      return json(out, out.error ? 400 : 200);
    }
    // ملفات المحتوى: PDF لحد 95 ميجا للمادة أو الفصل أو الموضوع
    if (url.pathname === '/api/content-files' && req.method === 'POST') {
      const q = (k: string) => url.searchParams.get(k) || null, course = q('course') ?? '';
      if ((req.headers.get('content-type') ?? '').split(';')[0].trim() !== 'application/pdf' || !/^[0-9a-f-]{36}$/.test(course)) return json({ error: 'bad_file' }, 400);
      const len = Number(req.headers.get('content-length') ?? 0);
      if (!len || len > 95 * 1024 * 1024) return json({ error: 'too_large' }, 413);
      const stub = env.BILLING.get(env.BILLING.idFromName('billing'));
      const key = `content/${course}/${crypto.randomUUID()}.pdf`;
      await env.FILES.put(key, req.body, { httpMetadata: { contentType: 'application/pdf' } });
      // file=<معرّف ثابت من ملف المحتوى>: بيستبدل الملف القديم في مكانه (نفس المعرّف عند الطالب)، والقديم بيتمسح من R2
      const ext = q('file');
      const out: any = ext
        ? await stub.rpc(email, 'content_file_put', { p_course: course, p_file: ext, p_key: key, p_size: len })
        : await stub.rpc(email, 'content_file_add', { p_course: course, p_chapter: q('chapter'), p_topic: q('topic'), p_title: q('title') ?? '', p_key: key, p_size: len });
      if (out.error) await env.FILES.delete(key);
      else if (out.data?.old_key) await env.FILES.delete(out.data.old_key);
      return json(out, out.error ? 400 : 200);
    }
    // بنك الأسئلة من الماك (qbank.py export): الصور على R2 تحت qbank/<المادة>/<sha256>، وبعدين الأسئلة في القاعدة
    if (url.pathname === '/api/qbank-import' && req.method === 'POST') {
      const len = Number(req.headers.get('content-length') ?? 0);
      if (len > 40 * 1024 * 1024) return json({ error: 'too_large' }, 413);
      let doc: any;
      try { doc = await req.json(); } catch { return json({ error: 'bad_import' }, 400); }
      if (doc?.format !== 'madar-qbank' || !Array.isArray(doc.questions)) return json({ error: 'bad_import' }, 400);
      const stub = env.BILLING.get(env.BILLING.idFromName('billing'));
      const found: any = await stub.rpc(email, 'qbank_course', { p_code: doc.course });
      if (found.error) return json(found, 400);
      const course = found.data.id as string;
      const keys: Record<string, string> = {};
      for (const [name, data] of Object.entries(doc.images ?? {})) {
        const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(data));
        if (!m) return json({ error: 'bad_image' }, 400);
        const bytes = Uint8Array.from(atob(m[2]), ch => ch.charCodeAt(0));
        if (bytes.length > 5 * 1024 * 1024) return json({ error: 'too_large' }, 413);
        const key = `qbank/${course}/${await sha256(bytes)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
        if (!(await env.FILES.head(key))) await env.FILES.put(key, bytes, { httpMetadata: { contentType: `image/${m[1]}` } });
        keys[name] = key;
      }
      // الاختيار ممكن يبقى نص أو {text, image}، والشرح ممكن يبقى له صورة (explain_image)
      const k = (name: unknown) => name ? keys[String(name)] ?? null : null;
      const qs = doc.questions.map((q: any) => {
        const opts = Array.isArray(q.options) ? q.options : null;
        return { ...q, image_key: k(q.image), explain_image_key: k(q.explain_image),
          options: opts ? opts.map((o: any) => o && typeof o === 'object' ? String(o.text ?? '') : o) : q.options,
          option_image_keys: opts && opts.some((o: any) => o && typeof o === 'object' && o.image) ? opts.map((o: any) => o && typeof o === 'object' ? k(o.image) : null) : null };
      });
      return json(await stub.rpc(email, 'qbank_import', { p_course: course, p_questions: qs }));
    }
    // نسخ محتوى التطبيق الحالي (staging بس): ملف أو صورة من R2 بتاع التطبيق لـ R2 هنا، واحد في كل طلب
    if (url.pathname === '/api/app-import-file' && req.method === 'POST') {
      if (env.STAGING !== '1' || !env.APP_FILES) return json({ error: 'not_found' }, 404);
      const job = ((await req.json().catch(() => ({}))) as any).job ?? {};
      const src = String(job.src_key ?? ''), course = String(job.course ?? '');
      if (!/^[0-9a-f-]{36}$/.test(course) || !/^files\/[0-9a-f]{64}\.(pdf|png|jpe?g|webp)$/.test(src)) return json({ error: 'bad_import' }, 400);
      const o = await env.APP_FILES.get(src);
      if (!o) return json({ error: 'missing_file' }, 404);
      const bytes = new Uint8Array(await o.arrayBuffer());
      const ext = src.split('.').pop()!;
      const pdf = job.kind === 'file';
      if (pdf !== (ext === 'pdf')) return json({ error: 'bad_import' }, 400);
      const key = pdf ? `content/${course}/${crypto.randomUUID()}.pdf` : `qbank/${course}/${await sha256(bytes)}.${ext}`;
      const type = pdf ? 'application/pdf' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
      await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
      const stub = env.BILLING.get(env.BILLING.idFromName('billing'));
      const out: any = await stub.rpc(email, 'app_import_file', { p_job: job, p_key: key, p_size: bytes.length });
      if (out.error && pdf) await env.FILES.delete(key);
      return json(out, out.error ? 400 : 200);
    }
    const qi = /^\/api\/(qbank\/[0-9a-f-]{36}\/[0-9a-f]{64}\.(png|jpg|jpeg|webp))$/.exec(url.pathname);
    if (qi && req.method === 'GET') {
      const o = await env.FILES.get(qi[1]);
      if (!o) return new Response('غير موجود', { status: 404 });
      return new Response(o.body, { headers: { 'content-type': o.httpMetadata?.contentType ?? 'image/png', 'cache-control': 'private, max-age=86400' } });
    }
    const cf = /^\/api\/(content\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf)$/.exec(url.pathname);
    if (cf && req.method === 'GET') {
      const o = await env.FILES.get(cf[1]);
      if (!o) return new Response('غير موجود', { status: 404 });
      return new Response(o.body, { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline', 'cache-control': 'private, no-store' } });
    }
    const gf = /^\/api\/(group-files\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf)$/.exec(url.pathname);
    if (gf && req.method === 'GET') {
      const o = await env.FILES.get(gf[1]);
      if (!o) return new Response('غير موجود', { status: 404 });
      return new Response(o.body, { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline', 'cache-control': 'private, no-store' } });
    }
    const rec = /^\/api\/(receipts\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp|heic|pdf))$/.exec(url.pathname);
    if (rec && req.method === 'GET') {
      const o = await env.FILES.get(rec[1]);
      if (!o) return new Response('غير موجود', { status: 404 });
      return new Response(o.body, { headers: { 'content-type': o.httpMetadata?.contentType ?? 'application/octet-stream', 'cache-control': 'private, no-store' } });
    }
    return json({ error: 'not_found' }, 404);
  },

  // نسخة كل ليلة على R2 (3 الصبح بتوقيت قطر)، ونحتفظ بآخر 90 يوم
  async scheduled(_c: ScheduledController, env: Env): Promise<void> {
    await backup(env);
    await (env.BILLING.get(env.BILLING.idFromName('billing')) as any).purgeSecurity();
  },
};

async function sha256(b: Uint8Array) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
}

async function backup(env: Env) {
  const stub = env.BILLING.get(env.BILLING.idFromName('billing'));
  const dump = await stub.dump();
  const day = new Date().toISOString().slice(0, 10);
  await env.FILES.put(`backups/billing-${day}.json`, dump, { httpMetadata: { contentType: 'application/json' } });
  const old = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const pre = 'backups/billing-';
  const list = await env.FILES.list({ prefix: pre });
  const del = list.objects.map(o => o.key).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k.slice(pre.length, pre.length + 10)) && k.slice(pre.length, pre.length + 10) < old);
  if (del.length) await env.FILES.delete(del);
  console.log('backup', day, dump.length, 'deleted', del.length);
  return { key: `backups/billing-${day}.json`, size: dump.length, deleted: del.length };
}

// ------------------------------------------------------------------ قاعدة البيانات
export class BillingDO extends DurableObject<Env> {
  private db: TxDb;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.db = {
      all: (q, ...a) => sql.exec(q, ...a).toArray(),
      run: (q, ...a) => { sql.exec(q, ...a); },
      tx: fn => ctx.storage.transactionSync(fn),
    };
    ctx.blockConcurrencyWhile(async () => migrate(this.db));
  }
  async rpc(actor: string, name: string, args: unknown) {
    try { return { data: call(this.db, actor, name, args, { staging: this.env.STAGING === '1' }) }; }
    catch (e) {
      if (e instanceof BillingError) return { error: e.code };
      const m = e instanceof Error ? e.message : String(e);
      // قيود SQLite (check / unique / immutable) = خطأ معروف، وأي حاجة تانية = internal
      const k = /ledger_immutable|audit_immutable/.exec(m)?.[0] ?? (/constraint/i.test(m) ? 'constraint' : 'internal');
      console.error('rpc', name, m);
      return { error: k };
    }
  }
  async stagingWipe(actor: string) {
    if (this.env.STAGING !== '1') return { error: 'not_found' };
    await this.ctx.storage.deleteAll();
    migrate(this.db);
    console.log('staging wipe by', actor);
    return { data: null };
  }
  // الرجوع من نسخة (JSON بتاع dump): بيمسح كل حاجة ويرجّع الجداول بترتيب إنشائها. على staging بس لحد دلوقتي.
  async restore(actor: string, text: string) {
    if (this.env.STAGING !== '1') return { error: 'not_found' };
    let tables: Record<string, any[]>;
    try { tables = JSON.parse(text).tables; if (!tables || !Array.isArray(tables.students)) throw 0; } catch { return { error: 'bad_backup' }; }
    await this.ctx.storage.deleteAll();
    migrate(this.db);
    const counts: Record<string, number> = {};
    this.db.tx(() => {
      const order = this.db.all("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '_cf_%' order by rowid").map(r => r.name as string);
      for (const t of order) {
        const rows = tables[t] ?? [];
        if (t === 'meta' || t === 'config') this.db.run(`delete from "${t}"`);
        if (t === 'ledger_entries') rows.sort((x, y) => x.seq - y.seq);
        const cols = new Set(this.db.all(`select name from pragma_table_info('${t}')`).map(r => r.name as string));
        for (const r of rows) {
          const k = Object.keys(r).filter(c => cols.has(c));
          this.db.run(`insert into "${t}" (${k.map(c => `"${c}"`).join(', ')}) values (${k.map(() => '?').join(', ')})`, ...k.map(c => r[c]));
        }
        counts[t] = rows.length;
      }
    });
    console.log('restore by', actor, JSON.stringify(counts));
    return { data: counts };
  }
  // صفحة الطالب: نداءات StudentAuth المسموحة بس، كل واحد transaction
  async auth(op: string, ...args: unknown[]) {
    const OPS = ['lookup', 'loginFailed', 'loginOk', 'setupInfo', 'setupFinish', 'creds', 'changePassword', 'session', 'me', 'logout'];
    if (!OPS.includes(op)) return { error: 'not_found' };
    try { return { data: this.db.tx(() => (new StudentAuth(this.db, () => new Date().toISOString()) as any)[op](...args)) ?? null }; }
    catch (e) {
      if (e instanceof BillingError) return { error: e.code };
      console.error('auth', op, e instanceof Error ? e.message : String(e));
      return { error: 'internal' };
    }
  }
  // صفحة الطالب بعد الدخول: الجلسة بتحدد الطالب، والعملية من القايمة دي بس
  async portal(sessionHash: string, op: string, ...args: unknown[]) {
    const OPS = ['courses', 'course_get', 'course_ok', 'file_key', 'video', 'quiz_get', 'quiz_submit', 'self_mark', 'tickets', 'ticket_get', 'ticket_create', 'ticket_reply',
      'device_bind', 'device_state', 'log_event', 'playback_heartbeat', 'playback_end', 'reopen_request'];
    if (!OPS.includes(op)) return { error: 'not_found' };
    const now = () => new Date().toISOString();
    try {
      return this.db.tx(() => {
        const me = new StudentAuth(this.db, now).session(sessionHash);
        if (!me) return { error: 'signed_out' };
        return { data: (new Portal(this.db, now, me) as any)[op](...args) ?? null };
      });
    } catch (e) {
      if (e instanceof BillingError) return { error: e.code };
      console.error('portal', op, e instanceof Error ? e.message : String(e));
      return { error: 'internal' };
    }
  }
  // التطبيق الحالي بشاشاته القديمة: نفس دوال Supabase (appcompat.ts)
  async compat(sessionHash: string, op: string, params: unknown) {
    if (!COMPAT_OPS.includes(op)) return { error: 'not_found' };
    const now = () => new Date().toISOString();
    try {
      return this.db.tx(() => {
        const me = new StudentAuth(this.db, now).session(sessionHash);
        if (!me) return { error: 'signed_out' };
        return { data: (new AppCompat(this.db, now, me) as any)[op](params ?? {}) ?? null };
      });
    } catch (e) {
      if (e instanceof BillingError) return { error: e.code };
      console.error('compat', op, e instanceof Error ? e.message : String(e));
      return { error: 'internal' };
    }
  }
  async publicSettings() { return publicSettings(this.db); }
  // تنضيف يومي بعد النسخة: أحداث الطلبة أقدم من 180 يوم، وجلسات التشغيل المنتهية أقدم من سنة
  async purgeSecurity() { this.db.tx(() => new Security(this.db, () => new Date().toISOString()).purge()); }
  async calendarIcs(token: string) { return new Billing(this.db, 'calendar').calendarIcs(token); }
  async dump(): Promise<string> {
    const out: Record<string, unknown[]> = {};
    for (const { name } of this.db.all("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '_cf_%' and name not in ('student_sessions', 'auth_throttle')")) {
      out[name] = this.db.all(`select * from "${name}"`);
    }
    return JSON.stringify({ at: new Date().toISOString(), tables: out });
  }
}
