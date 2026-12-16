// دخول الطالب وشاشته: الرابط، وكلمة المرور، والقفل بعد المحاولات الغلط، والجلسات، والتقسيم بالمادة
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './nodedb.ts';
import { StudentAuth } from '../src/student.ts';
import { BillingError } from '../src/billing.ts';
import { learn, sha256hex, randomHex } from '../src/learn.ts';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ORIGIN = 'https://learn.test';

function setup() {
  const h = harness();
  let clock = Date.now();   // نفس ساعة rpc (الأدمن) عشان صلاحية الرابط
  const now = () => new Date(clock).toISOString();
  const env: any = {
    BILLING: { idFromName: () => 0, get: () => ({ auth: async (op: string, ...a: unknown[]) => {
      try { return { data: h.db.tx(() => (new StudentAuth(h.db, now) as any)[op](...a)) ?? null }; }
      catch (e) { if (e instanceof BillingError) return { error: e.code }; throw e; }
    } }) },
    ASSETS: { fetch: async (r: Request) => new Response('page ' + new URL(r.url).pathname) },
  };
  let cookie = '';
  const req = async (path: string, body?: unknown, opts: { origin?: string; ip?: string } = {}) => {
    const headers: Record<string, string> = { 'cf-connecting-ip': opts.ip ?? '1.1.1.1' };
    if (cookie) headers.cookie = `madar_s=${cookie}`;
    if (body !== undefined) headers.origin = opts.origin ?? ORIGIN;
    const r = await learn(new Request(ORIGIN + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, new URL(ORIGIN + path), '', true);
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = /madar_s=([0-9a-f]*)/.exec(sc)![1];
    const ct = r.headers.get('content-type') ?? '';
    return { status: r.status, body: ct.includes('json') ? await r.json() as any : await r.text(), headers: r.headers };
  };
  const invite = async (student: string, email: string) => {
    const tok = randomHex(32);
    h.rpc('student_login_invite', { p_student: student, p_email: email, p_setup_hash: await sha256hex(tok) });
    return tok;
  };
  return { ...h, req, invite, tick: (min: number) => { clock += min * 6e4; }, setCookie: (c: string) => { cookie = c; } };
}

test('حساب الطالب: الرابط وكلمة المرور والجلسة', async () => {
  const t = setup();
  t.rpc('student_create', { id: U(1), full_name: 'Sara Ali' });
  t.rpc('student_create', { id: U(2), full_name: 'Omar' });
  assert.equal((t.rpc('student_login_get', { p_student: U(1) }) as any).status, 'none');
  assert.ok(t.fails('student_login_invite', { p_student: U(1), p_email: 'not-an-email', p_setup_hash: 'a'.repeat(64) }, 'bad_email'));
  const tok = await t.invite(U(1), ' Sara@Example.com ');
  assert.equal((t.rpc('student_login_get', { p_student: U(1) }) as any).status, 'invited');
  assert.ok(t.fails('student_login_invite', { p_student: U(2), p_email: 'sara@example.com', p_setup_hash: 'b'.repeat(64) }, 'email_taken'), 'الإيميل لطالب واحد');
  const audit = t.db.all("select data from audit_log where action = 'student_login_invite'");
  assert.ok(audit.length === 1 && !String(audit[0].data).includes('setup_hash'), 'الـ hash مش في السجل');

  // الصفحة والحماية
  assert.equal((await t.req('/')).body, 'page /learn.html');
  assert.equal((await t.req('/billing.html')).status, 404, 'مفيش أي حاجة من الأدمن');
  assert.equal((await t.req('/api/rpc/students_list', {})).status, 404);
  assert.equal((await t.req('/api/me')).status, 401);
  assert.equal((await t.req('/api/login', { email: 'sara@example.com', password: 'x' }, { origin: 'https://evil.test' })).status, 403, 'Origin غلط');

  // تعيين كلمة المرور
  assert.equal((await t.req('/api/setup-info', { token: 'f'.repeat(64) })).status, 400);
  assert.deepEqual((await t.req('/api/setup-info', { token: tok })).body.data, { email: 'sara@example.com', full_name: 'Sara Ali' });
  assert.equal((await t.req('/api/setup', { token: tok, password: 'short' })).body.error, 'weak_password');
  let r = await t.req('/api/setup', { token: tok, password: 'correct horse 1' });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie')!, /HttpOnly; SameSite=Strict; Max-Age=2592000; Secure/);
  assert.equal((await t.req('/api/setup-info', { token: tok })).status, 400, 'الرابط لمرة واحدة');
  assert.equal((await t.req('/api/me')).body.data.student.full_name, 'Sara Ali');
  const row = t.db.all('select * from student_logins')[0];
  assert.ok(row.pw_hash.length === 64 && row.pw_hash !== 'correct horse 1' && row.pw_iter === 100000);
  assert.ok(!t.db.all('select token_hash from student_sessions').some(s => s.token_hash.length !== 64), 'الجلسة hash بس');

  // خروج ودخول
  await t.req('/api/logout', {});
  assert.equal((await t.req('/api/me')).status, 401);
  assert.equal((await t.req('/api/login', { email: 'SARA@example.com', password: 'wrong pass' })).status, 401);
  r = await t.req('/api/login', { email: 'SARA@example.com', password: 'correct horse 1' });
  assert.equal(r.status, 200);
  assert.equal((await t.req('/api/me')).status, 200);

  // تغيير كلمة المرور: القديمة لازم صح، والأجهزة التانية بتخرج
  const other = t.db.all('select count(*) n from student_sessions')[0].n;
  assert.equal(other, 1);
  assert.equal((await t.req('/api/password', { password: 'nope nope', new_password: 'new secret 22' })).status, 401);
  assert.equal((await t.req('/api/password', { password: 'correct horse 1', new_password: 'new secret 22' })).status, 200);
  assert.equal((await t.req('/api/me')).status, 200, 'الجهاز ده لسه داخل');
  t.setCookie('');
  assert.equal((await t.req('/api/login', { email: 'sara@example.com', password: 'correct horse 1' })).status, 401);
  assert.equal((await t.req('/api/login', { email: 'sara@example.com', password: 'new secret 22' })).status, 200);

  // رابط جديد من الأدمن = كلمة المرور القديمة بتقف والجلسات بتتمسح
  await t.invite(U(1), 'sara@example.com');
  assert.equal((await t.req('/api/me')).status, 401);
  assert.equal((await t.req('/api/login', { email: 'sara@example.com', password: 'new secret 22' })).status, 401);

  // الرابط بيخلص بعد 7 أيام
  const tok2 = await t.invite(U(1), 'sara@example.com');
  t.tick(7 * 24 * 60 + 1);
  assert.equal((await t.req('/api/setup', { token: tok2, password: 'whatever 123' })).status, 400);

  // الطالب الموقوف ما يدخلش
  const tok3 = await t.invite(U(1), 'sara@example.com');
  await t.req('/api/setup', { token: tok3, password: 'whatever 123' });
  t.rpc('student_update', { id: U(1), values: { is_active: false } });
  assert.equal((await t.req('/api/me')).status, 401);
  t.setCookie('');
  assert.equal((await t.req('/api/login', { email: 'sara@example.com', password: 'whatever 123' })).status, 401);
  t.rpc('student_update', { id: U(1), values: { is_active: true } });

  // إيقاف الحساب من الأدمن
  t.rpc('student_login_disable', { p_student: U(1) });
  assert.equal((t.rpc('student_login_get', { p_student: U(1) }) as any).status, 'none');
  assert.equal((await t.req('/api/login', { email: 'sara@example.com', password: 'whatever 123' })).status, 401);
});

test('القفل بعد المحاولات الغلط', async () => {
  const t = setup();
  t.rpc('student_create', { id: U(1), full_name: 'Sara' });
  const tok = await t.invite(U(1), 'sara@example.com');
  await t.req('/api/setup', { token: tok, password: 'right password' });
  t.setCookie('');
  for (let i = 0; i < 5; i++) assert.equal((await t.req('/api/login', { email: 'sara@example.com', password: 'bad ' + i })).status, 401);
  assert.equal((await t.req('/api/login', { email: 'sara@example.com', password: 'right password' })).status, 429, 'مقفول حتى بالصح');
  t.tick(16);
  assert.equal((await t.req('/api/login', { email: 'sara@example.com', password: 'right password' })).status, 200, 'بعد 15 دقيقة');
  // نفس الـ IP على إيميلات كتير
  t.setCookie('');
  for (let i = 0; i < 30; i++) await t.req('/api/login', { email: `x${i}@example.com`, password: 'whatever' }, { ip: '9.9.9.9' });
  assert.equal((await t.req('/api/login', { email: 'sara@example.com', password: 'right password' }, { ip: '9.9.9.9' })).status, 429);
  assert.equal((await t.req('/api/login', { email: 'sara@example.com', password: 'right password' }, { ip: '2.2.2.2' })).status, 200);
});

test('شاشة الطالب: كل مادة لوحدها', async () => {
  const t = setup();
  const aech = (t.rpc('course_save', { p_code: 'AECH 2142', p_title: 'Basic Fluid Mechanics' }) as any).id;
  const heat = (t.rpc('course_save', { p_code: 'MECH 3310', p_title: 'Heat Transfer' }) as any).id;
  const q = (id: string, ch: number) => ({ id, chapter_no: ch, type: 'numeric', difficulty: 'easy', points: 2, text: `Q ${id}`, answer: 1 });
  t.rpc('qbank_import', { p_course: aech, p_questions: [q('a-1', 1), q('a-2', 1), q('a-3', 2)] });
  t.rpc('qbank_import', { p_course: heat, p_questions: [q('h-1', 1), q('h-2', 3)] });
  const ga = (t.rpc('group_create', { title: 'Fluid A', default_rate_per_hour: 150 }) as any).id;
  const gh = (t.rpc('group_create', { title: 'Heat B', default_rate_per_hour: 150 }) as any).id;
  t.rpc('group_set_course', { p_group: ga, p_course: aech });
  t.rpc('group_set_course', { p_group: gh, p_course: heat });
  for (const n of [1, 2]) t.rpc('student_create', { id: U(n), full_name: `S${n}` });
  for (const g of [ga, gh]) t.rpc('member_upsert', { group_id: g, student_id: U(1) });
  t.rpc('member_upsert', { group_id: ga, student_id: U(2) });
  const pa = (t.rpc('quiz_save', { p_course: aech, p_group: ga, p_title: 'Fluid quiz 1', p_kind: 'paper', p_questions: ['a-1', 'a-2', 'a-3'] }) as any).id;
  const ph = (t.rpc('quiz_save', { p_course: heat, p_group: gh, p_title: 'Heat quiz 1', p_kind: 'paper', p_questions: ['h-1', 'h-2'] }) as any).id;
  t.rpc('quiz_results_save', { p_quiz: pa, p_rows: [{ student: U(1), points: [2, 0, 1] }, { student: U(2), points: [2, 2, 2] }] });
  t.rpc('quiz_results_save', { p_quiz: ph, p_rows: [{ student: U(1), points: [2, 2] }] });

  const tok = await t.invite(U(1), 's1@example.com');
  await t.req('/api/setup', { token: tok, password: 'password 1' });
  const d = (await t.req('/api/me')).body.data;
  assert.deepEqual(d.courses.map((c: any) => c.code), ['AECH 2142', 'MECH 3310']);
  const [fa, he] = d.courses;
  assert.equal(fa.quizzes.length, 1);
  assert.equal(fa.quizzes[0].title, 'Fluid quiz 1');
  assert.equal(fa.avg_percent, 50);
  assert.deepEqual(fa.chapters, [{ chapter_no: 1, answered: 2, wrong: 1 }, { chapter_no: 2, answered: 1, wrong: 1 }]);
  assert.equal(he.avg_percent, 100);
  assert.deepEqual(he.chapters.map((c: any) => c.wrong), [0, 0]);
  assert.ok(!JSON.stringify(d).match(/rate|price|balance|amount/), 'مفيش فلوس في شاشة الطالب');
  assert.ok(!JSON.stringify(d).includes('S2'), 'بيانات طالب تاني مش ظاهرة');
});
