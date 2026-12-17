// صفحة الطالب بعد الدخول: الدعم (رد الأدمن بيوصل)، والمحتوى والملفات بالصلاحيات، وكويزات التطبيق، وإعدادات التطبيق، وتوكن التطبيق
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './nodedb.ts';

import { StudentAuth } from '../src/student.ts';
import { publicSettings, runPortal } from '../src/portal.ts';
import { runCompat } from '../src/appcompat.ts';
import { BillingError } from '../src/billing.ts';
import { learn, sha256hex, randomHex } from '../src/learn.ts';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ORIGIN = 'https://learn.test';

function setup() {
  const h = harness();
  const now = () => new Date().toISOString();
  const wrap = (fn: () => unknown) => { try { return { data: h.db.tx(fn) ?? null }; } catch (e) { if (e instanceof BillingError) return { error: e.code }; throw e; } };
  const r2 = new Map<string, string>();
  const env: any = {
    BILLING: { idFromName: () => 0, get: () => ({
      auth: async (op: string, ...a: unknown[]) => wrap(() => (new StudentAuth(h.db, now) as any)[op](...a)),
      portal: async (sh: string, op: string, ...a: unknown[]) => {
        try { return h.db.tx(() => runPortal(h.db, now, sh, op, a)); }
        catch (e) { if (e instanceof BillingError) return { error: e.code }; throw e; }
      },
      compat: async (sh: string, op: string, p: unknown) => {
        try { return h.db.tx(() => runCompat(h.db, now, sh, op, p)); }
        catch (e) { if (e instanceof BillingError) return { error: e.code }; throw e; }
      },
      publicSettings: async () => publicSettings(h.db),
    }) },
    ASSETS: { fetch: async () => new Response('page') },
    FILES: { get: async (k: string) => r2.has(k) ? { body: r2.get(k), httpMetadata: { contentType: 'image/png' } } : null },
  };
  const jar: Record<string, string> = {};
  const req = async (who: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const hd: Record<string, string> = { ...headers };
    if (jar[who] && !hd.authorization) hd.cookie = `madar_s=${jar[who]}`;
    if (body !== undefined && !hd['x-madar-client'] && !hd.origin) hd.origin = ORIGIN;
    const r = await learn(new Request(ORIGIN + path, { method: body === undefined ? 'GET' : 'POST', headers: hd, body: body === undefined ? undefined : JSON.stringify(body) }), env, new URL(ORIGIN + path), '', true);
    const sc = r.headers.get('set-cookie');
    if (sc) jar[who] = /madar_s=([0-9a-f]*)/.exec(sc)![1];
    const ct = r.headers.get('content-type') ?? '';
    return { status: r.status, body: ct.includes('json') ? await r.json() as any : await r.text(), headers: r.headers };
  };
  // dev: الجهاز اللي الجلسة بتتسجّل منه (المحتوى ما بيفتحش من غيره). null = من غير جهاز.
  const signIn = async (who: string, student: string, email: string, dev: string | null = `dev-${who}-0001`) => {
    const tok = randomHex(32);
    h.rpc('student_login_invite', { p_student: student, p_email: email, p_setup_hash: await sha256hex(tok) });
    assert.equal((await req(who, '/api/setup', { token: tok, password: 'password 123' })).status, 200);
    if (dev) assert.equal((await req(who, '/api/device', { device_id: dev, name: dev })).status, 200);
  };
  return { ...h, r2, req, signIn };
}

function world(t: ReturnType<typeof setup>) {
  const aech = (t.rpc('course_save', { p_code: 'AECH 2142', p_title: 'Fluids' }) as any).id;
  const heat = (t.rpc('course_save', { p_code: 'MECH 3310', p_title: 'Heat' }) as any).id;
  const ch1 = (t.rpc('chapter_save', { p_course: aech, p_title: 'Ch1' }) as any).id;
  const ga = (t.rpc('group_create', { title: 'Fluid A', default_rate_per_hour: 150 }) as any).id;
  const gb = (t.rpc('group_create', { title: 'Fluid B', default_rate_per_hour: 150 }) as any).id;
  const gh = (t.rpc('group_create', { title: 'Heat', default_rate_per_hour: 150 }) as any).id;
  t.rpc('group_set_course', { p_group: ga, p_course: aech });
  t.rpc('group_set_course', { p_group: gb, p_course: aech });
  t.rpc('group_set_course', { p_group: gh, p_course: heat });
  for (const n of [1, 2]) t.rpc('student_create', { id: U(n), full_name: `S${n}`, phone: '+97455551234' });
  t.rpc('member_upsert', { group_id: ga, student_id: U(1) });
  t.rpc('member_upsert', { group_id: gb, student_id: U(2) });
  t.rpc('member_upsert', { group_id: gh, student_id: U(2) });
  const topic = (extra: any) => (t.rpc('topic_save', { p_course: aech, p_chapter: ch1, p_title: 'T', ...extra }) as any).id;
  const pub = topic({ p_title: 'Published', p_video: 'dQw4w9WgXcQ' });
  const draft = topic({ p_title: 'Draft' });
  const recA = (t.rpc('topic_save', { p_course: aech, p_group: ga, p_title: 'Rec A' }) as any).id;
  const recB = (t.rpc('topic_save', { p_course: aech, p_group: gb, p_title: 'Rec B' }) as any).id;
  for (const id of [pub, recA, recB]) t.rpc('topic_publish', { p_id: id, p_published: true });
  const file = (extra: any) => (t.rpc('content_file_add', { p_course: aech, p_title: 'F', p_key: `content/${aech}/${crypto.randomUUID()}.pdf`, p_size: 10, ...extra }) as any).id;
  const files = { course: file({ p_title: 'Syllabus' }), pub: file({ p_topic: pub, p_title: 'Pub notes' }), draft: file({ p_topic: draft, p_title: 'Draft notes' }), recB: file({ p_topic: recB, p_title: 'B notes' }) };
  return { aech, heat, ch1, ga, gb, gh, pub, draft, recA, recB, files };
}

test('المحتوى والملفات والفيديو بالصلاحيات', async () => {
  const t = setup(), w = world(t);
  await t.signIn('s1', U(1), 's1@example.com', 'web-aaaaaaaa1111');
  let r = await t.req('s1', '/api/courses');
  assert.deepEqual(r.body.data.map((c: any) => c.code), ['AECH 2142'], 'مواد مجموعاته بس');
  assert.equal(r.body.data[0].topics, 1);
  assert.equal(r.body.data[0].recordings, 1);
  assert.equal((await t.req('s1', `/api/courses/${w.heat}`)).status, 404, 'مادة مش بتاعته');
  const c = (await t.req('s1', `/api/courses/${w.aech}`)).body.data;
  assert.deepEqual(c.chapters[0].topics.map((x: any) => x.title), ['Published'], 'المنشور بس');
  assert.deepEqual(c.recordings.map((x: any) => x.title), ['Rec A'], 'تسجيل مجموعته بس');
  assert.deepEqual(c.course_files.map((x: any) => x.title), ['Syllabus']);
  assert.equal(c.chapters[0].topics[0].video.provider, 'youtube');
  assert.ok(!JSON.stringify(c).includes('dQw4w9WgXcQ'), 'كود الفيديو مش في القايمة');
  assert.ok(!JSON.stringify(c).includes('content/'), 'مفتاح R2 مش ظاهر');
  // الملفات
  const key = (id: string) => t.db.all('select r2_key from content_files where id = ?', id)[0].r2_key;
  for (const f of Object.values(w.files)) t.r2.set(key(f), 'pdf');
  assert.equal((await t.req('s1', `/api/files/${w.files.course}`)).status, 200);
  assert.equal((await t.req('s1', `/api/files/${w.files.pub}`)).headers.get('content-type'), 'application/pdf');
  assert.equal((await t.req('s1', `/api/files/${w.files.draft}`)).status, 404, 'ملف موضوع مش منشور');
  assert.equal((await t.req('s1', `/api/files/${w.files.recB}`)).status, 404, 'ملف تسجيل مجموعة تانية');
  // الفيديو
  assert.equal((await t.req('s1', '/api/video', { topic: w.pub })).body.error, 'device_not_allowed', 'لازم جهاز متسجّل');
  assert.equal((await t.req('s1', '/api/device', { device_id: 'web-aaaaaaaa1111', name: 'Browser' })).status, 200);
  r = await t.req('s1', '/api/video', { topic: w.pub, device_id: 'web-aaaaaaaa1111' });
  assert.equal(r.body.data.youtube_id, 'dQw4w9WgXcQ');
  assert.equal(r.body.data.watermark.text, 'S1 • +97455551234');
  assert.equal((await t.req('s1', '/api/video', { topic: w.recB, device_id: 'web-aaaaaaaa1111' })).status, 404);
  // لو ساب المجموعة: كله بيقفل
  t.rpc('member_update', { group_id: w.ga, student_id: U(1), values: { left_on: '2020-01-01' } });
  assert.deepEqual((await t.req('s1', '/api/courses')).body.data, []);
  assert.equal((await t.req('s1', `/api/files/${w.files.course}`)).status, 404);
  // من غير دخول
  assert.equal((await t.req('nobody', '/api/courses')).status, 401);
  assert.equal((await t.req('nobody', `/api/files/${w.files.course}`)).status, 401);
});

test('كويزات التطبيق: من غير إجابات، والتصحيح هنا، وبتظهر في الشاشة', async () => {
  const t = setup(), w = world(t);
  const q = (id: string, type: string, extra: any) => ({ id, chapter_no: 1, type, difficulty: 'easy', points: 1, text: id, explain: 'because', ...extra });
  t.rpc('qbank_import', { p_course: w.aech, p_questions: [q('m1', 'mcq', { options: ['a', 'b', 'c'], answer: 2 }), q('t1', 'tf', { answer: false }), q('m2', 'mcq', { options: ['x', 'y'], answer: 0 })] });
  const z = (t.rpc('quiz_save', { p_course: w.aech, p_title: 'App quiz', p_kind: 'app', p_questions: ['m1', 't1', 'm2'], p_published: true }) as any).id;
  const zb = (t.rpc('quiz_save', { p_course: w.aech, p_group: w.gb, p_title: 'Only B', p_kind: 'app', p_questions: ['m1'], p_published: true }) as any).id;
  const draft = (t.rpc('quiz_save', { p_course: w.aech, p_title: 'Draft', p_kind: 'app', p_questions: ['m2'] }) as any).id;
  await t.signIn('s1', U(1), 's1@example.com');
  const c = (await t.req('s1', `/api/courses/${w.aech}`)).body.data;
  assert.deepEqual(c.quizzes.map((x: any) => x.title), ['App quiz'], 'المنشور ولمجموعته بس');
  assert.equal((await t.req('s1', `/api/quizzes/${zb}`)).status, 404);
  assert.equal((await t.req('s1', `/api/quizzes/${draft}`)).status, 404);
  const g = (await t.req('s1', `/api/quizzes/${z}`)).body.data;
  assert.equal(g.questions.length, 3);
  assert.ok(g.questions.every((x: any) => !('answer' in x) && !('explain' in x)), 'الإجابة مش في الأسئلة');
  const ids = g.questions.map((x: any) => x.id);
  const r = (await t.req('s1', `/api/quizzes/${z}/submit`, { answers: { [ids[0]]: 2, [ids[1]]: true } })).body.data;
  assert.equal(r.score, 1); assert.equal(r.total, 3); assert.equal(r.percent, 33.3); assert.equal(r.passed, false);
  assert.deepEqual(r.review.map((x: any) => x.ok), [true, false, false]);
  assert.equal(r.review[1].correct, false);
  const me = (await t.req('s1', '/api/me')).body.data;
  assert.equal(me.courses[0].quizzes[0].kind, 'app');
  assert.deepEqual(me.courses[0].chapters, [{ chapter_no: 1, answered: 2, wrong: 1 }], 'اللي ما اتجاوبش مش محسوب غلط في الفصل');
  assert.equal((t.rpc('quiz_list', { p_course: w.aech }) as any).find((x: any) => x.id === z).attempts, 1, 'بتظهر في اللوحة');
});

test('الدعم: الطالب بيفتح تذكرة، والأدمن بيرد، والرد بيوصله', async () => {
  const t = setup(); world(t);
  await t.signIn('s1', U(1), 's1@example.com');
  await t.signIn('s2', U(2), 's2@example.com');
  assert.equal((await t.req('s1', '/api/support', { category: 'payment', subject: 'Hi', body: 'x' })).body.error, 'bad_category');
  let r = await t.req('s1', '/api/support', { category: 'video', subject: 'Video does not play', body: 'Chapter 2 video is black.' });
  assert.equal(r.status, 200);
  const id = r.body.data.ticket.id;
  const adm: any = t.rpc('support_list', {});
  assert.equal(adm[0].name, 'S1'); assert.equal(adm[0].student_id, U(1));
  t.rpc('support_reply', { p_ticket: id, p_body: 'Try again now please.' });
  r = await t.req('s1', '/api/support');
  assert.equal(r.body.data[0].unread, 1);
  assert.equal(r.body.data[0].status, 'in_progress');
  r = await t.req('s1', `/api/support/${id}`);
  assert.deepEqual(r.body.data.messages.map((m: any) => m.from_staff), [false, true]);
  assert.ok(!JSON.stringify(r.body.data).includes('admin@test'), 'إيميل الأدمن مش ظاهر');
  assert.equal((await t.req('s1', '/api/support')).body.data[0].unread, 0, 'اتقرت');
  assert.equal((await t.req('s2', `/api/support/${id}`)).status, 404, 'طالب تاني');
  assert.equal((await t.req('s2', `/api/support/${id}/reply`, { body: 'hack' })).status, 404);
  t.rpc('support_status', { p_ticket: id, p_status: 'resolved' });
  await t.req('s1', `/api/support/${id}/reply`, { body: 'Still black.' });
  assert.equal((t.rpc('support_ticket', { p_id: id }) as any).ticket.status, 'open', 'رد الطالب بيفتحها تاني');
  for (let i = 0; i < 2; i++) await t.req('s1', '/api/support', { category: 'other', subject: `Q ${i}`, body: 'q' });
  assert.equal((await t.req('s1', '/api/support', { category: 'other', subject: 'Q 3', body: 'q' })).body.error, 'too_many_open');
});

test('إعدادات التطبيق وتوكن التطبيق', async () => {
  const t = setup(); world(t);
  t.rpc('settings_save', { p_values: { whatsapp_number: '+97455550000', wm_alpha: '0.5', price_monthly: '400' } });
  const s = (await t.req('x', '/api/app-settings')).body.data;
  assert.equal(s.whatsapp_number, '+97455550000'); assert.equal(s.wm_alpha, '0.5'); assert.equal(s.wm_color, '#FF0000');
  assert.ok(!('price_monthly' in s) && !('fawran_alias' in s), 'من غير أسعار ولا دفع');
  // التطبيق: من غير Origin ومن غير كوكي، والتوكن في الرد
  const tok = randomHex(32);
  t.rpc('student_login_invite', { p_student: U(1), p_email: 's1@example.com', p_setup_hash: await sha256hex(tok) });
  const APP = { 'x-madar-client': 'app' };
  let r = await t.req('app', '/api/setup', { token: tok, password: 'password 123' }, APP);
  assert.equal(r.headers.get('set-cookie'), null);
  r = await t.req('app', '/api/login', { email: 's1@example.com', password: 'password 123' }, APP);
  const bearer = r.body.data.token;
  assert.match(bearer, /^[0-9a-f]{64}$/);
  assert.equal((await t.req('app', '/api/courses', undefined, { ...APP, authorization: `Bearer ${bearer}` })).status, 200);
  assert.equal((await t.req('app', '/api/courses', undefined, { authorization: `Bearer ${bearer}` })).status, 401, 'Bearer للتطبيق بس');
  assert.equal((await t.req('web', '/api/login', { email: 's1@example.com', password: 'password 123' }, { origin: 'https://evil.test' })).status, 403);
  await t.req('app', '/api/logout', {}, { ...APP, authorization: `Bearer ${bearer}` });
  assert.equal((await t.req('app', '/api/courses', undefined, { ...APP, authorization: `Bearer ${bearer}` })).status, 401);
});

test('الأجهزة: جهازين بس، وإيقاف جهاز من اللوحة، ونقاط الخطورة', async () => {
  const t = setup(); world(t);
  await t.signIn('s1', U(1), 's1@example.com', null);
  const dev = (id: string, extra: any = {}) => t.req('s1', '/api/device', { device_id: id, name: id, app_version: '1.0.0', ...extra });
  // من غير جهاز: الدعم شغال، والمحتوى لأ
  assert.equal((await t.req('s1', '/api/support')).status, 200);
  assert.equal((await t.req('s1', '/api/courses/' + U(9))).body.error, 'device_not_allowed');
  assert.equal((await dev('phone-11111111')).body.data.role, 'primary');
  assert.equal((await dev('phone-11111111')).status, 200, 'نفس الجهاز تاني = عادي');
  // الافتراضي جهاز واحد
  let r0 = await dev('ipad-22222222');
  assert.equal(r0.status, 403); assert.equal(r0.body.error, 'device_limit'); assert.equal(r0.body.max, 1);
  t.rpc('security_policies_save', { p_values: { max_devices: '2' } });
  assert.equal((await dev('ipad-22222222')).body.data.role, 'backup');
  let r = await dev('other-33333333');
  assert.equal(r.status, 403); assert.equal(r.body.error, 'device_limit');
  assert.equal((await dev('bad id')).body.error, 'bad_device');
  let v = t.rpc('security_student', { p_student: U(1) }) as any;
  assert.equal(v.devices.length, 2);
  assert.equal(v.risk.score, 25, 'device_change 10 + device_limit_hit 15 (مرة لكل نوع)');
  assert.equal(v.risk.level, 'normal');
  // الأدمن يوقف جهاز = مكان فاضي
  t.rpc('device_revoke', { p_device: v.devices[1].id });
  assert.equal((await dev('other-33333333')).status, 200);
  // حد خاص بالطالب
  t.rpc('student_max_devices', { p_student: U(1), p_max: 3 });
  assert.equal((await dev('fourth-44444444')).status, 200);
  assert.throws(() => t.rpc('student_max_devices', { p_student: U(1), p_max: 9 }), /bad_policy/);
  // إعادة ضبط كل الأجهزة: المحتوى يقف، وأول جهاز بعدها يتسجّل
  assert.equal((t.rpc('devices_reset', { p_student: U(1) }) as any).revoked, 3);
  assert.equal((await t.req('s1', '/api/courses/' + U(9))).body.error, 'device_not_allowed');
  assert.equal((await dev('new-55555555')).body.data.role, 'primary');
  assert.equal((t.rpc('devices_reset', { p_student: U(1) }) as any).revoked, 1);
  assert.throws(() => t.rpc('devices_reset', { p_student: U(99) }), /not_found/);
  t.rpc('risk_dismiss', { p_student: U(1) });
  assert.equal((t.rpc('security_student', { p_student: U(1) }) as any).risk.score, 0);
});

test('التشغيل: جلسة واحدة في نفس الوقت، والنبض، والجهاز المقيّد، والتحديث الإجباري', async () => {
  const t = setup(), w = world(t);
  t.rpc('security_policies_save', { p_values: { max_devices: '2' } });
  await t.signIn('s1', U(1), 's1@example.com', 'phone-11111111');
  // جلسة تانية لنفس الطالب من الآيباد
  assert.equal((await t.req('s1i', '/api/login', { email: 's1@example.com', password: 'password 123' })).status, 200);
  await t.req('s1i', '/api/device', { device_id: 'ipad-22222222', app_version: '1.0.0' });
  const play = (d: string, extra: any = {}) => t.req(d.startsWith('ipad') ? 's1i' : 's1', '/api/video', { topic: w.pub, device_id: d, ...extra });
  assert.equal((await t.req('s1', '/api/video', { topic: w.pub, device_id: 'ipad-22222222' })).body.error, 'device_not_allowed', 'جهاز غير جهاز الجلسة');
  const a = (await play('phone-11111111')).body.data;
  assert.ok(a.log_id);
  let r = await play('ipad-22222222');
  assert.equal(r.status, 403); assert.equal(r.body.error, 'concurrent_session', 'جهاز تاني وقت التشغيل');
  assert.equal((await t.req('s1', '/api/playback/heartbeat', { log_id: a.log_id, seconds: 30 })).body.data.active, true);
  await t.req('s1', '/api/playback/end', { log_id: a.log_id });
  assert.equal((await t.req('s1', '/api/playback/heartbeat', { log_id: a.log_id, seconds: 30 })).body.data.active, false);
  const b = (await play('ipad-22222222')).body.data;
  assert.ok(b.log_id, 'بعد ما الأولى خلصت');
  // الأدمن يوقف الجهاز أثناء التشغيل = النبض الجاي يقفل
  const devs = (t.rpc('security_student', { p_student: U(1) }) as any).devices;
  t.rpc('device_revoke', { p_device: devs.find((d: any) => d.name === null && d.role === 'backup').id });
  assert.deepEqual((await t.req('s1', '/api/playback/heartbeat', { log_id: b.log_id, seconds: 30 })).body.data, { active: false, reason: 'device_revoked' });
  // جهاز مقيّد (جيلبريك) = ممنوع، وإعادة الضبط من اللوحة ترجّعه
  await t.req('s1', '/api/device/state', { device_id: 'phone-11111111', state: 'restricted', reason: 'jailbreak' });
  assert.equal((await play('phone-11111111')).body.error, 'device_restricted');
  let ov = t.rpc('security_overview', {}) as any;
  assert.equal(ov.restricted.length, 1);
  t.rpc('device_reset_state', { p_device: ov.restricted[0].id, p_reason: 'checked' });
  assert.equal((await play('phone-11111111')).status, 200);
  // تسجيل الشاشة بيقفل الجلسة
  const c = (await play('phone-11111111')).body.data;
  await t.req('s1', '/api/events', { type: 'screen_capture_started', device_id: 'phone-11111111' });
  assert.equal((await t.req('s1', '/api/playback/heartbeat', { log_id: c.log_id, seconds: 10 })).body.data.active, false);
  assert.equal((await t.req('s1', '/api/events', { type: 'hack' })).body.error, 'event_not_allowed');
  // أقل نسخة
  t.rpc('security_policies_save', { p_values: { critical_app_version: '1.2.0' } });
  assert.equal((await play('phone-11111111')).body.error, 'update_required');
  assert.equal((await play('phone-11111111', { app_version: '1.2.1' })).status, 200);
  assert.throws(() => t.rpc('security_policies_save', { p_values: { critical_app_version: 'x' } }), /bad_policy/);
  assert.throws(() => t.rpc('security_policies_save', { p_values: { nope: '1' } }), /bad_policy/);
});

test('التجميد وحد المشاهدات وطلب إعادة الفتح', async () => {
  const t = setup(), w = world(t);
  await t.signIn('s1', U(1), 's1@example.com', 'phone-11111111');
  await t.req('s1', '/api/device', { device_id: 'phone-11111111' });
  const play = () => t.req('s1', '/api/video', { topic: w.pub, device_id: 'phone-11111111' });
  const x = (await play()).body.data;
  // تجميد المادة: بتختفي، والتشغيل الشغال بيقف
  const now = Date.now(), iso = (ms: number) => new Date(now + ms).toISOString();
  const f = t.rpc('freeze_add', { p_student: U(1), p_course: w.aech, p_start: iso(-1000), p_end: iso(864e5), p_reason: 'exams' }) as any;
  assert.deepEqual((await t.req('s1', '/api/courses')).body.data, []);
  assert.equal((await t.req('s1', `/api/courses/${w.aech}`)).body.error, 'account_frozen');
  assert.deepEqual((await t.req('s1', '/api/playback/heartbeat', { log_id: x.log_id, seconds: 30 })).body.data, { active: false, reason: 'account_frozen' });
  assert.equal((await play()).status, 404);
  assert.throws(() => t.rpc('freeze_add', { p_student: U(1), p_course: null, p_start: iso(0), p_end: iso(1e6), p_reason: 'x' }), /freeze_overlaps_existing/);
  assert.throws(() => t.rpc('freeze_add', { p_student: U(1), p_start: iso(1e6), p_end: iso(0), p_reason: 'x' }), /freeze_bad_range/);
  assert.equal((t.rpc('security_overview', {}) as any).frozen_now.length, 1);
  t.rpc('freeze_end', { p_id: f.id });
  assert.equal((await t.req('s1', '/api/courses')).body.data.length, 1);
  // حد المشاهدات: مشاهدة واحدة (بتتحسب بعد 30 ثانية)
  t.rpc('security_policies_save', { p_values: { max_playback_sessions: '1' } });
  const y = (await play()).body.data;
  await t.req('s1', '/api/playback/heartbeat', { log_id: y.log_id, seconds: 30 });
  let r = await play();
  assert.equal(r.body.error, 'view_limit'); assert.equal(r.body.limit, 1);
  assert.equal((await t.req('s1', '/api/reopen', { topic: w.pub, reason: 'exam tomorrow' })).status, 200);
  await t.req('s1', '/api/reopen', { topic: w.pub });   // طلب واحد معلّق بس
  const ov = t.rpc('security_overview', {}) as any;
  assert.equal(ov.reopen.length, 1);
  assert.equal((await t.req('s1', '/api/reopen', { topic: w.recB })).status, 404, 'موضوع مش بتاعه');
  t.rpc('reopen_resolve', { p_id: ov.reopen[0].id, p_approve: true, p_extra: 2 });
  assert.equal((await play()).status, 200);
  assert.throws(() => t.rpc('reopen_resolve', { p_id: ov.reopen[0].id, p_approve: true }), /request_unavailable/);
  // سجل اللوحة
  const v = t.rpc('security_student', { p_student: U(1) }) as any;
  assert.ok(v.events.some((e: any) => e.type === 'reopen_requested'));
  assert.equal(v.reopen[0].status, 'approved');
});

test('التطبيق بشاشاته القديمة على Cloudflare: الرئيسية والمادة والامتحان وأخطائي والمراجعة والتقدّم والملاحظات والدعم', async () => {
  const t = setup(), w = world(t);
  const q = (id: string, type: string, extra: any) => ({ id, chapter_no: 2, type, difficulty: 'easy', points: 1, text: id, explain: 'because', ...extra });
  t.rpc('qbank_import', { p_course: w.aech, p_questions: [q('m1', 'mcq', { options: ['a', 'b', 'c'], answer: 2 }), q('t1', 'tf', { answer: false }), q('n1', 'numeric', { answer: 5 })] });
  const z = (t.rpc('quiz_save', { p_course: w.aech, p_title: 'App quiz', p_kind: 'app', p_questions: ['m1', 't1'], p_published: true }) as any).id;
  t.rpc('quiz_save', { p_course: w.aech, p_title: 'Paper', p_kind: 'paper', p_questions: ['m1'], p_published: true });
  // التوكن بتاع التطبيق
  const tok = randomHex(32);
  t.rpc('student_login_invite', { p_student: U(1), p_email: 's1@example.com', p_setup_hash: await sha256hex(tok) });
  const H = { 'x-madar-client': 'app' };
  const set = await t.req('app', '/api/setup', { token: tok, password: 'password 123' }, H);
  const A = { ...H, authorization: `Bearer ${set.body.data.token}` };
  const call = async (name: string, p: any = {}) => { const r = await t.req('app', `/api/app/${name}`, p, A); return r.status === 200 ? r.body.data : { __error: r.body.error, status: r.status }; };
  assert.equal((await call('get_home')).__error, 'device_not_allowed', 'من غير جهاز');
  assert.ok(Array.isArray(await call('t_tickets')), 'الدعم من غير جهاز');
  assert.equal((await t.req('app', '/api/device', { device_id: 'app-phone-0001', name: 'Phone' }, A)).status, 200);
  assert.equal((await t.req('s1', '/api/app/get_home', {})).status, 401, 'من غير توكن');
  assert.equal((await call('drop_tables')).status, 404, 'دالة مش معروفة');

  const o = await call('get_course_outline', { p_course: w.aech });
  assert.equal(o.course.code, 'AECH 2142');
  assert.deepEqual(o.chapters[0].topics.map((x: any) => [x.title_en, x.has_video]), [['Published', true]]);
  assert.deepEqual(o.no_chapter.map((x: any) => x.title_en), ['Rec A'], 'تسجيل مجموعته');
  assert.equal(await call('get_course_outline', { p_course: w.heat }), null, 'مادة مش بتاعته');
  assert.deepEqual((await call('t_lesson_files')).map((f: any) => f.title_en), ['Pub notes']);
  assert.deepEqual((await call('t_courses')).map((c: any) => c.code), ['AECH 2142']);

  // التقدّم
  assert.deepEqual(await call('save_progress', { p_lesson: w.pub, p_position: 100, p_duration: 600, p_watched_delta: 60 }), { completed: false, position: 100 });
  assert.equal((await call('save_progress', { p_lesson: w.draft, p_position: 1 })).__error, 'no_access');
  let home = await call('get_home');
  assert.equal(home.continue.lesson_id, w.pub);
  assert.equal(home.continue.remaining_seconds, 500);
  assert.equal(home.courses[0].lessons_total, 2);
  assert.equal(home.streak_days, 1);
  assert.equal(home.week_seconds, 60);
  assert.equal(home.next_action.type, 'continue');
  assert.equal((await call('t_progress', { lesson: w.pub })).position_seconds, 100);

  // الامتحان: الإجابة مش ظاهرة قبل التسليم
  assert.deepEqual((await call('t_quizzes')).map((x: any) => x.title), ['App quiz'], 'الورقي مش في التطبيق');
  const st = await call('start_quiz', { p_quiz: z });
  assert.equal(st.questions.length, 2);
  assert.ok(!JSON.stringify(st).includes('correct'), 'الإجابة الصح مش في الأسئلة');
  assert.equal((await call('start_quiz', { p_quiz: z })).resumed, true, 'نفس المحاولة');
  const snap = JSON.parse(t.db.all('select snapshot from app_attempts where id = ?', st.attempt_id)[0].snapshot);
  const right = Object.fromEntries(snap.map((e: any) => [e.id, e.correct_pos]));
  const mid = snap.find((e: any) => e.text === 'm1').id, tid = snap.find((e: any) => e.text === 't1').id;
  assert.equal((await call('save_quiz_progress', { p_attempt: st.attempt_id, p_answers: { [mid]: right[mid] } })).saved, true);
  const res = await call('submit_attempt', { p_attempt: st.attempt_id, p_answers: { [mid]: right[mid], [tid]: 1 - right[tid] } });
  assert.equal(res.score, 1); assert.equal(res.total_points, 2); assert.equal(res.percent, 50);
  assert.equal((await call('submit_attempt', { p_attempt: st.attempt_id, p_answers: {} })).__error, 'already_submitted');
  const rv = await call('get_attempt_review', { p_attempt: st.attempt_id });
  assert.equal(rv.questions.length, 2);
  assert.equal(t.db.all("select count(*) n from quiz_attempts where id = ? and kind = 'app'", st.attempt_id)[0].n, 1, 'المحاولة في اللوحة');
  assert.equal(JSON.parse(t.db.all('select response from quiz_answers where question_id = ?', tid)[0].response), true, 'الإجابة المحفوظة بالقيمة الأصلية');
  assert.deepEqual((await call('t_attempts', { quiz: z })).map((x: any) => x.status), ['submitted']);

  // أخطائي والمراجعة والمواضيع الضعيفة
  const mk = await call('get_my_mistakes');
  assert.deepEqual(mk.map((x: any) => [x.question_text, x.options, x.correct_option, x.topic]), [['t1', ['True', 'False'], 1, 'Chapter 2']]);
  home = await call('get_home');
  assert.equal(home.review_due, 1);
  assert.equal(home.next_action.type, 'review');
  const today = await call('get_review_today');
  assert.equal(today[0].question_id, tid);
  const ans = await call('answer_review', { p_question: tid, p_selected: 1 });
  assert.equal(ans.correct, true);
  assert.equal((await call('get_review_today')).length, 0, 'اتأجل');
  assert.equal((await call('answer_review', { p_question: tid, p_selected: 1 })).__error, 'not_in_review');
  assert.deepEqual((await call('get_weak_topics', { p_course: w.aech })).map((x: any) => [x.topic, x.percent]), [['Chapter 2', 50]]);

  // الملاحظات
  const n = await call('notes_add', { lesson_id: w.pub, kind: 'video', position_seconds: 42, body: 'note' });
  assert.equal(n.position_seconds, 42);
  await call('notes_update', { id: n.id, body: 'edited' });
  assert.deepEqual((await call('t_notes', { lesson: w.pub })).map((x: any) => x.body), ['edited']);
  assert.equal((await call('notes_add', { lesson_id: w.draft, kind: 'video', body: 'x' })).__error, 'no_access');
  await call('notes_delete', { id: n.id });
  assert.equal((await call('t_notes', { lesson: w.pub })).length, 0);

  // الدعم
  const tk = await call('open_ticket', { p_category: 'video', p_body: 'The video does not play' });
  t.rpc('support_reply', { p_ticket: tk, p_body: 'Try again now' });
  assert.equal((await call('t_tickets'))[0].last_staff_at != null, true);
  assert.deepEqual((await call('t_messages', { ticket: tk })).map((m: any) => m.is_staff), [false, true]);
  assert.equal(await call('mark_ticket_seen', { p_ticket: tk }), true);
  assert.equal((await call('t_profile')).account_status, 'active');
});

test('الرقمي بفرق مسموح (5٪ افتراضي، وفرق السؤال بيغلب)، والمكتوب بتقييم الطالب لنفسه، والصور في الاختيارات والشرح', async () => {
  const t = setup(), w = world(t);
  const img = (c: string) => `qbank/${w.aech}/${c.repeat(64)}.png`;
  const r: any = t.rpc('qbank_import', { p_course: w.aech, p_questions: [
    { id: 'n5', type: 'numeric', text: 'g?', answer: 9.81, unit: 'm/s2', points: 2 },
    { id: 'n2', type: 'numeric', text: 'rho?', answer: 1000, tolerance: 2, points: 1 },
    { id: 's1', type: 'short', text: 'Define viscosity', answer: 'Resistance to flow', points: 3 },
    { id: 'l1', type: 'long', text: 'Derive Bernoulli', answer: 'From energy...', points: 5 },
    { id: 'm1', type: 'mcq', text: 'Pick', options: ['a', 'b'], answer: 1, option_image_keys: [img('a'), null], explain_image_key: img('b'), explain: 'see' },
  ] });
  assert.equal(r.added, 5);
  assert.equal(t.fails('qbank_import', { p_course: w.aech, p_questions: [{ id: 'x', type: 'numeric', text: 'x', answer: 1, tolerance: 150 }] }, 'bad_tolerance'), true);
  assert.equal(t.fails('qbank_import', { p_course: w.aech, p_questions: [{ id: 'y', type: 'numeric', text: 'x', answer: 'abc' }] }, 'bad_question'), true);
  const bank: any = t.rpc('qbank_list', { p_course: w.aech });
  const by = (id: string) => bank.questions.find((q: any) => q.id === id);
  assert.equal(by('s1').type, 'essay'); assert.equal(by('l1').length, 'long'); assert.equal(by('n2').tolerance, 2); assert.equal(by('n5').tolerance, null);
  assert.equal(by('m1').option_images[0], '/api/' + img('a'));
  const z = (t.rpc('quiz_save', { p_course: w.aech, p_title: 'Mixed', p_kind: 'app', p_questions: ['n5', 'n2', 's1', 'm1'], p_published: true }) as any).id;
  await t.signIn('s1', U(1), 's1@example.com');
  // الويب
  const g = (await t.req('s1', `/api/quizzes/${z}`)).body.data;
  const q = (txt: string) => g.questions.find((x: any) => x.text === txt);
  assert.equal(q('g?').unit, 'm/s2'); assert.equal(q('Define viscosity').length, 'short'); assert.equal(q('Pick').option_images[0], '/api/' + img('a'));
  assert.ok(!JSON.stringify(g).includes('Resistance to flow') && !JSON.stringify(g).includes('9.81'), 'الإجابات مش ظاهرة');
  // 9.81 ± 5٪ = 9.32..10.30 ← 10.2 صح. 1000 ± 2٪ ← 1030 غلط
  const res = (await t.req('s1', `/api/quizzes/${z}/submit`, { answers: { [q('g?').id]: 10.2, [q('rho?').id]: 1030, [q('Define viscosity').id]: 'Fluid friction', [q('Pick').id]: 1 } })).body.data;
  assert.deepEqual(res.review.map((x: any) => [x.ok, x.pending]), [[true, false], [false, false], [false, true], [true, false]]);
  assert.equal(res.score, 3); assert.equal(res.total, 7);
  assert.equal(res.review[2].correct, 'Resistance to flow', 'الإجابة النموذجية بعد التسليم');
  assert.equal(res.review[3].explain_image, '/api/' + img('b'));
  let m = (await t.req('s1', '/api/self-mark', { attempt: res.attempt_id, question: q('Define viscosity').id, ok: true })).body.data;
  assert.equal(m.score, 6); assert.equal(m.percent, 85.7);
  assert.equal((await t.req('s1', '/api/self-mark', { attempt: res.attempt_id, question: q('Define viscosity').id, ok: false })).body.error, 'already_marked');
  assert.equal((await t.req('s1', '/api/self-mark', { attempt: res.attempt_id, question: q('g?').id, ok: true })).status, 404, 'غير المكتوب');
  // التطبيق
  const tok = randomHex(32);
  t.rpc('student_login_invite', { p_student: U(2), p_email: 's2@example.com', p_setup_hash: await sha256hex(tok) });
  const H = { 'x-madar-client': 'app' };
  const A = { ...H, authorization: `Bearer ${(await t.req('app', '/api/setup', { token: tok, password: 'password 123' }, H)).body.data.token}` };
  const call = async (name: string, p: any = {}) => { const x = await t.req('app', `/api/app/${name}`, p, A); return x.status === 200 ? x.body.data : { __error: x.body.error }; };
  await t.req('app', '/api/device', { device_id: 'app-u2-0001' }, A);
  const st = await call('start_quiz', { p_quiz: z });
  const aq = (txt: string) => st.questions.find((x: any) => x.question_text === txt);
  assert.equal(aq('g?').type, 'numeric'); assert.equal(aq('Define viscosity').type, 'essay');
  assert.ok(!JSON.stringify(st).includes('9.81'), 'من غير الإجابة');
  assert.equal((await call('question_image_key', { question: aq('Pick').id, which: 'explain' })).__error, 'not_submitted');
  const pick = aq('Pick'), right = pick.options.indexOf('b');
  const fin = await call('submit_attempt', { p_attempt: st.attempt_id, p_answers: { [aq('g?').id]: 9.5, [aq('rho?').id]: '1015', [aq('Define viscosity').id]: 'idk', [pick.id]: right } });
  assert.deepEqual(fin.results.map((x: any) => [x.type, x.is_correct, x.pending]), st.questions.map((x: any) => [x.type,
    x.question_text !== 'Define viscosity', x.question_text === 'Define viscosity']));
  assert.equal(fin.score, 4);
  m = await call('self_mark_answer', { p_attempt: st.attempt_id, p_question: aq('Define viscosity').id, p_correct: false });
  assert.equal(m.score, 4);
  const rv = await call('get_attempt_review', { p_attempt: st.attempt_id });
  assert.equal(rv.questions.find((x: any) => x.type === 'essay').self_mark, false);
  assert.equal(await call('question_image_key', { question: pick.id, which: 'explain' }), img('b'));
  assert.equal(pick.option_images[pick.options.indexOf('a')], '/api/' + img('a'), 'صورة الاختيار بترتيب العرض');
  assert.deepEqual(rv.questions.map((x: any) => x.is_correct), fin.results.map((x: any) => x.is_correct));
});

test('ملف المحتوى بمعرّفات ثابتة: إعادة الرفع بتحدّث من غير تكرار، والـ PDF بيتستبدل في مكانه بنفس المعرّف', async () => {
  const t = setup(), w = world(t);
  const doc = (over: any = {}) => ({ format: 'madar-content', version: 1, course: 'aech-2142', chapters: [
    { id: 'ch01', title: 'Fluid Properties', files: [{ id: 'ch01-summary', title: 'Chapter 1 summary' }], topics: [
      { id: 'ch01-t01', title: 'Density', video: 'dQw4w9WgXcQ', duration_minutes: 12, files: [{ id: 'ch01-t01-notes', title: 'Density notes' }] },
      { id: 'ch01-t02', title: 'Viscosity', ...over } ] } ] });
  let r: any = t.rpc('content_sync', { p_doc: doc() });
  assert.deepEqual([r.chapters_added, r.topics_added, r.files_declared, r.files_missing.length], [1, 2, 2, 2]);
  assert.equal(r.not_in_file, 2, 'مواضيع اللوحة القديمة (Published وDraft) فضلت زي ما هي');
  assert.equal(t.fails('content_sync', { p_doc: { ...doc(), chapters: [{ id: 'a b', title: 'x', topics: [] }] } }, 'bad_id'), true);
  assert.equal(t.fails('content_sync', { p_doc: { ...doc(), course: 'XXXX 1' } }, 'course_not_found'), true);
  assert.equal(t.fails('content_file_put', { p_course: w.aech, p_file: 'nope', p_key: `content/${w.aech}/${crypto.randomUUID()}.pdf`, p_size: 1 }, 'file_not_declared'), true);
  const k1 = `content/${w.aech}/${crypto.randomUUID()}.pdf`, k2 = `content/${w.aech}/${crypto.randomUUID()}.pdf`;
  const p1: any = t.rpc('content_file_put', { p_course: w.aech, p_file: 'ch01-t01-notes', p_key: k1, p_size: 100 });
  assert.equal(p1.replaced, false);
  // الطالب فتح الموضوع وكتب ملاحظة على الملف، وبعدين المصدر عدّل وأعاد الرفع
  const before = t.db.all('select * from topics where title = ?', 'Density')[0];
  r = t.rpc('content_sync', { p_doc: doc({ title: 'Viscosity & Shear', video: null }) });
  assert.deepEqual([r.chapters_added, r.chapters_updated, r.topics_added, r.topics_updated, r.files_missing], [0, 1, 0, 2, ['ch01-summary']]);
  const after = t.db.all('select * from topics where id = ?', before.id)[0];
  assert.equal(after.video_id, 'dQw4w9WgXcQ', 'الفيديو فضل'); assert.equal(after.duration_seconds, 720);
  assert.equal(t.db.all("select count(*) n from topics where title like 'Viscosity%' and deleted_at is null")[0].n, 1);
  const p2: any = t.rpc('content_file_put', { p_course: w.aech, p_file: 'ch01-t01-notes', p_key: k2, p_size: 200 });
  assert.deepEqual([p2.id, p2.replaced, p2.old_key], [p1.id, true, k1], 'نفس المعرّف، والقديم يتمسح من R2');
  const f = t.db.all('select * from content_files where id = ?', p1.id)[0];
  assert.deepEqual([f.r2_key, f.size, f.topic_id, f.title], [k2, 200, before.id, 'Density notes']);
  assert.equal(t.db.all('select count(*) n from content_files where topic_id = ? and deleted_at is null', before.id)[0].n, 1);
});

test('حذف الحساب: من التطبيق أو الموقع بيقفل الحساب فورًا ويبعت طلب للأدمن', async () => {
  const t = setup(); world(t);
  await t.signIn('s1', U(1), 's1@example.com');
  await t.signIn('s2', U(2), 's2@example.com', null);  // من غير جهاز: الحذف مسموح برضه
  // ثلاث تذاكر مفتوحة: الحد ما يمنعش طلب الحذف
  for (let i = 0; i < 3; i++) await t.req('s1', '/api/support', { category: 'other', subject: `Q ${i}`, body: 'q' });
  let r = await t.req('s1', '/api/account/delete', {});
  assert.equal(r.status, 200); assert.equal(r.body.data, true);
  assert.equal((await t.req('s1', '/api/courses')).status, 401, 'الجلسة اتقفلت');
  assert.equal((await t.req('s1', '/api/login', { email: 's1@example.com', password: 'password 123' })).status, 401, 'مفيش دخول تاني');
  const adm: any = t.rpc('support_list', {});
  const req = adm.find((x: any) => x.category === 'account');
  assert.equal(req.student_id, U(1)); assert.equal(req.subject, 'طلب حذف الحساب');
  assert.ok(t.db.all("select * from audit_log where action = 'account_delete_request'").length === 1);
  r = await t.req('s2', '/api/account/delete', {});
  assert.equal(r.body.data, true, 'من غير جهاز');
  assert.equal((await t.req('s1', '/api/account/delete', {})).status, 401, 'بعد القفل');
  // الأدمن: بيشوف الطلب، وبيحذف البيانات الشخصية (لطالب موقوف بس)
  const lg: any = t.rpc('student_login_get', { p_student: U(1) });
  assert.equal(lg.is_active, false); assert.ok(lg.delete_requested_at);
  t.rpc('student_create', { id: U(3), full_name: 'S3', phone: '+97455551299' });
  assert.throws(() => t.rpc('student_erase', { p_student: U(3) }), /student_active/);
  t.rpc('student_erase', { p_student: U(1) });
  const st = t.db.all('select full_name, phone from students where id = ?', U(1))[0] as any;
  assert.equal(st.full_name, 'طالب محذوف'); assert.equal(st.phone, null);
  assert.equal(t.db.all('select * from student_logins where student_id = ?', U(1)).length, 0);
  assert.equal(t.db.all('select * from student_devices where student_id = ?', U(1)).length, 0);
  assert.equal((t.rpc('student_login_get', { p_student: U(1) }) as any).erased, true);
  assert.ok((t.rpc('support_list', {}) as any).filter((x: any) => x.student_id === U(1)).every((x: any) => x.name === 'طالب محذوف'));
});

test('التسجيل الذاتي: الطلب مستني لحد موافقة الأدمن، والدخول بيقول «مستني»، وبعد الموافقة بيدخل بنفس كلمة المرور', async () => {
  const t = setup();
  const g = (t.rpc('group_create', { title: 'Self A', default_rate_per_hour: 100 }) as any).id;
  const form = { full_name: '  سارة   التجريبية ', phone: '5555 1234', university: 'Qatar University', email: 'Sara@Example.com', password: 'password 123' };
  const app = { 'x-madar-client': 'app' };
  // ضعيف / ناقص
  assert.equal((await t.req('a', '/api/signup', { ...form, password: 'short' })).body.error, 'weak_password');
  assert.equal((await t.req('a', '/api/signup', { ...form, phone: '12' })).body.error, 'bad_phone');
  assert.equal((await t.req('a', '/api/signup', { ...form, email: 'x' })).body.error, 'bad_email');
  // الطلب (من التطبيق)
  const r = await t.req('a', '/api/signup', form, app);
  assert.equal(r.status, 200); assert.equal(r.body.data.status, 'pending');
  assert.equal((await t.req('b', '/api/signup', form, app)).body.error, 'already_requested');
  // مفيش طالب اتعمل لسه، والدخول بيقول مستني (بكلمة المرور الصح بس)
  assert.equal(t.db.all('select * from students').length, 0);
  assert.equal((await t.req('a', '/api/login', { email: 'sara@example.com', password: 'password 123' })).body.error, 'pending');
  assert.equal((await t.req('a', '/api/login', { email: 'sara@example.com', password: 'wrong pass 1' })).body.error, 'bad_login');
  // الأدمن يوافق ويحطها في مجموعة
  const list = t.rpc('signup_list', {}) as any[];
  assert.equal(list.length, 1); assert.equal(list[0].full_name, 'سارة التجريبية'); assert.equal(list[0].phone, '+97455551234'); assert.equal(list[0].pw_hash, undefined);
  const sid = (t.rpc('signup_approve', { p_id: list[0].id, p_group: g }) as any).student_id;
  assert.throws(() => t.rpc('signup_approve', { p_id: list[0].id }), /already_resolved/);
  assert.equal(t.db.all('select * from group_members where student_id = ?', sid).length, 1);
  const li = await t.req('a', '/api/login', { email: 'sara@example.com', password: 'password 123' });
  assert.equal(li.status, 200);
  assert.equal((await t.req('a', '/api/me')).body.data.student.full_name, 'سارة التجريبية');
  assert.equal((await t.req('c', '/api/signup', form)).body.error, 'email_taken');
  // الرفض: الدخول بيقول مرفوض، ويقدر يطلب تاني
  const f2 = { ...form, email: 'omar@example.com' };
  await t.req('d', '/api/signup', f2);
  const p2 = (t.rpc('signup_list', {}) as any[]).find(x => x.status === 'pending');
  t.rpc('signup_reject', { p_id: p2.id });
  assert.equal((await t.req('d', '/api/login', { email: f2.email, password: f2.password })).body.error, 'signup_rejected');
  assert.equal((await t.req('d', '/api/signup', f2)).status, 200);
  // أكتر من 5 طلبات من نفس الـ IP في 15 دقيقة
  for (let i = 0; i < 3; i++) await t.req('e', '/api/signup', { ...form, email: `x${i}@example.com` });
  assert.equal((await t.req('e', '/api/signup', { ...form, email: 'late@example.com' })).body.error, 'locked');
});
