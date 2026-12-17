// بنك الأسئلة والكويزات على Cloudflare (طلب 16 ديسمبر، tasks/PLAN_cloudflare.md «شرط أحمد لشاشة الطالب»):
// - كل سؤال في البنك وكل كويز وكل محاولة وكل إجابة عليها course_id مباشرة، عشان شاشة الطالب تتقسم بالمادة باستعلام بسيط.
// - البنك بييجي من الماك (`qbank.py export`) بنفس external_id، والصور على R2 تحت qbank/.
// - الكويز بياخد نسخة من الأسئلة وقت الحفظ (زي quiz_questions في Supabase)، فتعديل البنك بعدين ما بيغيّرش كويز اتعمل.
// - كويز «تطبيق» = اختيار من متعدد وصح وغلط بس (زي التطبيق الحالي). كويز «ورقي» = أي نوع، ونتايجه بتتسجل من اللوحة.
// - كويز لمجموعة: السؤال ما يتكررش لنفس المجموعة في كويز تاني.
import { BillingError, type Db } from './billing.ts';

const fail = (code: string): never => { throw new BillingError(code); };
const isUuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const TYPES = ['mcq', 'tf', 'numeric', 'essay'];
const APP_TYPES = ['mcq', 'tf', 'numeric', 'essay'];
export const DEFAULT_TOLERANCE = 5;   // قرار أحمد 17 ديسمبر: ±5٪ للرقمي، ولو السؤال جاي بفرق خاص بيه هو اللي بيتطبق
// الرقمي صح لو الفرق عن الإجابة في حدود الـ ٪ (الإجابة صفر = لازم صفر تقريبًا)
export function numericOk(given: unknown, answer: unknown, tolerance: number | null | undefined) {
  const g = typeof given === 'number' ? given : typeof given === 'string' && given.trim() !== '' ? Number(given.replace(',', '.')) : NaN;
  const a = Number(answer);
  if (!Number.isFinite(g) || !Number.isFinite(a)) return false;
  const tol = (tolerance ?? DEFAULT_TOLERANCE) / 100;
  return Math.abs(g - a) <= (a === 0 ? 1e-9 : Math.abs(a) * tol + 1e-12);
}
export const normCode = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const txt = (s: unknown, max: number, code: string, required = true): string | null => {
  const t = String(s ?? '').trim();
  if (!t) { if (required) fail(code); return null; }
  if (t.length > max) fail(code);
  return t;
};
const j = (s: unknown) => { try { return s == null ? null : JSON.parse(String(s)); } catch { return null; } };

export class Quiz {
  private db: Db; private nowIso: () => string; private actor: string;
  constructor(db: Db, nowIso: () => string, actor: string) { this.db = db; this.nowIso = nowIso; this.actor = actor; }
  private one(sql: string, ...a: unknown[]) { return this.db.all(sql, ...a)[0]; }
  private course(id: unknown) { const c = isUuid(id) && this.one('select * from courses where id = ? and deleted_at is null', id); if (!c) fail('not_found'); return c; }
  private quiz(id: unknown) { const q = isUuid(id) && this.one('select * from quizzes where id = ? and deleted_at is null', id); if (!q) fail('not_found'); return q; }
  private img(key: unknown) { return key ? '/api/' + key : null; }
  // إضافات السؤال للعرض في اللوحة
  meta(bankId: unknown) {
    const m = bankId ? this.one('select * from qbank_meta where bank_id = ?', bankId) : null;
    return { tolerance: m?.tolerance ?? null, length: m?.length ?? null, explain_image: this.img(m?.explain_image), option_images: (j(m?.option_images) ?? []).map((k: string) => this.img(k)) };
  }

  // المادة بكودها (AECH 2142 = AECH2142)، للاستيراد من الماك
  course_by_code(code: unknown) {
    const n = normCode(code);
    if (!n) fail('bad_code');
    const c = this.db.all('select id, code from courses where deleted_at is null and code is not null').find(r => normCode(r.code) === n);
    if (!c) fail('course_not_found');
    return c!.id as string;
  }

  // ---------------------------------------------------------------- البنك
  // p_questions: [{id, chapter_no, type, difficulty, points, text, options, answer, unit, explain, source, image_key}]
  qbank_import(a: { p_course: string; p_questions: any[] }) {
    const c = this.course(a.p_course);
    if (!Array.isArray(a.p_questions) || !a.p_questions.length || a.p_questions.length > 5000) fail('bad_questions');
    const now = this.nowIso();
    let added = 0, updated = 0;
    for (const q of a.p_questions) {
      const id = txt(q?.id, 200, 'bad_question')!;
      if (!/^[A-Za-z0-9._-]+$/.test(id)) fail('bad_question');
      // short وlong = إجابة مكتوبة (essay) بطول مختلف
      const raw = String(q.type ?? '');
      const type = raw === 'short' || raw === 'long' ? 'essay' : raw;
      if (!TYPES.includes(type)) fail('bad_question_type');
      const length = type === 'essay' ? (raw === 'long' || q.length === 'long' ? 'long' : 'short') : null;
      const text = txt(q.text, 8000, 'bad_question')!;
      if (type === 'numeric' && !(typeof q.answer === 'number' && Number.isFinite(q.answer))) fail('bad_question');
      const tol = q.tolerance == null || q.tolerance === '' ? null : Number(q.tolerance);
      if (tol != null && !(Number.isFinite(tol) && tol >= 0 && tol <= 100)) fail('bad_tolerance');
      if (type === 'essay' && q.answer != null && (typeof q.answer !== 'string' || q.answer.length > 8000)) fail('bad_question');
      const okKey = (k: unknown) => k == null || new RegExp(`^qbank/${c.id}/[0-9a-f]{64}\\.(png|jpe?g|webp)$`).test(String(k));
      const optImgs = Array.isArray(q.option_image_keys) ? q.option_image_keys.map((k: unknown) => k ?? null) : null;
      if (!okKey(q.explain_image_key) || (optImgs && !optImgs.every(okKey))) fail('bad_key');
      const options = Array.isArray(q.options) && q.options.length ? q.options.map((o: unknown) => String(o)) : null;
      if (type === 'mcq' && (!options || options.length < 2 || !Number.isInteger(q.answer) || q.answer < 0 || q.answer >= options.length)) fail('bad_question');
      if (type === 'tf' && typeof q.answer !== 'boolean') fail('bad_question');
      const key = q.image_key == null ? null : String(q.image_key);
      if (key && !new RegExp(`^qbank/${c.id}/[0-9a-f]{64}\\.(png|jpe?g|webp)$`).test(key)) fail('bad_key');
      const other = this.one('select course_id from qbank_questions where id = ?', id);
      if (other && other.course_id !== c.id) fail('question_other_course');
      const chapter = Number.isInteger(q.chapter_no) && q.chapter_no > 0 && q.chapter_no < 1000 ? q.chapter_no : null;
      const diff = ['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'medium';
      const points = Number(q.points) > 0 && Number(q.points) <= 100 ? Number(q.points) : 1;
      this.db.run(`insert into qbank_questions (id, course_id, chapter_no, type, difficulty, points, text, options, answer, unit, explain, source, image_key, updated_at)
          values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        on conflict (id) do update set chapter_no = excluded.chapter_no, type = excluded.type, difficulty = excluded.difficulty, points = excluded.points,
          text = excluded.text, options = excluded.options, answer = excluded.answer, unit = excluded.unit, explain = excluded.explain,
          source = excluded.source, image_key = coalesce(excluded.image_key, qbank_questions.image_key), updated_at = excluded.updated_at, deleted_at = null`,
        id, c.id, chapter, type, diff, points, text, options ? JSON.stringify(options) : null, JSON.stringify(q.answer ?? null),
        q.unit ? String(q.unit).slice(0, 40) : null, q.explain ? String(q.explain).slice(0, 8000) : null,
        q.source ? JSON.stringify(q.source) : null, key, now);
      const hasMeta = tol != null || length || q.explain_image_key || optImgs?.some((k: unknown) => k);
      if (hasMeta) this.db.run(`insert into qbank_meta (bank_id, tolerance, length, explain_image, option_images) values (?, ?, ?, ?, ?)
          on conflict (bank_id) do update set tolerance = excluded.tolerance, length = excluded.length,
            explain_image = coalesce(excluded.explain_image, qbank_meta.explain_image), option_images = coalesce(excluded.option_images, qbank_meta.option_images)`,
        id, type === 'numeric' ? tol : null, length, q.explain_image_key ?? null, optImgs?.some((k: unknown) => k) ? JSON.stringify(optImgs) : null);
      else this.db.run('delete from qbank_meta where bank_id = ?', id);
      other ? updated++ : added++;
    }
    return { added, updated, total: this.one('select count(*) n from qbank_questions where course_id = ? and deleted_at is null', c.id).n };
  }

  // البنك كله للمادة (قليل: مئات)، والأسئلة المستخدمة لكل مجموعة، عشان الاختيار يتعمل في المتصفح
  qbank_list(a: { p_course: string }) {
    const c = this.course(a.p_course);
    const questions = this.db.all(`select id, chapter_no, type, difficulty, points, text, options, answer, unit, explain, source, image_key
      from qbank_questions where course_id = ? and deleted_at is null order by chapter_no, id`, c.id)
      .map(q => ({ ...q, options: j(q.options), answer: j(q.answer), source: j(q.source), image: this.img(q.image_key), ...this.meta(q.id) }));
    const used: Record<string, string[]> = {};
    for (const r of this.db.all(`select distinct z.group_id, qq.bank_id from quiz_questions qq join quizzes z on z.id = qq.quiz_id
        where z.course_id = ? and z.deleted_at is null and z.group_id is not null and qq.bank_id is not null`, c.id))
      (used[r.group_id] ??= []).push(r.bank_id);
    return { questions, used };
  }

  // ---------------------------------------------------------------- الكويزات
  quiz_list(a: { p_course: string }) {
    const c = this.course(a.p_course);
    return this.db.all(`select z.id, z.title, z.kind, z.status, z.chapter_id, h.title chapter_title, z.group_id, g.title group_title, z.source,
        z.time_limit_minutes, z.pass_percent, z.created_at,
        (select count(*) from quiz_questions qq where qq.quiz_id = z.id) questions,
        (select coalesce(sum(points), 0) from quiz_questions qq where qq.quiz_id = z.id) total_points,
        (select count(*) from quiz_attempts t where t.quiz_id = z.id) attempts,
        (select round(avg(t.percent), 1) from quiz_attempts t where t.quiz_id = z.id) avg_percent
      from quizzes z left join chapters h on h.id = z.chapter_id left join class_groups g on g.id = z.group_id
      where z.course_id = ? and z.deleted_at is null order by z.created_at`, c.id);
  }

  quiz_get(a: { p_quiz: string }) {
    const z = this.quiz(a.p_quiz);
    const c = this.course(z.course_id);
    return {
      quiz: { ...z, course_code: c.code, course_title: c.title },
      questions: this.db.all('select * from quiz_questions where quiz_id = ? order by sort', z.id)
        .map(q => ({ ...q, options: j(q.options), answer: j(q.answer), image: this.img(q.image_key) })),
    };
  }

  // p_questions: ترتيب أسئلة البنك (external_id). بيتنسخوا جوه الكويز.
  quiz_save(a: { p_id?: string; p_course?: string; p_chapter?: string | null; p_group?: string | null; p_title: string; p_kind?: string;
    p_published?: boolean; p_time_limit_minutes?: number | null; p_pass_percent?: number; p_questions?: string[] }) {
    const title = txt(a.p_title, 200, 'bad_title')!;
    const prev = a.p_id ? this.quiz(a.p_id) : null;
    const c = this.course(prev ? prev.course_id : a.p_course);
    const kind = prev ? prev.kind : (a.p_kind ?? 'app');
    if (!['app', 'paper'].includes(kind)) fail('bad_kind');
    // تعديل: أي خانة مش مبعوتة بتفضل زي ما هي
    const keep = (k: keyof typeof a) => prev && a[k] === undefined;
    let chapter: string | null = keep('p_chapter') ? prev.chapter_id : null;
    if (a.p_chapter) {
      const h = isUuid(a.p_chapter) && this.one('select id from chapters where id = ? and course_id = ? and deleted_at is null', a.p_chapter, c.id);
      if (!h) fail('not_found');
      chapter = h.id;
    }
    let group: string | null = keep('p_group') ? prev.group_id : null;
    if (a.p_group) {
      const g = isUuid(a.p_group) && this.one('select id from class_groups where id = ?', a.p_group);
      if (!g) fail('not_found');
      group = g.id;
    }
    const limit = keep('p_time_limit_minutes') ? prev.time_limit_minutes : a.p_time_limit_minutes == null || a.p_time_limit_minutes === ('' as any) ? null : Number(a.p_time_limit_minutes);
    if (limit != null && !(Number.isInteger(limit) && limit >= 1 && limit <= 240)) fail('bad_duration');
    const pass = keep('p_pass_percent') ? prev.pass_percent : a.p_pass_percent == null ? 50 : Number(a.p_pass_percent);
    if (!(Number.isInteger(pass) && pass >= 0 && pass <= 100)) fail('bad_percent');
    const status = keep('p_published') ? prev.status : a.p_published ? 'published' : 'draft';
    const now = this.nowIso();
    const id = prev?.id ?? crypto.randomUUID();
    if (prev) {
      this.db.run(`update quizzes set title = ?, chapter_id = ?, group_id = ?, status = ?, time_limit_minutes = ?, pass_percent = ?, updated_at = ? where id = ?`,
        title, chapter, group, status, limit, pass, now, id);
    } else {
      this.db.run(`insert into quizzes (id, course_id, chapter_id, group_id, title, kind, status, time_limit_minutes, pass_percent, source, created_by, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'bank', ?, ?, ?)`, id, c.id, chapter, group, title, kind, status, limit, pass, this.actor, now, now);
    }
    if (a.p_questions !== undefined) {
      const ids = a.p_questions;
      if (!Array.isArray(ids) || !ids.length || ids.length > 100 || new Set(ids).size !== ids.length) fail('bad_questions');
      const same = prev && JSON.stringify(this.db.all('select bank_id from quiz_questions where quiz_id = ? order by sort', id).map(r => r.bank_id)) === JSON.stringify(ids);
      if (!same) {
        if (prev && this.one('select 1 x from quiz_attempts where quiz_id = ?', id)) fail('has_attempts');
        const rows = ids.map(qid => this.one('select * from qbank_questions where id = ? and course_id = ? and deleted_at is null', qid, c.id) ?? fail('not_found'));
        if (kind === 'app' && rows.some(r => !APP_TYPES.includes(r.type))) fail('bad_question_type');
        if (group) {
          const used = this.one(`select qq.bank_id from quiz_questions qq join quizzes z on z.id = qq.quiz_id
            where z.group_id = ? and z.deleted_at is null and z.id != ? and qq.bank_id in (${ids.map(() => '?').join(',')}) limit 1`, group, id, ...ids);
          if (used) fail('question_used');
        }
        this.db.run('delete from quiz_questions where quiz_id = ?', id);
        rows.forEach((r, i) => this.db.run(`insert into quiz_questions (id, quiz_id, course_id, sort, bank_id, chapter_no, type, difficulty, points, text, options, answer, unit, explain, image_key)
          values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, crypto.randomUUID(), id, c.id, i, r.id, r.chapter_no, r.type, r.difficulty, r.points,
          r.text, r.options, r.answer, r.unit, r.explain, r.image_key));
      }
    } else if (!prev) fail('bad_questions');
    else if (group && group !== prev.group_id) {
      const ids = this.db.all('select bank_id from quiz_questions where quiz_id = ? and bank_id is not null', id).map(r => r.bank_id);
      if (ids.length && this.one(`select 1 x from quiz_questions qq join quizzes z on z.id = qq.quiz_id
          where z.group_id = ? and z.deleted_at is null and z.id != ? and qq.bank_id in (${ids.map(() => '?').join(',')}) limit 1`, group, id, ...ids)) fail('question_used');
    }
    return { id };
  }

  quiz_delete(a: { p_id: string }) {
    const z = this.quiz(a.p_id);
    if (this.one('select 1 x from quiz_attempts where quiz_id = ?', z.id)) fail('has_attempts');
    this.db.run('update quizzes set deleted_at = ? where id = ?', this.nowIso(), z.id);
    return { deleted: true };
  }

  // ---------------------------------------------------------------- النتايج
  // الطلبة: أعضاء مجموعة الكويز، أو أعضاء كل مجموعات المادة لو الكويز مش لمجموعة
  quiz_results(a: { p_quiz: string }) {
    const { quiz, questions } = this.quiz_get(a);
    const students = quiz.group_id
      ? this.db.all(`select s.id, s.full_name from group_members m join students s on s.id = m.student_id where m.group_id = ? and m.left_on is null order by s.full_name`, quiz.group_id)
      : this.db.all(`select distinct s.id, s.full_name from group_members m join students s on s.id = m.student_id join class_groups g on g.id = m.group_id
          where g.course_id = ? and m.left_on is null order by s.full_name`, quiz.course_id);
    const attempts = this.db.all('select * from quiz_attempts where quiz_id = ? order by submitted_at', quiz.id).map(t => ({
      ...t, answers: this.db.all('select question_id, points_awarded, is_correct from quiz_answers where attempt_id = ?', t.id),
    }));
    const extra = attempts.filter(t => !students.some(s => s.id === t.student_id)).map(t => t.student_id);
    for (const sid of new Set(extra)) { const s = this.one('select id, full_name from students where id = ?', sid); if (s) students.push(s); }
    return { quiz, questions, students, attempts };
  }

  // نتايج الكويز الورقي: لكل طالب درجة كل سؤال (فاضي = ما اتصححش؛ الصف كله فاضي = مسح النتيجة)
  quiz_results_save(a: { p_quiz: string; p_rows: { student: string; points: (number | null)[] }[] }) {
    const z = this.quiz(a.p_quiz);
    if (z.kind !== 'paper') fail('not_paper');
    const qs = this.db.all('select id, points from quiz_questions where quiz_id = ? order by sort', z.id);
    const total = qs.reduce((s, q) => s + q.points, 0);
    if (!Array.isArray(a.p_rows) || a.p_rows.length > 500) fail('bad_rows');
    const now = this.nowIso();
    let saved = 0, cleared = 0;
    for (const r of a.p_rows) {
      const st = isUuid(r?.student) && this.one('select id from students where id = ?', r.student);
      if (!st) fail('not_found');
      if (!Array.isArray(r.points) || r.points.length !== qs.length) fail('bad_rows');
      const pts = r.points.map((p, i) => {
        if (p === null || p === undefined || (p as any) === '') return null;
        const n = Number(p);
        if (!Number.isFinite(n) || n < 0 || n > qs[i].points || Math.round(n * 4) !== n * 4) fail('bad_points');
        return n;
      });
      const old = this.db.all("select id from quiz_attempts where quiz_id = ? and student_id = ? and kind = 'paper'", z.id, st.id);
      for (const o of old) { this.db.run('delete from quiz_answers where attempt_id = ?', o.id); this.db.run('delete from quiz_attempts where id = ?', o.id); }
      if (pts.every(p => p === null)) { if (old.length) cleared++; continue; }
      const score = pts.reduce<number>((s, p) => s + (p ?? 0), 0);
      const percent = total ? Math.round((score / total) * 1000) / 10 : 0;
      const group = z.group_id ?? this.one(`select m.group_id from group_members m join class_groups g on g.id = m.group_id
        where m.student_id = ? and g.course_id = ? order by m.left_on is null desc limit 1`, st.id, z.course_id)?.group_id ?? null;
      const tid = crypto.randomUUID();
      this.db.run(`insert into quiz_attempts (id, quiz_id, course_id, student_id, group_id, kind, score, total_points, percent, passed, submitted_at, entered_by)
        values (?, ?, ?, ?, ?, 'paper', ?, ?, ?, ?, ?, ?)`, tid, z.id, z.course_id, st.id, group, score, total, percent, percent >= z.pass_percent ? 1 : 0, now, this.actor);
      pts.forEach((p, i) => p !== null && this.db.run(`insert into quiz_answers (attempt_id, question_id, course_id, student_id, points_awarded, is_correct)
        values (?, ?, ?, ?, ?, ?)`, tid, qs[i].id, z.course_id, st.id, p, p >= qs[i].points ? 1 : 0));
      saved++;
    }
    return { saved, cleared };
  }

  // صفحة الطالب: الكويزات والأخطاء متقسمة بالمادة (شرط أحمد 16 ديسمبر)
  student_quizzes(a: { p_student: string }) {
    if (!isUuid(a.p_student)) fail('not_found');
    const courses = this.db.all(`select c.id, c.code, c.title, count(t.id) attempts, round(avg(t.percent), 1) avg_percent, sum(t.passed) passed
      from quiz_attempts t join courses c on c.id = t.course_id where t.student_id = ? group by c.id order by c.sort, c.code`, a.p_student);
    return courses.map(c => ({
      ...c,
      quizzes: this.db.all(`select z.id, z.title, z.kind, t.score, t.total_points, t.percent, t.passed, t.submitted_at
        from quiz_attempts t join quizzes z on z.id = t.quiz_id where t.student_id = ? and t.course_id = ? order by t.submitted_at desc`, a.p_student, c.id),
      mistakes: this.db.all(`select qq.chapter_no, count(*) n from quiz_answers w join quiz_questions qq on qq.id = w.question_id
        where w.student_id = ? and w.course_id = ? and w.is_correct = 0 group by qq.chapter_no order by qq.chapter_no`, a.p_student, c.id),
    }));
  }
}
