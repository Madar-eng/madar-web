// دخول الطلبة وشاشتهم (المرحلة 3، staging الأول):
// - الحساب بيعمله الأدمن من صفحة الطالب: إيميل + رابط لتعيين كلمة المرور صالح 7 أيام، والأدمن بيبعته للطالب بنفسه (مفيش إيميلات من هنا).
// - كلمة المرور PBKDF2-SHA256 (100,000 مرة) بتتحسب في الـ Worker، والقاعدة بتشوف الـ hash بس. التوكنات (الرابط والجلسة) متخزّنة كـ SHA-256 بس.
// - 5 محاولات غلط لنفس الإيميل في 15 دقيقة = قفل 15 دقيقة، و30 لنفس الـ IP = نفس الكلام.
// - شاشة الطالب: كل مادة لوحدها (الحضور والكويزات والأخطاء بالفصل)، من غير فلوس ولا أسعار.
import { BillingError, normalizePhone, type Db } from './billing.ts';

const fail = (code: string): never => { throw new BillingError(code); };
const isUuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const isHash = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
export const normEmail = (s: unknown) => String(s ?? '').trim().toLowerCase();
export const okEmail = (e: string) => e.length <= 254 && /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e);
export const PW_ITER = 100_000;
const SETUP_DAYS = 7, SESSION_DAYS = 30, WINDOW_MIN = 15, EMAIL_FAILS = 5, IP_FAILS = 30, SIGNUPS_PER_IP = 5;

export class StudentAuth {
  private db: Db; private nowIso: () => string;
  constructor(db: Db, nowIso: () => string) { this.db = db; this.nowIso = nowIso; }
  private one(sql: string, ...a: unknown[]) { return this.db.all(sql, ...a)[0]; }
  private later(ms: number) { return new Date(Date.parse(this.nowIso()) + ms).toISOString(); }

  // ---------------------------------------------------------------- الأدمن
  login_get(a: { p_student: string }) {
    if (!isUuid(a.p_student)) fail('not_found');
    const r = this.one('select * from student_logins where student_id = ?', a.p_student);
    const st = this.one('select is_active, full_name from students where id = ?', a.p_student);
    const del = this.one("select id, created_at from support_tickets where student_id = ? and category = 'account' and subject = 'طلب حذف الحساب' order by created_at desc limit 1", a.p_student);
    const extra = { is_active: !!st?.is_active, erased: st?.full_name === 'طالب محذوف', delete_requested_at: del?.created_at ?? null };
    if (!r) return { status: 'none', ...extra };
    const now = this.nowIso();
    return {
      email: r.email,
      status: r.pw_hash ? 'active' : (r.setup_expires > now ? 'invited' : 'expired'),
      setup_expires: r.setup_hash ? r.setup_expires : null,
      last_login_at: r.last_login_at,
      sessions: this.one('select count(*) n from student_sessions where student_id = ? and expires_at > ?', a.p_student, now).n,
      ...extra,
    };
  }
  // رابط جديد = كلمة المرور القديمة بتقف، والأجهزة اللي داخلة بتخرج
  login_invite(a: { p_student: string; p_email: string; p_setup_hash: string }) {
    const s = isUuid(a.p_student) && this.one('select id, is_active from students where id = ?', a.p_student);
    if (!s) fail('not_found');
    if (!s.is_active) fail('student_inactive');
    const email = normEmail(a.p_email);
    if (!okEmail(email)) fail('bad_email');
    if (!isHash(a.p_setup_hash)) fail('bad_token');
    if (this.one('select 1 from student_logins where email = ? and student_id <> ?', email, a.p_student)) fail('email_taken');
    const now = this.nowIso(), exp = this.later(SETUP_DAYS * 864e5);
    this.db.run(`insert into student_logins (student_id, email, setup_hash, setup_expires, created_at, updated_at) values (?, ?, ?, ?, ?, ?)
      on conflict (student_id) do update set email = excluded.email, pw_hash = null, pw_salt = null, pw_iter = null,
        setup_hash = excluded.setup_hash, setup_expires = excluded.setup_expires, updated_at = excluded.updated_at`,
      a.p_student, email, a.p_setup_hash, exp, now, now);
    this.db.run('delete from student_sessions where student_id = ?', a.p_student);
    return { email, setup_expires: exp };
  }
  login_disable(a: { p_student: string }) {
    if (!isUuid(a.p_student)) fail('not_found');
    this.db.run('delete from student_sessions where student_id = ?', a.p_student);
    this.db.run('delete from student_logins where student_id = ?', a.p_student);
    return null;
  }

  // حذف البيانات الشخصية لطالب طلب حذف حسابه (لازم يكون موقوف): الاسم والرقم والدخول والأجهزة والملاحظات والسجلات الأمنية.
  // الفواتير والحضور ونتائج الاختبارات بتفضل (للمحاسبة) لكن من غير اسم.
  erase(a: { p_student: string }) {
    const s = isUuid(a.p_student) && this.one('select is_active from students where id = ?', a.p_student);
    if (!s) fail('not_found');
    if (s.is_active) fail('student_active');
    const id = a.p_student;
    for (const t of ['student_sessions', 'student_logins', 'student_notes', 'student_devices', 'student_events', 'risk_signals', 'student_limits'])
      this.db.run(`delete from ${t} where student_id = ?`, id);
    this.db.run('update playback_log set ip = null where student_id = ?', id);
    this.db.run("update students set full_name = 'طالب محذوف', phone = null, university = null, notes = null, user_id = null where id = ?", id);
    this.db.run("update support_tickets set name = 'طالب محذوف', contact = null where student_id = ?", id);
    return null;
  }

  // ---------------------------------------------------------------- التسجيل الذاتي: طلبات الأدمن
  signup_list() {
    return this.db.all(`select id, full_name, phone, university, email, status, student_id, created_at, resolved_by, resolved_at from signup_requests
      where status = 'pending' or resolved_at > ? order by status = 'pending' desc, created_at desc`, this.later(-30 * 864e5));
  }
  // الموافقة: بيتعمل الطالب وحساب الدخول بكلمة المرور اللي اختارها، ويتضاف لمجموعة لو اتحددت
  signup_approve(a: { p_id: string; p_group?: string | null }, actor: string) {
    const r = isUuid(a.p_id) && this.one('select * from signup_requests where id = ?', a.p_id);
    if (!r) fail('not_found');
    if (r.status !== 'pending') fail('already_resolved');
    if (this.one('select 1 x from student_logins where email = ?', r.email)) fail('email_taken');
    const g = a.p_group ? this.one('select id, delivery from class_groups where id = ?', a.p_group) : null;
    if (a.p_group && !g) fail('group_not_found');
    const id = crypto.randomUUID(), now = this.nowIso();
    this.db.run('insert into students (id, full_name, phone, university, notes, is_active, created_at) values (?, ?, ?, ?, ?, 1, ?)',
      id, r.full_name, r.phone, r.university, 'تسجيل ذاتي', now);
    this.db.run('insert into student_logins (student_id, email, pw_hash, pw_salt, pw_iter, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)',
      id, r.email, r.pw_hash, r.pw_salt, r.pw_iter, now, now);
    if (g) this.db.run('insert into group_members (group_id, student_id, attend_mode, left_on) values (?, ?, ?, null)', g.id, id, g.delivery === 'video_only' ? 'video' : 'live');
    this.db.run("update signup_requests set status = 'approved', student_id = ?, resolved_by = ?, resolved_at = ? where id = ?", id, actor, now, r.id);
    this.db.run('insert into audit_log (at, actor, action, data) values (?, ?, ?, ?)', now, actor, 'signup_approve', JSON.stringify({ request: r.id, student: id, group: g?.id ?? null }));
    return { student_id: id };
  }
  signup_reject(a: { p_id: string }, actor: string) {
    const r = isUuid(a.p_id) && this.one('select id, status from signup_requests where id = ?', a.p_id);
    if (!r) fail('not_found');
    if (r.status !== 'pending') fail('already_resolved');
    const now = this.nowIso();
    this.db.run("update signup_requests set status = 'rejected', resolved_by = ?, resolved_at = ? where id = ?", actor, now, r.id);
    this.db.run('insert into audit_log (at, actor, action, data) values (?, ?, ?, ?)', now, actor, 'signup_reject', JSON.stringify({ request: r.id }));
    return null;
  }

  // ---------------------------------------------------------------- التسجيل الذاتي: الطالب (من الـ Worker)
  // 5 طلبات لنفس الـ IP في 15 دقيقة. الإيميل المستخدم أو اللي ليه طلب مستني بيرفض.
  signup(v: any, pw: { hash: string; salt: string; iter: number }, ip: string) {
    if (this.throttled('s:' + ip)) fail('locked');
    this.bump('s:' + ip, SIGNUPS_PER_IP);
    const name = String(v?.full_name ?? '').trim().replace(/\s+/g, ' ');
    if ([...name].length < 3 || [...name].length > 120) fail('bad_name');
    const phone = normalizePhone(v?.phone);
    if (!phone || !/^\+[1-9][0-9]{7,14}$/.test(phone)) fail('bad_phone');
    const uni = String(v?.university ?? '').trim() || null;
    if (uni && [...uni].length > 120) fail('bad_university');
    const email = normEmail(v?.email);
    if (!okEmail(email)) fail('bad_email');
    if (!/^[0-9a-f]{64}$/.test(pw.hash) || !/^[0-9a-f]{32}$/.test(pw.salt) || pw.iter !== PW_ITER) fail('bad_password');
    if (this.one('select 1 x from student_logins where email = ?', email)) fail('email_taken');
    if (this.one("select 1 x from signup_requests where email = ? and status = 'pending'", email)) fail('already_requested');
    const id = crypto.randomUUID(), now = this.nowIso();
    this.db.run('insert into signup_requests (id, full_name, phone, university, email, pw_hash, pw_salt, pw_iter, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, name, phone, uni, email, pw.hash, pw.salt, pw.iter, now);
    this.db.run('insert into audit_log (at, actor, action, data) values (?, ?, ?, ?)', now, 'signup', 'signup_request', JSON.stringify({ request: id }));
    return null;
  }
  // للدخول: لو مفيش حساب، بنشوف لو فيه طلب بالإيميل ده (آخر واحد)، عشان الطالب يعرف إنه مستني الموافقة
  signupCheck(email: string) {
    const r = this.one("select status, pw_hash, pw_salt, pw_iter from signup_requests where email = ? and status <> 'approved' order by created_at desc limit 1", normEmail(email));
    return r ? { status: r.status, hash: r.pw_hash, salt: r.pw_salt, iter: r.pw_iter } : null;
  }

  // ---------------------------------------------------------------- الطالب (من الـ Worker، من غير الأدمن)
  private throttled(key: string) {
    const t = this.one('select locked_until from auth_throttle where key = ?', key);
    return !!t?.locked_until && t.locked_until > this.nowIso();
  }
  private bump(key: string, max: number) {
    const now = this.nowIso(), t = this.one('select * from auth_throttle where key = ?', key);
    const fresh = !t || t.window_start < this.later(-WINDOW_MIN * 6e4);
    const fails = fresh ? 1 : t.fails + 1;
    this.db.run(`insert into auth_throttle (key, fails, window_start, locked_until) values (?, ?, ?, ?)
      on conflict (key) do update set fails = excluded.fails, window_start = excluded.window_start, locked_until = excluded.locked_until`,
      key, fails, fresh ? now : t.window_start, fails >= max ? this.later(WINDOW_MIN * 6e4) : null);
  }
  // بيرجّع بيانات الحساب للتحقق في الـ Worker، أو locked. الإيميل الغلط بيرجّع null (والـ Worker بيحسب PBKDF2 برضه عشان الوقت يبقى واحد).
  lookup(email: string, ip: string) {
    const e = normEmail(email);
    if (this.throttled('e:' + e) || this.throttled('i:' + ip)) return { locked: true };
    const r = this.one(`select l.student_id, l.pw_hash, l.pw_salt, l.pw_iter from student_logins l join students s on s.id = l.student_id
      where l.email = ? and s.is_active = 1 and l.pw_hash is not null`, e);
    return r ? { student_id: r.student_id, hash: r.pw_hash, salt: r.pw_salt, iter: r.pw_iter } : null;
  }
  loginFailed(email: string, ip: string) { this.bump('e:' + normEmail(email), EMAIL_FAILS); this.bump('i:' + ip, IP_FAILS); }
  loginOk(email: string, student: string, sessionHash: string) {
    if (!isHash(sessionHash)) fail('bad_token');
    const now = this.nowIso();
    this.db.run('delete from auth_throttle where key = ?', 'e:' + normEmail(email));
    this.db.run('delete from student_sessions where expires_at <= ?', now);
    this.db.run('insert into student_sessions (token_hash, student_id, created_at, expires_at, last_seen) values (?, ?, ?, ?, ?)', sessionHash, student, now, this.later(SESSION_DAYS * 864e5), now);
    this.db.run('update student_logins set last_login_at = ? where student_id = ?', now, student);
  }
  setupInfo(setupHash: string) {
    if (!isHash(setupHash)) return null;
    const r = this.one(`select l.student_id, l.email, s.full_name from student_logins l join students s on s.id = l.student_id
      where l.setup_hash = ? and l.setup_expires > ? and s.is_active = 1`, setupHash, this.nowIso());
    return r ? { student_id: r.student_id, email: r.email, full_name: r.full_name } : null;
  }
  setupFinish(setupHash: string, pw: { hash: string; salt: string; iter: number }, sessionHash: string) {
    const info = this.setupInfo(setupHash);
    if (!info) fail('bad_token');
    this.setPassword(info!.student_id, pw, 'student_password_set');
    this.loginOk(info!.email, info!.student_id, sessionHash);
    return info;
  }
  private setPassword(student: string, pw: { hash: string; salt: string; iter: number }, action: string) {
    if (!/^[0-9a-f]{64}$/.test(pw.hash) || !/^[0-9a-f]{32}$/.test(pw.salt) || pw.iter !== PW_ITER) fail('bad_password');
    const now = this.nowIso();
    this.db.run(`update student_logins set pw_hash = ?, pw_salt = ?, pw_iter = ?, setup_hash = null, setup_expires = null, updated_at = ? where student_id = ?`,
      pw.hash, pw.salt, pw.iter, now, student);
    this.db.run('delete from student_sessions where student_id = ?', student);
    this.db.run('insert into audit_log (at, actor, action, data) values (?, ?, ?, ?)', now, 'student:' + student, action, '{}');
  }
  creds(student: string) {
    const r = this.one('select email, pw_hash, pw_salt, pw_iter from student_logins where student_id = ?', student);
    return r && r.pw_hash ? { email: r.email, hash: r.pw_hash, salt: r.pw_salt, iter: r.pw_iter } : null;
  }
  changePassword(student: string, pw: { hash: string; salt: string; iter: number }, sessionHash: string) {
    const c = this.creds(student);
    if (!c) fail('not_found');
    this.setPassword(student, pw, 'student_password_change');
    this.loginOk(c!.email, student, sessionHash);
  }
  // الجلسة من الكوكي (SHA-256 بتاعها). last_seen بيتحدّث مرة كل ساعة بالكتير.
  session(sessionHash: string): string | null {
    if (!isHash(sessionHash)) return null;
    const now = this.nowIso();
    const r = this.one(`select x.student_id, x.last_seen from student_sessions x join students s on s.id = x.student_id
      join student_logins l on l.student_id = x.student_id where x.token_hash = ? and x.expires_at > ? and s.is_active = 1`, sessionHash, now);
    if (!r) return null;
    if (r.last_seen < this.later(-3600e3)) this.db.run('update student_sessions set last_seen = ? where token_hash = ?', now, sessionHash);
    return r.student_id;
  }
  me(sessionHash: string) { const id = this.session(sessionHash); return id ? this.dashboard(id) : null; }
  logout(sessionHash: string) { if (isHash(sessionHash)) this.db.run('delete from student_sessions where token_hash = ?', sessionHash); }

  // ---------------------------------------------------------------- شاشة الطالب: كل مادة لوحدها
  dashboard(student: string) {
    const s = this.one('select id, full_name from students where id = ?', student);
    if (!s) fail('not_found');
    const login = this.one('select email from student_logins where student_id = ?', student);
    // المواد: من المجموعات اللي هو فيها (لو المجموعة مربوطة بمادة) + أي مادة ليه فيها كويز
    const courses = this.db.all(`select c.id, c.code, c.title from courses c where c.deleted_at is null and c.id in (
        select g.course_id from group_members m join class_groups g on g.id = m.group_id where m.student_id = ? and g.course_id is not null
        union select course_id from quiz_attempts where student_id = ?)
      order by c.sort, c.code`, student, student);
    const out = courses.map(c => {
      const groups = this.db.all(`select g.title, m.left_on from group_members m join class_groups g on g.id = m.group_id
        where m.student_id = ? and g.course_id = ? order by g.title`, student, c.id);
      const att = this.one(`select count(*) total, sum(a.mode = 'live') live, sum(a.mode = 'video') video, sum(a.mode = 'absent') absent, sum(case when a.mode <> 'absent' then a.hours else 0 end) hours
        from session_attendance a join class_sessions x on x.id = a.session_id join class_groups g on g.id = x.group_id
        where a.student_id = ? and x.cancelled_at is null and coalesce(x.course_id, g.course_id) = ?`, student, c.id);
      const quizzes = this.db.all(`select z.title, t.kind, t.score, t.total_points, t.percent, t.passed, t.submitted_at
        from quiz_attempts t join quizzes z on z.id = t.quiz_id where t.student_id = ? and t.course_id = ? order by t.submitted_at`, student, c.id);
      const chapters = this.db.all(`select qq.chapter_no, count(*) answered, sum(w.is_correct = 0) wrong
        from quiz_answers w join quiz_questions qq on qq.id = w.question_id
        where w.student_id = ? and w.course_id = ? group by qq.chapter_no order by qq.chapter_no is null, qq.chapter_no`, student, c.id);
      const sum = this.one('select round(avg(percent), 1) avg, max(percent) best from quiz_attempts where student_id = ? and course_id = ?', student, c.id);
      return {
        id: c.id, code: c.code, title: c.title,
        groups: groups.map(g => ({ title: g.title, left: !!g.left_on })),
        attendance: { total: att.total ?? 0, live: att.live ?? 0, video: att.video ?? 0, absent: att.absent ?? 0, hours: att.hours ?? 0 },
        quizzes: quizzes.map(q => ({ title: q.title, kind: q.kind, score: q.score, total: q.total_points, percent: q.percent, passed: !!q.passed, at: q.submitted_at })),
        avg_percent: sum.avg ?? null,   // نفس حساب اللوحة (student_quizzes)
        best_percent: sum.best ?? null,
        chapters: chapters.map(r => ({ chapter_no: r.chapter_no, answered: r.answered, wrong: r.wrong ?? 0 })),
      };
    });
    return { student: { full_name: s.full_name, email: login?.email ?? null }, courses: out };
  }
}
