// اللي الطالب بيشوفه ويعمله بعد الدخول (المرحلة 3، staging الأول). كل دالة بتاخد الطالب من الجلسة، فمفيش طالب يشوف حاجة طالب تاني.
// - الدعم: تذاكره بس، والرد بتاع الأدمن بيوصله هنا (قبل كده كان بيفضل في اللوحة). حدود: 3 تذاكر مفتوحة، و20 رسالة في اليوم.
// - المحتوى: المواد اللي هو في مجموعة مربوطة بيها (عضوية سارية)، والمواضيع المنشورة بس، وتسجيلات مجموعاته بس، والملفات بتاعتهم.
// - الكويزات «في التطبيق»: المنشورة لمادته (ولمجموعته لو الكويز لمجموعة)، والأسئلة من غير الإجابات، والتصحيح هنا.
// - الإعدادات للتطبيق: الواتساب والعلامة المائية والتعليمات بس، من غير أسعار ولا فوري (مفيش دفع في التطبيق).
import { BillingError, type Db } from './billing.ts';
import { SETTING_DEFAULTS } from './appdata.ts';
import { Security } from './security.ts';
import { StudentAuth } from './student.ts';
import { numericOk } from './quiz.ts';

const fail = (code: string): never => { throw new BillingError(code); };
const isUuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const j = (s: unknown) => { try { return s == null ? null : JSON.parse(String(s)); } catch { return null; } };
export const SUPPORT_CATEGORIES = ['login', 'subscription', 'device', 'video', 'pdf', 'exam', 'account', 'other', 'technical', 'content'];  // technical/content: أنواع التطبيق
export const PUBLIC_SETTINGS = ['whatsapp_number', 'wm_color', 'wm_alpha', 'instructions_ar', 'instructions_en'];
const OPEN_TICKETS = 3, DAILY_MESSAGES = 20;

export function publicSettings(db: Db) {
  const out: Record<string, string> = {};
  for (const k of PUBLIC_SETTINGS) if (SETTING_DEFAULTS[k] !== undefined) out[k] = SETTING_DEFAULTS[k];
  for (const r of db.all(`select key, value from settings where key in (${PUBLIC_SETTINGS.map(() => '?').join(', ')})`, ...PUBLIC_SETTINGS)) out[r.key as string] = r.value as string;
  return out;
}

export class Portal {
  protected db: Db; protected nowIso: () => string; protected me: string; protected sec: Security;
  constructor(db: Db, nowIso: () => string, student: string) { this.db = db; this.nowIso = nowIso; this.me = student; this.sec = new Security(db, nowIso); }
  protected one(sql: string, ...a: unknown[]) { return this.db.all(sql, ...a)[0]; }
  protected today() { return this.nowIso().slice(0, 10); }

  // ---------------------------------------------------------------- الصلاحيات
  // المجموعات السارية: نشطة، والطالب ما سابهاش
  protected myGroups(): string[] {
    return this.db.all(`select g.id from group_members m join class_groups g on g.id = m.group_id
      where m.student_id = ? and g.is_active = 1 and (m.left_on is null or m.left_on >= ?)`, this.me, this.today()).map(r => r.id as string);
  }
  protected myCourses(): string[] {
    const gs = this.myGroups();
    if (!gs.length) return [];
    return this.db.all(`select distinct c.id from class_groups g join courses c on c.id = g.course_id
      where g.id in (${gs.map(() => '?').join(', ')}) and c.deleted_at is null`, ...gs).map(r => r.id as string)
      .filter(id => !this.sec.frozen(this.me, id));   // المادة المجمّدة بتختفي لحد ما التجميد يخلص
  }
  course_ok(id: string) { this.course(id); return true; }
  protected course(id: unknown) {
    if (!isUuid(id)) fail('not_found');
    if (!this.myCourses().includes(id as string)) fail(this.sec.frozen(this.me, id as string) ? 'account_frozen' : 'not_found');
    return id as string;
  }
  // الموضوع مسموح لو منشور، ومادته من مواده، ولو تسجيل مجموعة يبقى من مجموعاته
  protected topicOk(t: any) {
    if (!t || t.deleted_at || !t.published || !this.myCourses().includes(t.course_id)) return false;
    if (t.group_id) return this.myGroups().includes(t.group_id);
    return !!t.chapter_id && !!this.one('select 1 x from chapters where id = ? and deleted_at is null', t.chapter_id);
  }

  // ---------------------------------------------------------------- المحتوى
  courses() {
    const ids = this.myCourses();
    if (!ids.length) return [];
    const gs = this.myGroups();
    return this.db.all(`select c.id, c.code, c.title, c.title_ar, c.instructor,
        (select count(*) from topics t join chapters h on h.id = t.chapter_id and h.deleted_at is null
          where t.course_id = c.id and t.deleted_at is null and t.published = 1 and t.group_id is null) topics,
        (select count(*) from topics t where t.course_id = c.id and t.deleted_at is null and t.published = 1
          and t.group_id in (${gs.map(() => '?').join(', ')})) recordings
      from courses c where c.id in (${ids.map(() => '?').join(', ')}) order by c.sort, c.code`, ...gs, ...ids);
  }
  course_get(id: string) {
    const cid = this.course(id), gs = this.myGroups();
    const c = this.one('select id, code, title, title_ar, instructor, description from courses where id = ?', cid);
    const topicRows = this.db.all(`select id, chapter_id, group_id, title, title_ar, video_provider, video_id, duration_seconds, published, deleted_at, course_id
      from topics where course_id = ? and deleted_at is null and published = 1 order by sort, created_at`, cid).filter(t => this.topicOk(t));
    const okTopics = new Set(topicRows.map(t => t.id));
    const files = this.db.all(`select id, chapter_id, topic_id, title, size from content_files where course_id = ? and deleted_at is null order by sort, created_at`, cid)
      .filter(f => !f.topic_id || okTopics.has(f.topic_id))
      .map(f => ({ id: f.id, chapter_id: f.chapter_id, topic_id: f.topic_id, title: f.title, size: f.size }));
    const topic = (t: any) => ({
      id: t.id, title: t.title, title_ar: t.title_ar, duration_seconds: t.duration_seconds,
      video: t.video_provider ? { provider: t.video_provider } : null,   // الكود نفسه بييجي من /api/video بس
      files: files.filter(f => f.topic_id === t.id).map(({ id, title, size }) => ({ id, title, size })),
    });
    const quizzes = this.quizzes(cid);
    return {
      course: c,
      course_files: files.filter(f => !f.chapter_id && !f.topic_id).map(({ id, title, size }) => ({ id, title, size })),
      chapters: this.db.all('select id, title, title_ar from chapters where course_id = ? and deleted_at is null order by sort, created_at', cid).map(h => ({
        ...h,
        files: files.filter(f => f.chapter_id === h.id && !f.topic_id).map(({ id, title, size }) => ({ id, title, size })),
        topics: topicRows.filter(t => t.chapter_id === h.id && !t.group_id).map(topic),
      })),
      recordings: topicRows.filter(t => t.group_id && gs.includes(t.group_id)).map(t => ({ ...topic(t),
        group_title: this.one('select title from class_groups where id = ?', t.group_id)?.title })),
      quizzes,
    };
  }
  // الملف: بيرجّع مفتاح R2 بس لو مسموح
  file_key(id: string) {
    const f = isUuid(id) && this.one('select * from content_files where id = ? and deleted_at is null', id);
    if (!f || !this.myCourses().includes(f.course_id)) fail('not_found');
    if (f.topic_id && !this.topicOk(this.one('select * from topics where id = ?', f.topic_id))) fail('not_found');
    const s = this.one('select full_name, phone from students where id = ?', this.me);
    return { key: f.r2_key as string, title: f.title as string, wm: [s.full_name, s.phone].filter(Boolean).join(' • ') };
  }
  // الفيديو: الكود + بيانات العلامة المائية (الاسم الكامل ورقم الموبايل كامل، قرار أحمد 17 ديسمبر)، والـ Worker بيطلب OTP من VdoCipher
  // قبل الكود: فحوص الجهاز والجلسة (Security.beginPlayback). الرفض بيرجع {allowed:false, reason}.
  video(topicId: string, dev: { device_id: string; app_version?: string; ip?: string }) {
    const t = isUuid(topicId) && this.one('select * from topics where id = ?', topicId);
    if (!this.topicOk(t)) fail('not_found');
    if (!t.video_provider) fail('no_video');
    const p: any = this.sec.beginPlayback(this.me, { id: t.id, course_id: t.course_id }, dev ?? ({} as any));
    if (!p.allowed) return p;
    const s = this.one('select full_name, phone from students where id = ?', this.me);
    const phone = String(s.phone ?? '');
    return {
      allowed: true, log_id: p.log_id, session_code: p.session_code,
      provider: t.video_provider as string, video_id: t.video_id as string,
      watermark: { text: [s.full_name, phone].filter(Boolean).join(' • '), ...this.wm() },
    };
  }
  // ---------------------------------------------------------------- الجهاز والتشغيل
  device_bind(a: any) { return this.sec.bind(this.me, a ?? {}); }
  device_state(a: any) { return this.sec.deviceState(this.me, a ?? {}); }
  log_event(a: any) { return this.sec.logEvent(this.me, a ?? {}); }
  playback_heartbeat(log: string, seconds: unknown) {
    return this.sec.heartbeat(this.me, log, seconds, topic => this.topicOk(this.one('select * from topics where id = ?', topic)));
  }
  playback_end(log: string) { return this.sec.endPlayback(this.me, log); }
  reopen_request(topicId: string, reason: unknown) {
    const t = isUuid(topicId) && this.one('select * from topics where id = ?', topicId);
    if (!this.topicOk(t)) fail('not_found');
    return this.sec.requestReopen(this.me, t.id, reason);
  }
  private wm() {
    const st = publicSettings(this.db);
    return { color: st.wm_color, alpha: Math.min(1, Math.max(0.05, Number(st.wm_alpha) || 0.3)) };
  }

  // ---------------------------------------------------------------- الكويزات «في التطبيق»
  protected quizzes(cid: string) {
    const gs = this.myGroups();
    return this.db.all(`select z.id, z.title, z.time_limit_minutes, z.pass_percent, z.group_id,
        (select count(*) from quiz_questions q where q.quiz_id = z.id) questions,
        (select max(percent) from quiz_attempts a where a.quiz_id = z.id and a.student_id = ?) best_percent,
        (select count(*) from quiz_attempts a where a.quiz_id = z.id and a.student_id = ?) attempts
      from quizzes z where z.course_id = ? and z.kind = 'app' and z.status = 'published' and z.deleted_at is null order by z.created_at`, this.me, this.me, cid)
      .filter(z => !z.group_id || gs.includes(z.group_id))
      .map(({ group_id, ...z }) => z);
  }
  protected quiz(id: unknown) {
    const z = isUuid(id) && this.one("select * from quizzes where id = ? and kind = 'app' and status = 'published' and deleted_at is null", id);
    if (!z || !this.myCourses().includes(z.course_id) || (z.group_id && !this.myGroups().includes(z.group_id))) fail('not_found');
    return z;
  }
  // إضافات السؤال (qbank_meta بـ bank_id): الفرق المسموح، وطول الإجابة المكتوبة، وصورة الشرح، وصور الاختيارات
  protected qmeta(q: any) {
    const m = q?.bank_id ? this.one('select * from qbank_meta where bank_id = ?', q.bank_id) : null;
    const url = (k: unknown) => (k ? '/api/' + k : null);
    return { tolerance: m?.tolerance ?? null, length: m?.length ?? (q?.type === 'essay' ? 'short' : null), explain_image: url(m?.explain_image),
      option_images: ((j(m?.option_images) ?? []) as unknown[]).map(url) };
  }
  quiz_get(id: string) {
    const z = this.quiz(id);
    return {
      quiz: { id: z.id, title: z.title, time_limit_minutes: z.time_limit_minutes, pass_percent: z.pass_percent },
      questions: this.db.all('select id, bank_id, type, points, text, options, unit, image_key from quiz_questions where quiz_id = ? order by sort', z.id)
        .map(q => { const m = this.qmeta(q); return { id: q.id, type: q.type, points: q.points, text: q.text, options: j(q.options), unit: q.unit,
          length: m.length, option_images: m.option_images, image: q.image_key ? '/api/' + q.image_key : null }; }),
    };
  }
  // التصحيح: اختيار (رقم)، وصح وغلط (true/false)، ورقمي (في حدود الفرق المسموح، الافتراضي 5٪)، والمكتوب بيستنى تقييم الطالب لنفسه
  protected grade(q: any, given: unknown): { ok: boolean; pending: boolean } {
    if (given === undefined || given === null || given === '') return { ok: false, pending: false };
    const right = j(q.answer);
    if (q.type === 'tf') return { ok: given === right, pending: false };
    if (q.type === 'numeric') return { ok: numericOk(given, right, this.qmeta(q).tolerance), pending: false };
    if (q.type === 'essay') return { ok: false, pending: typeof given === 'string' && given.trim() !== '' };
    return { ok: Number.isInteger(given) && given === right, pending: false };
  }
  protected response(q: any, given: unknown) {
    return JSON.stringify(q.type === 'essay' ? { t: String(given).slice(0, 8000), m: null } : given);
  }
  // بعد تقييم الطالب لنفسه: الدرجة والنسبة والنجاح بيتحسبوا من الإجابات تاني
  protected rescore(attempt: string) {
    const t = this.one('select * from quiz_attempts where id = ?', attempt);
    const z = this.one('select pass_percent from quizzes where id = ?', t.quiz_id);
    const score = this.one('select coalesce(sum(points_awarded), 0) s from quiz_answers where attempt_id = ?', attempt).s;
    const percent = t.total_points ? Math.round((score / t.total_points) * 1000) / 10 : 0;
    this.db.run('update quiz_attempts set score = ?, percent = ?, passed = ? where id = ?', score, percent, percent >= z.pass_percent ? 1 : 0, attempt);
    return { score, total: t.total_points, percent, passed: percent >= z.pass_percent };
  }
  // الطالب بيقارن إجابته المكتوبة بالنموذجية ويقول صح ولا غلط (مرة واحدة لكل سؤال)
  self_mark(attempt: unknown, question: unknown, ok: unknown) {
    const t = isUuid(attempt) && this.one('select * from quiz_attempts where id = ? and student_id = ?', attempt, this.me);
    if (!t) fail('not_found');
    const w = isUuid(question) && this.one('select w.*, q.type, q.points from quiz_answers w join quiz_questions q on q.id = w.question_id where w.attempt_id = ? and w.question_id = ?', t.id, question);
    if (!w || w.type !== 'essay') fail('not_found');
    const r = j(w.response);
    if (!r || r.m !== null) fail('already_marked');
    const yes = ok === true;
    this.db.run('update quiz_answers set response = ?, is_correct = ?, points_awarded = ? where attempt_id = ? and question_id = ?',
      JSON.stringify({ t: r.t, m: yes }), yes ? 1 : 0, yes ? w.points : 0, t.id, w.question_id);
    return this.rescore(t.id);
  }
  // answers: {question_id: رقم الاختيار | true/false | رقم | نص}. بيرجّع الدرجة والصح والغلط والشرح.
  quiz_submit(id: string, answers: Record<string, unknown>) {
    const z = this.quiz(id);
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) fail('bad_answers');
    const recent = this.one('select count(*) n from quiz_attempts where student_id = ? and quiz_id = ? and submitted_at > ?', this.me, z.id,
      new Date(Date.parse(this.nowIso()) - 864e5).toISOString()).n;
    if (recent >= 20) fail('too_many');
    const qs = this.db.all('select id, bank_id, type, points, options, answer, unit, explain, chapter_no from quiz_questions where quiz_id = ? order by sort', z.id);
    let score = 0, total = 0;
    const graded = qs.map(q => {
      total += q.points;
      const given = answers[q.id];
      const g = this.grade(q, given);
      if (g.ok) score += q.points;
      return { q, given: given === undefined || given === '' ? null : given, ok: g.ok, pending: g.pending, right: j(q.answer) };
    });
    const percent = total ? Math.round((score / total) * 1000) / 10 : 0;
    const group = z.group_id ?? this.one(`select m.group_id from group_members m join class_groups g on g.id = m.group_id
      where m.student_id = ? and g.course_id = ? order by m.left_on is null desc limit 1`, this.me, z.course_id)?.group_id ?? null;
    const tid = crypto.randomUUID(), now = this.nowIso();
    this.db.run(`insert into quiz_attempts (id, quiz_id, course_id, student_id, group_id, kind, score, total_points, percent, passed, submitted_at, entered_by)
      values (?, ?, ?, ?, ?, 'app', ?, ?, ?, ?, ?, ?)`, tid, z.id, z.course_id, this.me, group, score, total, percent, percent >= z.pass_percent ? 1 : 0, now, 'student');
    for (const g of graded) if (g.given !== null) this.db.run(`insert into quiz_answers (attempt_id, question_id, course_id, student_id, points_awarded, is_correct, response)
      values (?, ?, ?, ?, ?, ?, ?)`, tid, g.q.id, z.course_id, this.me, g.ok ? g.q.points : 0, g.ok ? 1 : 0, this.response(g.q, g.given));
    return {
      attempt_id: tid, score, total, percent, passed: percent >= z.pass_percent,
      review: graded.map(g => { const m = this.qmeta(g.q); return { id: g.q.id, type: g.q.type, given: g.given, correct: g.right, unit: g.q.unit, ok: g.ok, pending: g.pending,
        tolerance: g.q.type === 'numeric' ? m.tolerance ?? 5 : undefined, explain: g.q.explain, explain_image: m.explain_image }; }),
    };
  }

  // ---------------------------------------------------------------- الدعم
  tickets() {
    return this.db.all(`select t.id, t.category, t.subject, t.status, t.created_at, t.updated_at,
        (select count(*) from support_messages m where m.ticket_id = t.id) messages,
        (select count(*) from support_messages m where m.ticket_id = t.id and m.is_staff = 1
          and m.created_at > coalesce((select seen_at from support_seen s where s.ticket_id = t.id), '')) unread
      from support_tickets t where t.student_id = ? order by case t.status when 'resolved' then 1 else 0 end, t.updated_at desc`, this.me);
  }
  protected ticket(id: unknown) {
    const t = isUuid(id) && this.one('select * from support_tickets where id = ? and student_id = ?', id, this.me);
    if (!t) fail('not_found');
    return t;
  }
  ticket_get(id: string) {
    const t = this.ticket(id);
    this.db.run(`insert into support_seen (ticket_id, seen_at) values (?, ?) on conflict (ticket_id) do update set seen_at = excluded.seen_at`, t.id, this.nowIso());
    return {
      ticket: { id: t.id, category: t.category, subject: t.subject, status: t.status, created_at: t.created_at },
      // اسم أو إيميل الأدمن ما بيظهرش للطالب
      messages: this.db.all('select id, is_staff, body, created_at from support_messages where ticket_id = ? order by created_at', t.id)
        .map(m => ({ id: m.id, from_staff: !!m.is_staff, body: m.body, created_at: m.created_at })),
    };
  }
  protected body(b: unknown) { const s = String(b ?? '').trim(); if (!s || s.length > 3000) fail('bad_body'); return s; }
  protected limit() {
    const n = this.one(`select count(*) n from support_messages m join support_tickets t on t.id = m.ticket_id
      where t.student_id = ? and m.is_staff = 0 and m.created_at > ?`, this.me, new Date(Date.parse(this.nowIso()) - 864e5).toISOString()).n;
    if (n >= DAILY_MESSAGES) fail('too_many');
  }
  ticket_create(a: { category: string; subject: string; body: string }) {
    if (!SUPPORT_CATEGORIES.includes(a?.category)) fail('bad_category');
    const subject = String(a.subject ?? '').trim().replace(/\s+/g, ' ');
    if (subject.length < 3 || subject.length > 120) fail('bad_subject');
    const body = this.body(a.body);
    this.limit();
    if (this.one("select count(*) n from support_tickets where student_id = ? and status <> 'resolved'", this.me).n >= OPEN_TICKETS) fail('too_many_open');
    const s = this.one('select full_name, phone from students where id = ?', this.me);
    const id = crypto.randomUUID(), now = this.nowIso();
    this.db.run(`insert into support_tickets (id, student_id, name, contact, category, subject, status, created_at, updated_at) values (?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
      id, this.me, s.full_name, s.phone, a.category, subject, now, now);
    this.db.run('insert into support_messages (id, ticket_id, is_staff, sender, body, created_at) values (?, ?, 0, ?, ?, ?)', crypto.randomUUID(), id, 'student', body, now);
    return this.ticket_get(id);
  }
  ticket_reply(id: string, b: unknown) {
    const t = this.ticket(id), body = this.body(b);
    this.limit();
    const now = this.nowIso();
    this.db.run('insert into support_messages (id, ticket_id, is_staff, sender, body, created_at) values (?, ?, 0, ?, ?, ?)', crypto.randomUUID(), t.id, 'student', body, now);
    // رد الطالب على تذكرة محلولة بيفتحها تاني
    this.db.run(`update support_tickets set updated_at = ?, status = case when status = 'resolved' then 'open' else status end, resolved_at = case when status = 'resolved' then null else resolved_at end where id = ?`, now, t.id);
    return this.ticket_get(t.id);
  }
}

// ---------------------------------------------------------------- نداء من صفحة الطالب (الـ Worker والاختبارات بنفس الطريقة)
// المحتوى بيفتح بس من جلسة مربوطة بجهاز مسجّل ومش موقوف (جهاز واحد لكل طالب افتراضيًا).
// الدعم والحساب وتسجيل الجهاز نفسه من غيرها، عشان اللي وصل للحد يقدر يكلّم الدعم.
export const DEVICE_GATED = ['course_get', 'course_ok', 'file_key', 'video', 'quiz_get', 'quiz_submit', 'self_mark', 'playback_heartbeat'];
export function sessionGate(db: Db, nowIso: () => string, sessionHash: string): { me: string | null; device: string | null } {
  const me = new StudentAuth(db, nowIso).session(sessionHash);
  return { me, device: me ? new Security(db, nowIso).sessionDevice(me, sessionHash) : null };
}
export function runPortal(db: Db, nowIso: () => string, sessionHash: string, op: string, args: unknown[]) {
  const g = sessionGate(db, nowIso, sessionHash);
  if (!g.me) return { error: 'signed_out' };
  if (DEVICE_GATED.includes(op)) {
    if (!g.device) return { error: 'device_not_allowed' };
    // الفيديو من نفس الجهاز اللي الجلسة مربوطة بيه
    if (op === 'video' && (args[1] as any)?.device_id !== g.device) return { error: 'device_not_allowed' };
  }
  const data = (new Portal(db, nowIso, g.me) as any)[op](...args) ?? null;
  if (op === 'device_bind' && data?.status === 'ok') new Security(db, nowIso).linkSession(sessionHash, (args[0] as any).device_id);
  return { data };
}
