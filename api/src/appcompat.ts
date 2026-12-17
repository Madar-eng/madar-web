// التطبيق الحالي على Cloudflare (المرحلة 3): نفس دوال Supabase اللي شاشات التطبيق بتستخدمها، بنفس شكل الرد بالظبط،
// عشان الشاشات القديمة (الرئيسية، والمادة، والامتحان، وأخطائي، والمراجعة، والملاحظات، والدعم) تشتغل زي ما هي.
// المرجع: backend/001 و008 و011 و013 (get_home، get_course_outline، start_quiz، _finalize_attempt، answer_review، ...).
// قرار أحمد 16 ديسمبر: «كل التعديلات القديمة المفروض تفضل تنزل موجودة».
import { BillingError } from './billing.ts';
import { Portal, SUPPORT_CATEGORIES, sessionGate } from './portal.ts';
import type { Db } from './billing.ts';

const fail = (code: string): never => { throw new BillingError(code); };
const isUuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const j = (s: unknown) => { try { return s == null ? null : JSON.parse(String(s)); } catch { return null; } };
const REVIEW_DAYS = [1, 3, 7, 14, 30];

// السؤال بالشكل اللي التطبيق بيفهمه: اختيارات + رقم الصح. الصح والغلط = True/False. الأنواع التانية لسه (null).
export function appQuestion(q: any): { options: string[]; correct: number } | null {
  if (q.type === 'mcq') {
    const o = j(q.options), a = j(q.answer);
    return Array.isArray(o) && Number.isInteger(a) && a >= 0 && a < o.length ? { options: o.map(String), correct: a } : null;
  }
  if (q.type === 'tf') return { options: ['True', 'False'], correct: j(q.answer) === true ? 0 : 1 };
  return null;
}
const topicOf = (q: any) => (q.chapter_no ? `Chapter ${q.chapter_no}` : null);
const img = (q: any, explain: boolean, explainImage = false) => explain
  ? { has_image: !!q.image_key, image_alt: null, has_explain_image: explainImage, explain_image_alt: null }
  : { has_image: !!q.image_key, image_alt: null };

export const COMPAT_OPS = [
  'get_home', 'get_course_outline', 'get_weak_topics', 'get_my_mistakes', 'get_review_today', 'answer_review',
  'start_quiz', 'save_quiz_progress', 'submit_attempt', 'get_attempt_review', 'save_progress', 'get_app_config',
  'get_watermark_info', 'needs_terms', 'accept_terms', 'my_active_freezes', 'open_ticket', 'reply_ticket', 'mark_ticket_seen',
  'update_my_phone', 'phone_available', 'question_image_key', 'self_mark_answer', 'delete_my_account',
  // قراية الجداول اللي التطبيق كان بيقراها مباشرة
  't_courses', 't_lessons', 't_lesson', 't_lesson_files', 't_file', 't_progress', 't_quizzes', 't_quiz', 't_attempts', 't_profile',
  't_tickets', 't_ticket', 't_messages', 't_notes', 'notes_add', 'notes_update', 'notes_delete', 't_faq', 't_announcements', 't_meetings',
];

export class AppCompat extends Portal {
  private localDay(offsetDays = 0) { return new Date(Date.parse(this.nowIso()) + 3 * 3600e3 - offsetDays * 864e5).toISOString().slice(0, 10); }
  private topicRow(id: unknown) { return isUuid(id) ? this.one('select * from topics where id = ?', id) : undefined; }
  private okTopic(id: unknown) { const t = this.topicRow(id); return t && this.topicOk(t) ? t : undefined; }
  private quizOk(id: string) { try { this.quiz(id); return true; } catch { return false; } }

  // ---------------------------------------------------------------- الرئيسية
  get_home() {
    const courses = this.myCourses();
    const prog = this.db.all(`select p.*, t.title, t.title_ar, t.course_id from topic_progress p join topics t on t.id = p.topic_id
      where p.student_id = ? and p.completed = 0 order by p.updated_at desc`, this.me);
    const c = prog.find(p => this.okTopic(p.topic_id));
    const cont = c ? {
      lesson_id: c.topic_id, course_id: c.course_id, title_ar: c.title_ar, title_en: c.title,
      position_seconds: c.position_seconds, duration_seconds: c.duration_seconds,
      remaining_seconds: c.duration_seconds == null ? null : Math.max(0, c.duration_seconds - c.position_seconds),
    } : null;
    const list = courses.map(cid => {
      const cr = this.one('select id, code, title, title_ar, sort from courses where id = ?', cid);
      const ts = this.db.all('select * from topics where course_id = ? and deleted_at is null and published = 1', cid).filter(t => this.topicOk(t));
      const done = ts.filter(t => this.one('select 1 x from topic_progress where student_id = ? and topic_id = ? and completed = 1', this.me, t.id)).length;
      return { course_id: cr.id, code: cr.code, title_ar: cr.title_ar, title_en: cr.title, cover_url: null, lessons_total: ts.length, lessons_done: done,
        percent: ts.length ? Math.round((100 * done) / ts.length) : 0, _sort: cr.sort };
    }).filter(x => x.lessons_total > 0).sort((a, b) => a._sort - b._sort).map(({ _sort, ...x }) => x);
    const due = this.db.all(`select r.question_id, q.quiz_id from review_state r join quiz_questions q on q.id = r.question_id
      where r.student_id = ? and r.next_review_at <= ?`, this.me, this.nowIso()).filter(r => this.quizOk(r.quiz_id)).length;
    let streak = 0, day = 0;
    const has = (d: number) => !!this.one('select 1 x from study_days where student_id = ? and day = ?', this.me, this.localDay(d));
    if (!has(0)) day = 1;
    while (streak < 400 && has(day)) { streak++; day++; }
    const week = this.one('select coalesce(sum(seconds), 0) s from study_days where student_id = ? and day > ?', this.me, this.localDay(7)).s;
    let next: any = null;
    if (due > 0) next = { type: 'review', count: due };
    else if (cont) next = { type: 'continue', lesson_id: cont.lesson_id };
    else {
      for (const cid of courses) {
        const t = this.db.all('select * from topics where course_id = ? and deleted_at is null and published = 1 order by sort, created_at', cid)
          .find(t => this.topicOk(t) && !this.one('select 1 x from topic_progress where student_id = ? and topic_id = ? and completed = 1', this.me, t.id));
        if (t) { next = { type: 'start', lesson_id: t.id }; break; }
      }
    }
    return { continue: cont, courses: list, weak_topics: this.get_weak_topics({ p_limit: 3 }), review_due: due, streak_days: streak, week_seconds: week,
      next_action: next, needs_terms: false, needs_onboarding: false };
  }

  // ---------------------------------------------------------------- هيكل المادة
  private topicOut(t: any) {
    return { id: t.id, title_ar: t.title_ar, title_en: t.title, duration_seconds: t.duration_seconds, free_preview: false,
      has_video: !!t.video_provider, locked: false, related: [], reviewed_in: [] };
  }
  get_course_outline(a: { p_course: string }) {
    let cid: string;
    try { cid = this.course(a?.p_course); } catch { return null; }
    const c = this.one('select * from courses where id = ?', cid);
    const g = this.myGroups();
    const ts = this.db.all('select * from topics where course_id = ? and deleted_at is null and published = 1 order by sort, created_at', cid).filter(t => this.topicOk(t));
    const files = this.db.all('select * from content_files where course_id = ? and deleted_at is null order by sort, created_at', cid);
    const fileOut = (f: any) => ({ id: f.id, kind: 'pdf', title_ar: null, title_en: f.title, access: 'enrolled', exam_type: null, year: null, term: null, locked: false });
    return {
      course: { id: c.id, code: c.code, title_ar: c.title_ar, title_en: c.title, description_ar: null, description_en: c.description, instructor: c.instructor, cover_url: null, full_access: true },
      chapters: this.db.all('select * from chapters where course_id = ? and deleted_at is null order by sort, created_at', cid).map(h => ({
        id: h.id, title_ar: h.title_ar, title_en: h.title, description_ar: null, description_en: null, locked: false,
        files: files.filter(f => f.chapter_id === h.id && !f.topic_id).map(fileOut),
        topics: ts.filter(t => t.chapter_id === h.id && !t.group_id).map(t => this.topicOut(t)),
      })),
      // تسجيلات المجموعة (من غير فصل)
      no_chapter: ts.filter(t => t.group_id && g.includes(t.group_id)).map(t => this.topicOut(t)),
    };
  }
  t_courses() {
    return this.myCourses().map(id => this.one('select id, code, title, title_ar, instructor, description, sort from courses where id = ?', id))
      .sort((a, b) => a.sort - b.sort).map(c => ({ id: c.id, code: c.code, title_en: c.title, title_ar: c.title_ar, instructor: c.instructor, cover_url: null, short_description: c.description }));
  }
  t_lessons(a: { course: string }) {
    const cid = this.course(a?.course);
    return this.db.all('select * from topics where course_id = ? and deleted_at is null and published = 1 order by sort, created_at', cid).filter(t => this.topicOk(t))
      .map(t => ({ id: t.id, title_en: t.title, title_ar: t.title_ar, duration_seconds: t.duration_seconds, video_source: t.video_provider }));
  }
  t_lesson(a: { id: string }) {
    const t = this.okTopic(a?.id);
    return t ? { id: t.id, course_id: t.course_id, title_ar: t.title_ar, title_en: t.title } : null;
  }
  // ملفات المواضيع (lesson_id) أو ملفات فصول معيّنة (chapters)
  t_lesson_files(a: { chapters?: string[] }) {
    const out: any[] = [];
    for (const cid of this.myCourses()) {
      for (const f of this.db.all('select * from content_files where course_id = ? and deleted_at is null order by sort, created_at', cid)) {
        if (a?.chapters) { if (!f.topic_id && f.chapter_id && a.chapters.includes(f.chapter_id)) out.push({ id: f.id, chapter_id: f.chapter_id, kind: 'pdf', title_en: f.title, title_ar: null, storage_path: '' }); continue; }
        if (f.topic_id && this.okTopic(f.topic_id)) out.push({ id: f.id, lesson_id: f.topic_id, kind: 'pdf', title_en: f.title, title_ar: null, storage_path: '' });
      }
    }
    return out;
  }
  t_file(a: { id: string }) {
    try { this.file_key(a?.id); } catch { return null; }
    const f = this.one('select * from content_files where id = ?', a.id);
    return { id: f.id, lesson_id: f.topic_id, title_ar: null, title_en: f.title, storage_path: '' };
  }

  // ---------------------------------------------------------------- التقدّم
  save_progress(a: { p_lesson: string; p_position: number; p_duration?: number | null; p_watched_delta?: number }) {
    const t = this.okTopic(a?.p_lesson);
    if (!t) fail('no_access');
    const delta = Math.max(0, Math.min(Math.round(Number(a.p_watched_delta) || 0), 120));
    const pos = Math.max(0, Math.round(Number(a.p_position) || 0));
    const dur = Number.isFinite(Number(a.p_duration)) && Number(a.p_duration) > 0 ? Math.round(Number(a.p_duration)) : null;
    const prev = this.one('select * from topic_progress where student_id = ? and topic_id = ?', this.me, t.id);
    const done = !!prev?.completed || (dur != null && pos >= dur * 0.9);
    const now = this.nowIso();
    this.db.run(`insert into topic_progress (student_id, topic_id, position_seconds, duration_seconds, watched_seconds, completed, completed_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?)
      on conflict (student_id, topic_id) do update set position_seconds = excluded.position_seconds, duration_seconds = coalesce(excluded.duration_seconds, topic_progress.duration_seconds),
        watched_seconds = topic_progress.watched_seconds + ?, completed = max(topic_progress.completed, excluded.completed),
        completed_at = coalesce(topic_progress.completed_at, excluded.completed_at), updated_at = excluded.updated_at`,
      this.me, t.id, pos, dur, delta, done ? 1 : 0, done ? now : null, now, delta);
    if (delta > 0) this.db.run('insert into study_days (student_id, day, seconds) values (?, ?, ?) on conflict (student_id, day) do update set seconds = study_days.seconds + excluded.seconds',
      this.me, this.localDay(), delta);
    return { completed: done, position: pos };
  }
  t_progress(a: { lesson: string }) {
    const p = this.one('select position_seconds, duration_seconds, completed from topic_progress where student_id = ? and topic_id = ?', this.me, String(a?.lesson ?? ''));
    return p ? { ...p, completed: !!p.completed } : null;
  }

  // ---------------------------------------------------------------- الامتحانات
  t_quizzes() {
    return this.myCourses().flatMap(cid => this.quizzes(cid)).map(z => ({ id: z.id, title: z.title, description: null }));
  }
  t_quiz(a: { id: string }) {
    if (!this.quizOk(a?.id)) return null;
    const z = this.one('select time_limit_minutes, max_attempts, pass_percent from quizzes where id = ?', a.id);
    return z;
  }
  t_attempts(a: { quiz: string }) {
    const done = this.db.all("select 'submitted' status from quiz_attempts where student_id = ? and quiz_id = ? and kind = 'app'", this.me, String(a?.quiz ?? ''));
    const open = this.db.all("select status from app_attempts where student_id = ? and quiz_id = ? and status = 'in_progress'", this.me, String(a?.quiz ?? ''));
    return [...done, ...open];
  }
  private attemptPayload(at: any, resumed: boolean) {
    const s = j(at.snapshot) as any[];
    const qrow = (id: string) => this.one('select image_key from quiz_questions where id = ?', id) ?? {};
    return {
      attempt_id: at.id, quiz_id: at.quiz_id, resumed, expires_at: at.expires_at,
      remaining_seconds: at.expires_at ? Math.max(0, Math.round((Date.parse(at.expires_at) - Date.parse(this.nowIso())) / 1000)) : null,
      draft: j(at.draft) ?? {},
      questions: s.map(e => ({ id: e.id, type: e.type ?? 'mcq', question_text: e.text, options: e.options, option_images: e.option_images ?? [], unit: e.unit ?? null,
        length: e.length ?? null, points: e.points, topic: e.topic, ...img(qrow(e.id), false) })),
    };
  }
  start_quiz(a: { p_quiz: string }) {
    if (!this.quizOk(a?.p_quiz)) fail('quiz_unavailable');
    const z = this.one('select * from quizzes where id = ?', a.p_quiz);
    const open = this.one("select * from app_attempts where quiz_id = ? and student_id = ? and status = 'in_progress' order by started_at desc limit 1", z.id, this.me);
    if (open) {
      if (open.expires_at && Date.parse(open.expires_at) < Date.parse(this.nowIso())) return { expired: true, result: this.finalize(open, j(open.draft) ?? {}, 'expired') };
      return this.attemptPayload(open, true);
    }
    const qs = this.db.all('select * from quiz_questions where quiz_id = ? order by sort', z.id).map(q => ({ q, a: appQuestion(q) }))
      .filter(x => x.a || x.q.type === 'numeric' || x.q.type === 'essay');
    if (!qs.length) fail('quiz_empty');
    if (z.max_attempts) {
      const used = this.one("select count(*) n from quiz_attempts where quiz_id = ? and student_id = ? and kind = 'app'", z.id, this.me).n;
      if (used >= z.max_attempts) fail('max_attempts_reached');
    }
    const shuffle = <T>(x: T[]) => { const r = [...x]; for (let i = r.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [r[i], r[k]] = [r[k], r[i]]; } return r; };
    const order = z.shuffle ? shuffle(qs) : qs;
    const snap = order.map(({ q, a: x }) => {
      const m = this.qmeta(q);
      const base = { id: q.id, type: q.type, text: q.text, points: q.points, topic: topicOf(q), difficulty: q.difficulty, explanation: q.explain,
        explanation_ar: null, explain_lesson_id: null, explain_seconds: null, unit: q.unit, length: m.length };
      if (!x) return { ...base, options: [], option_images: [], correct_pos: null, answer: j(q.answer), tolerance: q.type === 'numeric' ? m.tolerance ?? 5 : null, order: [] };
      const idx = x.options.map((_, i) => i);
      const pos = z.shuffle && q.type === 'mcq' ? shuffle(idx) : idx;
      return { ...base, options: pos.map(i => x.options[i]), option_images: pos.map(i => m.option_images[i] ?? null), correct_pos: pos.indexOf(x.correct), order: pos };
    });
    const now = this.nowIso(), id = crypto.randomUUID();
    const exp = z.time_limit_minutes ? new Date(Date.parse(now) + z.time_limit_minutes * 60e3).toISOString() : null;
    this.db.run(`insert into app_attempts (id, quiz_id, student_id, status, started_at, expires_at, draft, snapshot) values (?, ?, ?, 'in_progress', ?, ?, '{}', ?)`,
      id, z.id, this.me, now, exp, JSON.stringify(snap));
    return this.attemptPayload(this.one('select * from app_attempts where id = ?', id), false);
  }
  private myAttempt(id: unknown) {
    const at = isUuid(id) && this.one('select * from app_attempts where id = ? and student_id = ?', id, this.me);
    if (!at) fail('attempt_unavailable');
    return at;
  }
  // التصحيح: نفس _finalize_attempt. بيكتب المحاولة في quiz_attempts بنفس الرقم (اللوحة وصفحة الويب بيشوفوها)، والغلط بيدخل المراجعة
  private finalize(at: any, answers: Record<string, unknown>, status: 'submitted' | 'expired') {
    if (at.status !== 'in_progress') fail('already_submitted');
    const z = this.one('select * from quizzes where id = ?', at.quiz_id);
    const snap = j(at.snapshot) as any[];
    const now = this.nowIso();
    let score = 0, total = 0;
    const results = snap.map(e => {
      total += e.points;
      const v = answers?.[e.id];
      // اختيار (رقم مكانه في الترتيب اللي اتعرض)، أو رقم للرقمي، أو نص للمكتوب
      if (e.type === 'numeric' || e.type === 'essay') {
        const given = v === undefined || v === null || v === '' ? null : e.type === 'numeric' ? Number(String(v).replace(',', '.')) : String(v);
        const g = this.grade({ type: e.type, answer: JSON.stringify(e.answer), bank_id: this.one('select bank_id from quiz_questions where id = ?', e.id)?.bank_id }, given);
        if (g.ok) score += e.points;
        return { e, sel: null, given, ok: g.ok, pending: g.pending };
      }
      const sel = Number.isInteger(v) ? (v as number) : null;
      const ok = sel !== null && sel === e.correct_pos;
      if (ok) score += e.points;
      return { e, sel, given: sel, ok, pending: false };
    });
    const percent = total ? Math.round((score / total) * 10000) / 100 : 0;
    const passed = percent >= z.pass_percent;
    const group = z.group_id ?? this.one(`select m.group_id from group_members m join class_groups g on g.id = m.group_id
      where m.student_id = ? and g.course_id = ? order by m.left_on is null desc limit 1`, this.me, z.course_id)?.group_id ?? null;
    this.db.run(`insert into quiz_attempts (id, quiz_id, course_id, student_id, group_id, kind, score, total_points, percent, passed, submitted_at, entered_by)
      values (?, ?, ?, ?, ?, 'app', ?, ?, ?, ?, ?, 'student')`, at.id, z.id, z.course_id, this.me, group, score, total, percent, passed ? 1 : 0, now);
    for (const r of results) {
      if (!this.one('select 1 x from quiz_questions where id = ?', r.e.id)) continue;
      const q = this.one('select type from quiz_questions where id = ?', r.e.id);
      const orig = r.sel === null ? null : r.e.order?.[r.sel] ?? r.sel;
      const response = q.type === 'numeric' || q.type === 'essay' ? (r.given === null ? null : this.response(q, r.given))
        : orig === null ? null : JSON.stringify(q.type === 'tf' ? orig === 0 : orig);
      this.db.run('insert or ignore into quiz_answers (attempt_id, question_id, course_id, student_id, points_awarded, is_correct, response) values (?, ?, ?, ?, ?, ?, ?)',
        at.id, r.e.id, z.course_id, this.me, r.ok ? r.e.points : 0, r.ok ? 1 : 0, response);
      if (!r.ok && !r.pending && r.e.type !== 'numeric' && r.e.type !== 'essay') this.db.run(`insert into review_state (student_id, question_id, box, next_review_at, attempts, last_result, updated_at) values (?, ?, 1, ?, 0, 0, ?)
        on conflict (student_id, question_id) do update set box = 1, next_review_at = excluded.next_review_at, last_result = 0, updated_at = excluded.updated_at`, this.me, r.e.id, now, now);
    }
    this.db.run('update app_attempts set status = ?, submitted_at = ?, draft = ? where id = ?', status, now, JSON.stringify(answers ?? {}), at.id);
    this.sec.event(this.me, 'exam_submitted', { percent, status }, null, z.id);
    return {
      attempt_id: at.id, score, total_points: total, percent, passed, status,
      results: results.map(r => ({ id: r.e.id, type: r.e.type ?? 'mcq', selected: r.sel, given: r.given, correct_option: r.e.correct_pos, answer: r.e.answer ?? null,
        unit: r.e.unit ?? null, tolerance: r.e.tolerance ?? null, is_correct: r.ok, pending: r.pending, explanation: r.e.explanation,
        explanation_ar: null, explain_lesson_id: null, explain_seconds: null, explain_image: this.qmeta({ bank_id: this.one('select bank_id from quiz_questions where id = ?', r.e.id)?.bank_id }).explain_image })),
    };
  }
  save_quiz_progress(a: { p_attempt: string; p_answers: Record<string, unknown>; p_background_delta?: number }) {
    const at = this.myAttempt(a?.p_attempt);
    if (at.status !== 'in_progress') fail('attempt_unavailable');
    if (at.expires_at && Date.parse(at.expires_at) < Date.parse(this.nowIso())) return { expired: true, result: this.finalize(at, j(at.draft) ?? {}, 'expired') };
    const delta = Math.max(0, Math.min(Math.round(Number(a.p_background_delta) || 0), 20));
    const ans = a.p_answers && typeof a.p_answers === 'object' && !Array.isArray(a.p_answers) ? a.p_answers : {};
    this.db.run('update app_attempts set draft = ?, background_count = background_count + ? where id = ?', JSON.stringify(ans), delta, at.id);
    if (delta > 0) {
      this.sec.event(this.me, 'exam_background', { count: delta }, null, at.quiz_id);
      if (this.sec.policy('exam_background_action') === 'lock') return { locked: true, result: this.finalize({ ...at, draft: JSON.stringify(ans) }, ans, 'submitted') };
    }
    return { saved: true, remaining_seconds: at.expires_at ? Math.max(0, Math.round((Date.parse(at.expires_at) - Date.parse(this.nowIso())) / 1000)) : null };
  }
  submit_attempt(a: { p_attempt: string; p_answers: Record<string, unknown> }) {
    const at = this.myAttempt(a?.p_attempt);
    if (at.status !== 'in_progress') fail('already_submitted');
    if (at.expires_at && Date.parse(at.expires_at) + 30e3 < Date.parse(this.nowIso())) return this.finalize(at, j(at.draft) ?? {}, 'expired');
    return this.finalize(at, a.p_answers && typeof a.p_answers === 'object' ? a.p_answers : {}, 'submitted');
  }
  // المكتوب: الطالب بيقيّم نفسه بعد ما يشوف الإجابة النموذجية
  self_mark_answer(a: { p_attempt: string; p_question: string; p_correct: boolean }) {
    return this.self_mark(a?.p_attempt, a?.p_question, a?.p_correct === true);
  }
  get_attempt_review(a: { p_attempt: string }) {
    const at = this.myAttempt(a?.p_attempt);
    if (at.status === 'in_progress') fail('attempt_unavailable');
    const t = this.one('select percent, passed from quiz_attempts where id = ?', at.id) ?? { percent: 0, passed: 0 };
    const d = j(at.draft) ?? {};
    return {
      attempt_id: at.id, percent: t.percent, passed: !!t.passed, status: at.status,
      questions: (j(at.snapshot) as any[]).map(e => ({
        id: e.id, type: e.type ?? 'mcq', question_text: e.text, options: e.options, option_images: e.option_images ?? [], unit: e.unit ?? null,
        given: e.type === 'numeric' || e.type === 'essay' ? d[e.id] ?? null : undefined, answer: e.answer ?? null, tolerance: e.tolerance ?? null,
        ...(() => {
          const w = this.one('select response, is_correct from quiz_answers where attempt_id = ? and question_id = ?', at.id, e.id);
          return { is_correct: !!w?.is_correct, self_mark: e.type === 'essay' ? (j(w?.response)?.m ?? null) : undefined };
        })(),
        selected: Number.isInteger(d[e.id]) ? d[e.id] : null, correct_option: e.correct_pos,
        explanation: e.explanation, explanation_ar: null, topic: e.topic, explain_lesson_id: null, explain_seconds: null,
        ...(() => { const r = this.one('select image_key, bank_id from quiz_questions where id = ?', e.id) ?? {}; return img(r, true, !!this.qmeta(r).explain_image); })(),
      })),
    };
  }

  // ---------------------------------------------------------------- أخطائي والمراجعة
  private mistakeOut(q: any) {
    const x = appQuestion(q);
    return x ? { question_id: q.id, question_text: q.text, options: x.options, correct_option: x.correct, explanation: q.explain, explanation_ar: null,
      topic: topicOf(q), explain_lesson_id: null, explain_seconds: null, ...img(q, true) } : null;
  }
  get_my_mistakes(a: { p_limit?: number }) {
    const lim = Math.max(1, Math.min(Number(a?.p_limit) || 50, 100));
    const ok = new Set(this.myCourses());
    return this.db.all(`select q.*, max(t.submitted_at) last_wrong_at, count(*) wrong_times from quiz_answers w
        join quiz_attempts t on t.id = w.attempt_id join quiz_questions q on q.id = w.question_id
      where w.student_id = ? and w.is_correct = 0 group by q.id order by max(t.submitted_at) desc`, this.me)
      .filter(q => ok.has(q.course_id)).map(q => { const m = this.mistakeOut(q); return m && { ...m, last_wrong_at: q.last_wrong_at, wrong_times: q.wrong_times }; })
      .filter(Boolean).slice(0, lim);
  }
  get_review_today(a: { p_limit?: number }) {
    const lim = Math.max(1, Math.min(Number(a?.p_limit) || 10, 30));
    return this.db.all(`select q.*, r.box from review_state r join quiz_questions q on q.id = r.question_id
      where r.student_id = ? and r.next_review_at <= ? order by r.next_review_at`, this.me, this.nowIso())
      .filter(q => this.quizOk(q.quiz_id)).map(q => { const x = appQuestion(q); return x && { question_id: q.id, question_text: q.text, options: x.options, topic: topicOf(q), box: q.box, ...img(q, false) }; })
      .filter(Boolean).slice(0, lim);
  }
  answer_review(a: { p_question: string; p_selected: number }) {
    const rs = this.one('select * from review_state where student_id = ? and question_id = ?', this.me, String(a?.p_question ?? ''));
    if (!rs || (rs.next_review_at && rs.next_review_at > this.nowIso())) fail('not_in_review');
    const q = this.one('select * from quiz_questions where id = ?', rs.question_id);
    if (!q || !this.quizOk(q.quiz_id)) fail('quiz_unavailable');
    const x = appQuestion(q);
    const ok = !!x && a.p_selected === x.correct;
    const now = this.nowIso();
    if (ok) {
      const nb = rs.box + 1;
      if (nb > 5) this.db.run('delete from review_state where student_id = ? and question_id = ?', this.me, q.id);
      else this.db.run('update review_state set box = ?, next_review_at = ?, attempts = attempts + 1, last_result = 1, updated_at = ? where student_id = ? and question_id = ?',
        nb, new Date(Date.parse(now) + REVIEW_DAYS[nb - 1] * 864e5).toISOString(), now, this.me, q.id);
    } else {
      this.db.run('update review_state set box = 1, next_review_at = ?, attempts = attempts + 1, last_result = 0, updated_at = ? where student_id = ? and question_id = ?',
        new Date(Date.parse(now) + 864e5).toISOString(), now, this.me, q.id);
    }
    this.sec.event(this.me, 'review_done', { correct: ok }, null, q.id);
    return { correct: ok, correct_option: x?.correct ?? 0, explanation: q.explain, explanation_ar: null, explain_lesson_id: null, explain_seconds: null, ...img(q, true) };
  }
  get_weak_topics(a: { p_course?: string | null; p_limit?: number }) {
    const lim = Math.max(1, Math.min(Number(a?.p_limit) || 5, 20));
    const ok = new Set(this.myCourses());
    return this.db.all(`select w.course_id, q.chapter_no, count(*) answered, sum(w.is_correct) correct from quiz_answers w join quiz_questions q on q.id = w.question_id
      where w.student_id = ? and (? is null or w.course_id = ?) group by w.course_id, q.chapter_no having count(*) >= 2`, this.me, a?.p_course ?? null, a?.p_course ?? null)
      .filter(r => ok.has(r.course_id))
      .map(r => ({ topic: topicOf(r) ?? 'General', answered: r.answered, correct: r.correct ?? 0, percent: Math.round((100 * (r.correct ?? 0)) / r.answered) }))
      .sort((x, y) => x.percent - y.percent || y.answered - x.answered).slice(0, lim);
  }

  // ---------------------------------------------------------------- الملاحظات
  private noteOut(n: any) { return { id: n.id, lesson_id: n.topic_id, kind: n.kind, position_seconds: n.position_seconds, page: n.page, file_id: n.file_id, body: n.body, created_at: n.created_at, updated_at: n.updated_at }; }
  t_notes(a: { lesson: string }) {
    return this.db.all('select * from student_notes where student_id = ? and topic_id = ? order by created_at', this.me, String(a?.lesson ?? '')).map(n => this.noteOut(n));
  }
  notes_add(a: { lesson_id: string; kind: string; position_seconds?: number; page?: number; file_id?: string; body: string }) {
    const t = this.okTopic(a?.lesson_id);
    if (!t) fail('no_access');
    const body = String(a.body ?? '').trim();
    if (!body || body.length > 5000) fail('bad_body');
    if (this.one('select count(*) n from student_notes where student_id = ?', this.me).n >= 2000) fail('too_many');
    const kind = a.kind === 'pdf' ? 'pdf' : 'video';
    const id = crypto.randomUUID(), now = this.nowIso();
    this.db.run(`insert into student_notes (id, student_id, topic_id, kind, position_seconds, page, file_id, body, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, this.me, t.id, kind, kind === 'video' ? Math.max(0, Math.round(Number(a.position_seconds) || 0)) : null,
      kind === 'pdf' ? Math.max(1, Math.round(Number(a.page) || 1)) : null, kind === 'pdf' && isUuid(a.file_id) ? a.file_id : null, body, now, now);
    return this.noteOut(this.one('select * from student_notes where id = ?', id));
  }
  notes_update(a: { id: string; body: string }) {
    const body = String(a?.body ?? '').trim();
    if (!body || body.length > 5000) fail('bad_body');
    this.db.run('update student_notes set body = ?, updated_at = ? where id = ? and student_id = ?', body, this.nowIso(), String(a.id ?? ''), this.me);
    return true;
  }
  notes_delete(a: { id: string }) { this.db.run('delete from student_notes where id = ? and student_id = ?', String(a?.id ?? ''), this.me); return true; }

  // ---------------------------------------------------------------- الحساب والإعدادات
  get_app_config() {
    const p = (k: string) => this.sec.policy(k);
    return { update: { critical: p('critical_app_version') || null, recommended: null, message_ar: null, message_en: null, store_url: null },
      flags: {}, exam_background_action: p('exam_background_action') || 'warn' };
  }
  get_watermark_info() {
    const s = this.one('select full_name, phone from students where id = ?', this.me);
    return { name: s.full_name, phone: s.phone, student_code: null, fields: 'name,phone' };
  }
  needs_terms() { return false; }
  accept_terms() { return true; }
  my_active_freezes() {
    const now = this.nowIso();
    return this.db.all(`select f.course_id, f.starts_at, f.ends_at, f.reason, c.code, c.title, c.title_ar from student_freezes f left join courses c on c.id = f.course_id
      where f.student_id = ? and f.starts_at <= ? and f.ends_at > ?`, this.me, now, now)
      .map(f => ({ course: f.course_id ? { id: f.course_id, code: f.code, title_en: f.title, title_ar: f.title_ar } : null, starts_at: f.starts_at, ends_at: f.ends_at, reason: f.reason }));
  }
  t_profile() {
    const s = this.one('select phone, is_active from students where id = ?', this.me);
    return { phone: s.phone, account_status: s.is_active ? 'active' : 'suspended', is_active: !!s.is_active };
  }
  update_my_phone(a: { p_phone: string }) {
    const d = String(a?.p_phone ?? '').replace(/[\s-]/g, '');
    if (!/^\+[1-9][0-9]{7,14}$/.test(d)) fail('bad_phone');
    this.db.run('update students set phone = ? where id = ?', d, this.me);
    return true;
  }
  phone_available() { return true; }
  question_image_key(a: { question: string; which: string }) {
    const q = this.one('select * from quiz_questions where id = ?', String(a?.question ?? ''));
    if (!q || !this.quizOk(q.quiz_id)) fail('not_found');
    if (a.which === 'q') return q.image_key ? q.image_key as string : fail('not_found');
    const m = q.bank_id ? this.one('select * from qbank_meta where bank_id = ?', q.bank_id) : null;
    // صورة الشرح بعد ما يسلّم محاولة بس (زي question_image في 013)
    if (a.which === 'explain') {
      if (!this.one("select 1 x from app_attempts where quiz_id = ? and student_id = ? and status <> 'in_progress'", q.quiz_id, this.me)
        && !this.one('select 1 x from quiz_attempts where quiz_id = ? and student_id = ?', q.quiz_id, this.me)) fail('not_submitted');
      return m?.explain_image ? m.explain_image as string : fail('not_found');
    }
    // صور الاختيارات بتيجي روابط جاهزة في option_images بنفس ترتيب العرض (بعد الخلط)
    return fail('not_found');
  }

  // ---------------------------------------------------------------- الدعم (بنفس أعمدة support_tickets القديمة)
  t_tickets() {
    return this.db.all(`select t.id, t.category, t.subject, t.status, t.created_at, t.updated_at,
        (select max(m.created_at) from support_messages m where m.ticket_id = t.id and m.is_staff = 1) last_staff_at,
        (select seen_at from support_seen s where s.ticket_id = t.id) student_seen_at
      from support_tickets t where t.student_id = ? order by t.updated_at desc`, this.me);
  }
  t_ticket(a: { id: string }) { return this.t_tickets().find(t => t.id === a?.id) ?? null; }
  t_messages(a: { ticket: string }) {
    this.ticket(a?.ticket);
    return this.db.all('select id, is_staff, body, created_at from support_messages where ticket_id = ? order by created_at', a.ticket)
      .map(m => ({ ...m, is_staff: !!m.is_staff, attachment_path: null }));
  }
  open_ticket(a: { p_category: string; p_body: string; p_subject?: string }) {
    const body = String(a?.p_body ?? '').trim();
    const cat = SUPPORT_CATEGORIES.includes(a?.p_category) ? a.p_category : 'other';
    const subject = (String(a?.p_subject ?? '').trim() || body.split('\n')[0]).slice(0, 120).padEnd(3, '.');
    return this.ticket_create({ category: cat, subject, body }).ticket.id;
  }
  reply_ticket(a: { p_ticket: string; p_body: string }) { this.ticket_reply(a?.p_ticket, a?.p_body); return true; }
  mark_ticket_seen(a: { p_ticket: string }) {
    const t = this.ticket(a?.p_ticket);
    this.db.run('insert into support_seen (ticket_id, seen_at) values (?, ?) on conflict (ticket_id) do update set seen_at = excluded.seen_at', t.id, this.nowIso());
    return true;
  }
  // حذف الحساب (شرط جوجل بلاي): الحساب بيتقفل فورًا (من غير دخول ولا جلسات)، وطلب الحذف بيوصل الأدمن كتذكرة دعم
  // من نوع «الحساب». الحذف النهائي للبيانات بيعمله الأدمن؛ سجلات الدفع بتفضل للمحاسبة.
  delete_my_account() {
    const s = this.one('select full_name, phone from students where id = ?', this.me);
    const id = crypto.randomUUID(), now = this.nowIso();
    this.db.run(`insert into support_tickets (id, student_id, name, contact, category, subject, status, created_at, updated_at) values (?, ?, ?, ?, 'account', ?, 'open', ?, ?)`,
      id, this.me, s.full_name, s.phone, 'طلب حذف الحساب', now, now);
    this.db.run('insert into support_messages (id, ticket_id, is_staff, sender, body, created_at) values (?, ?, 0, ?, ?, ?)', crypto.randomUUID(), id, 'student',
      'طلب الطالب حذف حسابه وبياناته الشخصية. أُوقف الحساب تلقائيًا، ولا يمكنه تسجيل الدخول. المطلوب: حذف البيانات الشخصية، مع الإبقاء على سجلات الدفع للمحاسبة.', now);
    this.db.run('update students set is_active = 0 where id = ?', this.me);
    this.db.run('delete from student_sessions where student_id = ?', this.me);
    this.db.run('insert into audit_log (at, actor, action, data) values (?, ?, ?, ?)', now, 'student:' + this.me, 'account_delete_request', JSON.stringify({ ticket: id }));
    return true;
  }
  t_faq() { return []; }
  t_announcements() { return []; }
  t_meetings() { return []; }
}

// نداء من التطبيق: نفس شرط الجهاز (إلا الدعم والحساب والشروط)
export const COMPAT_FREE = ['get_app_config', 'needs_terms', 'accept_terms', 'my_active_freezes', 'open_ticket', 'reply_ticket', 'mark_ticket_seen',
  'update_my_phone', 'phone_available', 'delete_my_account', 't_profile', 't_tickets', 't_ticket', 't_messages', 't_faq', 't_announcements', 't_meetings', 'get_watermark_info'];
export function runCompat(db: Db, nowIso: () => string, sessionHash: string, op: string, params: unknown) {
  if (!COMPAT_OPS.includes(op)) return { error: 'not_found' };
  const g = sessionGate(db, nowIso, sessionHash);
  if (!g.me) return { error: 'signed_out' };
  if (!COMPAT_FREE.includes(op) && !g.device) return { error: 'device_not_allowed' };
  return { data: (new AppCompat(db, nowIso, g.me) as any)[op](params ?? {}) ?? null };
}
