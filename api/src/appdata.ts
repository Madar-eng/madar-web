// الإعدادات والدعم ونسخ محتوى التطبيق الحالي من Supabase (المرحلة 3، الحاجات اللي ممكن تتعمل من غير أحمد):
// - الإعدادات: نفس مفاتيح app_settings في Supabase (العلامة المائية، ورقم الواتساب، وفوري، والأسعار، وتعليمات الدفع).
// - الدعم: تذاكر ورسايل زي Supabase. لحد دخول الطلبة على Cloudflare، الرد هنا ما بيوصلش للطالب في التطبيق.
// - النسخ: ملف JSON من scripts/export-supabase-staging.mjs. بيتعاد من غير تكرار (import_map)، والملفات بتتنسخ على R2 واحد واحد بعده.
import { BillingError, type Db } from './billing.ts';
import { normCode } from './quiz.ts';

const fail = (code: string): never => { throw new BillingError(code); };
const isUuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const cut = (s: unknown, n: number) => { const t = String(s ?? '').trim(); return t ? [...t].slice(0, n).join('') : null; };

// المفتاح ← التحقق (القيمة بعد التنضيف أو خطأ)
const SETTINGS: Record<string, (v: string) => string> = {
  whatsapp_number: v => { const d = v.replace(/[\s-]/g, ''); if (d && !/^\+?[1-9][0-9]{7,14}$/.test(d)) fail('bad_phone'); return d; },
  wm_color: v => { if (!/^#[0-9a-fA-F]{6}$/.test(v)) fail('bad_color'); return v.toUpperCase(); },
  wm_alpha: v => { const n = Number(v); if (!(n >= 0.05 && n <= 1)) fail('bad_alpha'); return String(Math.round(n * 100) / 100); },
  fawran_alias: v => { if (!v || v.length > 40) fail('bad_alias'); return v; },
  price_lesson: v => price(v), price_monthly: v => price(v), price_course: v => price(v),
  instructions_ar: v => { if (v.length > 1000) fail('bad_text'); return v; },
  instructions_en: v => { if (v.length > 1000) fail('bad_text'); return v; },
};
const price = (v: string) => { if (!/^\d{1,6}$/.test(v)) fail('bad_amount'); return String(Number(v)); };
export const SETTING_DEFAULTS: Record<string, string> = { wm_color: '#FF0000', wm_alpha: '0.3', whatsapp_number: '', fawran_alias: 'ahmedakl' };
const STATUSES = ['open', 'in_progress', 'resolved'];
const SRC = 'supabase-staging';

export class AppData {
  private db: Db; private nowIso: () => string; private actor: string;
  constructor(db: Db, nowIso: () => string, actor: string) { this.db = db; this.nowIso = nowIso; this.actor = actor; }
  private one(sql: string, ...a: unknown[]) { return this.db.all(sql, ...a)[0]; }

  // ---------------------------------------------------------------- الإعدادات
  settings_get() {
    const out: Record<string, string> = { ...SETTING_DEFAULTS };
    for (const r of this.db.all('select key, value from settings')) out[r.key] = r.value;
    return out;
  }
  settings_save(a: { p_values: Record<string, unknown> }) {
    const v = a.p_values;
    if (!v || typeof v !== 'object' || !Object.keys(v).length) fail('bad_settings');
    const now = this.nowIso();
    for (const [k, raw] of Object.entries(v)) {
      if (!SETTINGS[k]) fail('bad_settings');
      const val = SETTINGS[k](String(raw ?? '').trim());
      this.db.run('insert into settings (key, value, updated_at) values (?, ?, ?) on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at', k, val, now);
    }
    return this.settings_get();
  }

  // ---------------------------------------------------------------- الدعم
  support_list(a: { p_status?: string }) {
    const st = a?.p_status && STATUSES.includes(a.p_status) ? a.p_status : null;
    return this.db.all(`select t.id, t.student_id, coalesce(s.full_name, t.name) name, t.contact, t.category, t.subject, t.status, t.created_at, t.updated_at,
        (select count(*) from support_messages m where m.ticket_id = t.id) messages,
        (select m.body from support_messages m where m.ticket_id = t.id order by m.created_at desc limit 1) last_body,
        (select m.is_staff from support_messages m where m.ticket_id = t.id order by m.created_at desc limit 1) last_is_staff
      from support_tickets t left join students s on s.id = t.student_id
      where (? is null or t.status = ?) order by case t.status when 'open' then 0 when 'in_progress' then 1 else 2 end, t.updated_at desc`, st, st);
  }
  support_counts() {
    return this.one(`select count(*) filter (where status = 'open') open, count(*) filter (where status = 'in_progress') in_progress, count(*) filter (where status = 'resolved') resolved from support_tickets`)
      ?? { open: 0, in_progress: 0, resolved: 0 };
  }
  support_ticket(a: { p_id: string }) {
    const t = isUuid(a.p_id) && this.one('select t.*, s.full_name student_name from support_tickets t left join students s on s.id = t.student_id where t.id = ?', a.p_id);
    if (!t) fail('not_found');
    return { ticket: t, messages: this.db.all('select id, is_staff, sender, body, created_at from support_messages where ticket_id = ? order by created_at', t.id) };
  }
  support_reply(a: { p_ticket: string; p_body: string }) {
    const { ticket } = this.support_ticket({ p_id: a.p_ticket });
    const body = String(a.p_body ?? '').trim();
    if (!body || body.length > 3000) fail('bad_body');
    const now = this.nowIso();
    this.db.run('insert into support_messages (id, ticket_id, is_staff, sender, body, created_at) values (?, ?, 1, ?, ?, ?)', crypto.randomUUID(), ticket.id, this.actor, body, now);
    this.db.run(`update support_tickets set updated_at = ?, status = case when status = 'open' then 'in_progress' else status end where id = ?`, now, ticket.id);
    return this.support_ticket({ p_id: ticket.id });
  }
  support_status(a: { p_ticket: string; p_status: string }) {
    const { ticket } = this.support_ticket({ p_id: a.p_ticket });
    if (!STATUSES.includes(a.p_status)) fail('bad_status');
    const now = this.nowIso();
    this.db.run('update support_tickets set status = ?, updated_at = ?, resolved_at = ? where id = ?', a.p_status, now, a.p_status === 'resolved' ? now : null, ticket.id);
    return { status: a.p_status };
  }
  support_link_student(a: { p_ticket: string; p_student: string | null }) {
    const { ticket } = this.support_ticket({ p_id: a.p_ticket });
    if (a.p_student && !(isUuid(a.p_student) && this.one('select 1 x from students where id = ?', a.p_student))) fail('not_found');
    this.db.run('update support_tickets set student_id = ? where id = ?', a.p_student || null, ticket.id);
    return { linked: !!a.p_student };
  }

  // ---------------------------------------------------------------- نسخ محتوى التطبيق الحالي
  // كل مصدر (تجربة Supabase أو إنتاجه) ليه أرقامه، فالنسخ من الاتنين ما بيخلطش
  private src = SRC;
  private mapped(kind: string, ext: string): string | undefined { return this.one('select local_id from import_map where source = ? and kind = ? and ext_id = ?', this.src, kind, ext)?.local_id; }
  private map(kind: string, ext: string, local: string) { this.db.run('insert or replace into import_map (source, kind, ext_id, local_id) values (?, ?, ?, ?)', this.src, kind, ext, local); }
  private alive(table: string, id: string | undefined) { return id && this.one(`select id from ${table} where id = ? and deleted_at is null`, id) ? id : undefined; }

  // بيرجّع قايمة الملفات والصور اللي لسه محتاجة تتنسخ على R2 (الـ Worker بينسخها واحد واحد بـ app_import_file)
  app_import(a: { p_doc: any }) {
    const d = a.p_doc;
    if (!d || d.format !== 'madar-app-content' || d.version !== 1 || !Array.isArray(d.courses)) fail('bad_import');
    this.src = d.source === 'supabase-prod' ? 'supabase-prod' : SRC;
    const now = this.nowIso();
    const n = { courses: 0, chapters: 0, topics: 0, quizzes: 0, questions: 0, skipped_group_topics: 0, settings: 0, tickets: 0, messages: 0 };
    const jobs: any[] = [];
    const existing = this.db.all('select id, code from courses where deleted_at is null and code is not null');
    for (const c of d.courses) {
      if (!isUuid(c?.id)) fail('bad_import');
      let cid = this.alive('courses', this.mapped('course', c.id)) ?? existing.find(e => c.code && normCode(e.code) === normCode(c.code))?.id;
      const title = cut(c.title, 200) ?? cut(c.title_ar, 200) ?? cut(c.code, 200) ?? 'Course';
      if (!cid) {
        cid = crypto.randomUUID();
        this.db.run('insert into courses (id, code, title, title_ar, instructor, description, published, sort, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          cid, cut(c.code, 40), title, cut(c.title_ar, 200), cut(c.instructor, 120), cut(c.description, 2000), c.published ? 1 : 0, Number(c.sort) || 0, now);
        n.courses++;
      }
      this.map('course', c.id, cid!);
      const chap = new Map<string, string>();
      for (const h of c.chapters ?? []) {
        let hid = this.alive('chapters', this.mapped('chapter', h.id));
        if (!hid) {
          hid = crypto.randomUUID();
          this.db.run('insert into chapters (id, course_id, title, title_ar, sort, created_at) values (?, ?, ?, ?, ?, ?)',
            hid, cid, cut(h.title, 200) ?? cut(h.title_ar, 200) ?? 'Chapter', cut(h.title_ar, 200), Number(h.sort) || 0, now);
          n.chapters++;
          this.map('chapter', h.id, hid);
        }
        chap.set(h.id, hid);
      }
      const top = new Map<string, { id: string; chapter: string }>();
      for (const l of c.lessons ?? []) {
        if (l.group_id || !l.chapter_id || !chap.get(l.chapter_id)) { n.skipped_group_topics++; continue; }
        const ch = chap.get(l.chapter_id)!;
        let tid = this.alive('topics', this.mapped('topic', l.id));
        const prov = l.video_provider === 'youtube' || l.video_provider === 'vdocipher' ? l.video_provider : null;
        const vid = prov && l.video_id ? String(l.video_id).slice(0, 64) : null;
        if (!tid) {
          tid = crypto.randomUUID();
          this.db.run(`insert into topics (id, course_id, chapter_id, title, title_ar, video_provider, video_id, duration_seconds, published, sort, created_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, tid, cid, ch, cut(l.title, 200) ?? cut(l.title_ar, 200) ?? 'Topic', cut(l.title_ar, 200),
            vid ? prov : null, vid, Number.isInteger(l.duration_seconds) && l.duration_seconds >= 0 ? l.duration_seconds : null, l.published ? 1 : 0, Number(l.sort) || 0, now);
          n.topics++;
          this.map('topic', l.id, tid);
        }
        top.set(l.id, { id: tid, chapter: ch });
      }
      for (const f of c.files ?? []) {
        if (this.alive('content_files', this.mapped('file', f.id))) continue;
        if (!/^files\/[0-9a-f]{64}\.pdf$/.test(String(f.r2_key ?? ''))) continue;
        const t = f.lesson_id ? top.get(f.lesson_id) : undefined;
        const h = t?.chapter ?? (f.chapter_id ? chap.get(f.chapter_id) : undefined);
        jobs.push({ kind: 'file', ext_id: f.id, src_key: f.r2_key, course: cid, chapter: h ?? null, topic: t?.id ?? null, title: cut(f.title, 200) ?? 'File', sort: Number(f.sort) || 0 });
      }
      for (const z of c.quizzes ?? []) {
        let qid = this.alive('quizzes', this.mapped('quiz', z.id));
        const t = z.lesson_id ? top.get(z.lesson_id) : undefined;
        const status = ['draft', 'published', 'archived'].includes(z.status) ? z.status : 'draft';
        const limit = Number.isInteger(z.time_limit_minutes) && z.time_limit_minutes >= 1 && z.time_limit_minutes <= 240 ? z.time_limit_minutes : null;
        const pass = Number.isInteger(z.pass_percent) && z.pass_percent >= 0 && z.pass_percent <= 100 ? z.pass_percent : 50;
        if (!qid) {
          qid = crypto.randomUUID();
          this.db.run(`insert into quizzes (id, course_id, chapter_id, topic_id, title, kind, status, time_limit_minutes, pass_percent, max_attempts, shuffle, source, ext_id, created_by, created_at, updated_at)
            values (?, ?, ?, ?, ?, 'app', ?, ?, ?, ?, ?, 'supabase', ?, ?, ?, ?)`, qid, cid, t?.chapter ?? null, t?.id ?? null, cut(z.title, 200) ?? 'Quiz', status, limit, pass,
            Number.isInteger(z.max_attempts) && z.max_attempts > 0 ? z.max_attempts : null, z.shuffle === false ? 0 : 1, z.id, this.actor, now, now);
          n.quizzes++;
          this.map('quiz', z.id, qid);
        }
        if (this.one('select 1 x from quiz_attempts where quiz_id = ?', qid)) continue;
        this.db.run('delete from quiz_questions where quiz_id = ?', qid);
        (z.questions ?? []).forEach((q: any, i: number) => {
          const tf = q.type === 'true_false';
          const opts = Array.isArray(q.options) ? q.options.map(String) : [];
          const correct = Number.isInteger(q.correct) ? q.correct : 0;
          const answer = tf ? /^(true|صح|صحيح)$/i.test(String(opts[correct] ?? '').trim()) || (opts.length === 0 && correct === 0) : correct;
          const id = crypto.randomUUID();
          const img = this.mapped('image', String(q.image_key ?? ''));
          this.db.run(`insert into quiz_questions (id, quiz_id, course_id, sort, type, difficulty, points, text, options, answer, explain, image_key, ext_id, src_image)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, qid, cid, i, tf ? 'tf' : 'mcq', ['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'medium',
            Number(q.points) > 0 ? Number(q.points) : 1, String(q.text ?? '').slice(0, 8000) || '?', tf ? null : JSON.stringify(opts), JSON.stringify(answer),
            q.explain ? String(q.explain).slice(0, 8000) : null, img ?? null, q.id ?? null, q.image_key ?? null);
          n.questions++;
          if (q.image_key && !img && /^files\/[0-9a-f]{64}\.(png|jpe?g|webp)$/.test(q.image_key)) jobs.push({ kind: 'image', ext_id: q.image_key, src_key: q.image_key, course: cid });
        });
      }
    }
    // الإعدادات: بتتنسخ لو مش متغيرة هنا قبل كده
    for (const [k, v] of Object.entries(d.settings ?? {})) {
      if (!SETTINGS[k] || this.one('select 1 x from settings where key = ?', k)) continue;
      try { const val = SETTINGS[k](String(v ?? '').trim()); this.db.run('insert into settings (key, value, updated_at) values (?, ?, ?)', k, val, now); n.settings++; }
      catch { /* قيمة مش صالحة (زي رقم واتساب فاضي في التحقق) بتتساب */ }
    }
    for (const t of d.support ?? []) {
      if (!isUuid(t?.id)) continue;
      let tid = this.one('select id from support_tickets where ext_id = ?', t.id)?.id;
      if (!tid) {
        tid = crypto.randomUUID();
        const subject = (cut(t.subject, 120) ?? '---').padEnd(3, '.');
        this.db.run(`insert into support_tickets (id, name, contact, category, subject, status, ext_id, created_at, updated_at, resolved_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          tid, cut(t.name, 120), cut(t.contact, 200), cut(t.category, 40) ?? 'other', subject, STATUSES.includes(t.status) ? t.status : 'open', t.id,
          t.created_at ?? now, t.updated_at ?? now, t.resolved_at ?? null);
        n.tickets++;
      }
      for (const m of t.messages ?? []) {
        if (!isUuid(m?.id) || this.one('select 1 x from support_messages where ext_id = ?', m.id)) continue;
        const body = cut(m.body, 3000);
        if (!body) continue;
        this.db.run('insert into support_messages (id, ticket_id, is_staff, sender, body, ext_id, created_at) values (?, ?, ?, ?, ?, ?, ?)',
          crypto.randomUUID(), tid, m.is_staff ? 1 : 0, m.is_staff ? 'staff' : null, body, m.id, m.created_at ?? now);
        n.messages++;
      }
    }
    const st = this.importStudents(d.students, now);
    return { ...n, ...st, jobs };
  }

  // الطلاب ونشاطهم: كل حساب بيتربط بطالب موجود (بـ user_id، أو الإيميل، أو التليفون)، ولو مش موجود بيتعمل طالب جديد بإيميل دخول من غير كلمة مرور
  private importStudents(list: any, now: string) {
    const n = { students_matched: 0, students_created: 0, attempts: 0, answers: 0, progress: 0, notes: 0, review: 0, study_days: 0 };
    if (!Array.isArray(list)) return n;
    for (const p of list) {
      if (!isUuid(p?.id)) continue;
      const email = typeof p.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim()) ? p.email.trim().toLowerCase() : null;
      const phone = typeof p.phone === 'string' && /^\+[1-9][0-9]{7,14}$/.test(p.phone.replace(/[\s-]/g, '')) ? p.phone.replace(/[\s-]/g, '') : null;
      let sid: string | undefined = this.mapped('student', p.id)
        ?? this.one('select id from students where user_id = ?', p.id)?.id
        ?? (email ? this.one('select student_id id from student_logins where email = ?', email)?.id : undefined)
        ?? (phone ? this.one('select id from students where phone = ? order by created_at limit 1', phone)?.id : undefined);
      if (sid && !this.one('select 1 x from students where id = ?', sid)) sid = undefined;
      const active = (p.attempts?.length ?? 0) + (p.progress?.length ?? 0) + (p.notes?.length ?? 0) + (p.review?.length ?? 0);
      if (!sid) {
        if (!active && !email) continue;
        sid = crypto.randomUUID();
        this.db.run('insert into students (id, full_name, phone, user_id, notes, created_at) values (?, ?, ?, ?, ?, ?)', sid,
          cut(p.full_name, 120) ?? email ?? 'Student', phone, this.one('select 1 x from students where user_id = ?', p.id) ? null : p.id, 'من التطبيق الحالي', now);
        n.students_created++;
      } else n.students_matched++;
      this.map('student', p.id, sid);
      if (email && !this.one('select 1 x from student_logins where student_id = ?', sid) && !this.one('select 1 x from student_logins where email = ?', email))
        this.db.run('insert into student_logins (student_id, email, created_at, updated_at) values (?, ?, ?, ?)', sid, email, now, now);

      for (const a of p.attempts ?? []) {
        if (!isUuid(a?.id) || this.mapped('attempt', a.id)) continue;
        const quiz = this.one('select id, course_id from quizzes where id = ?', this.mapped('quiz', String(a.quiz_id)) ?? '');
        if (!quiz) continue;
        const aid = crypto.randomUUID();
        this.db.run(`insert into quiz_attempts (id, quiz_id, course_id, student_id, kind, score, total_points, percent, passed, submitted_at) values (?, ?, ?, ?, 'app', ?, ?, ?, ?, ?)`,
          aid, quiz.id, quiz.course_id, sid, Number(a.score) || 0, Number(a.total_points) || 0, Number(a.percent) || 0, a.passed ? 1 : 0, a.submitted_at ?? now);
        this.map('attempt', a.id, aid);
        n.attempts++;
        for (const w of a.answers ?? []) {
          const q = this.one('select id from quiz_questions where quiz_id = ? and ext_id = ?', quiz.id, String(w.question_id));
          if (!q) continue;
          this.db.run('insert or ignore into quiz_answers (attempt_id, question_id, course_id, student_id, points_awarded, is_correct, response) values (?, ?, ?, ?, ?, ?, ?)',
            aid, q.id, quiz.course_id, sid, Number(w.points) || 0, w.is_correct ? 1 : 0, w.selected == null ? null : JSON.stringify(w.selected));
          n.answers++;
        }
      }
      for (const g of p.progress ?? []) {
        const tid = this.alive('topics', this.mapped('topic', String(g.lesson_id)));
        if (!tid) continue;
        const int = (v: unknown) => Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0;
        this.db.run(`insert into topic_progress (student_id, topic_id, position_seconds, duration_seconds, watched_seconds, completed, completed_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?)
          on conflict (student_id, topic_id) do update set position_seconds = excluded.position_seconds, duration_seconds = excluded.duration_seconds,
            watched_seconds = max(topic_progress.watched_seconds, excluded.watched_seconds), completed = max(topic_progress.completed, excluded.completed),
            completed_at = coalesce(topic_progress.completed_at, excluded.completed_at), updated_at = excluded.updated_at`,
          sid, tid, int(g.position), g.duration == null ? null : int(g.duration), int(g.watched), g.completed ? 1 : 0, g.completed_at ?? null, g.updated_at ?? now);
        n.progress++;
      }
      for (const x of p.notes ?? []) {
        const body = cut(x.body, 5000);
        if (!isUuid(x?.id) || !body || this.one('select 1 x from student_notes where ext_id = ?', x.id)) continue;
        this.db.run(`insert into student_notes (id, student_id, topic_id, kind, position_seconds, page, body, ext_id, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          crypto.randomUUID(), sid, this.alive('topics', this.mapped('topic', String(x.lesson_id))) ?? null, cut(x.kind, 20) ?? 'video',
          Number.isInteger(x.position) ? x.position : null, Number.isInteger(x.page) ? x.page : null, body, x.id, x.created_at ?? now, x.updated_at ?? now);
        n.notes++;
      }
      for (const r of p.review ?? []) {
        const q = this.one('select id from quiz_questions where ext_id = ? order by sort limit 1', String(r.question_id));
        if (!q) continue;
        this.db.run(`insert into review_state (student_id, question_id, box, next_review_at, attempts, last_result, updated_at) values (?, ?, ?, ?, ?, ?, ?)
          on conflict (student_id, question_id) do update set box = excluded.box, next_review_at = excluded.next_review_at, attempts = excluded.attempts,
            last_result = excluded.last_result, updated_at = excluded.updated_at`,
          sid, q.id, Number.isInteger(r.box) ? r.box : 1, r.next_review_at ?? null, Number.isInteger(r.attempts) ? r.attempts : 0,
          r.last_result == null ? null : (r.last_result === true || r.last_result === 1 || r.last_result === 'correct' ? 1 : 0), r.updated_at ?? now);
        n.review++;
      }
      for (const day of p.study_days ?? []) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day?.day))) continue;
        this.db.run('insert into study_days (student_id, day, seconds) values (?, ?, ?) on conflict (student_id, day) do update set seconds = max(study_days.seconds, excluded.seconds)',
          sid, day.day, Math.max(0, Math.round(Number(day.seconds) || 0)));
        n.study_days++;
      }
    }
    return n;
  }

  // بعد ما الـ Worker ينسخ ملف أو صورة على R2
  app_import_file(a: { p_job: any; p_key: string; p_size: number }) {
    const j = a.p_job ?? {};
    const course = isUuid(j.course) && this.one('select id from courses where id = ?', j.course);
    if (!course) fail('not_found');
    if (j.kind === 'file') {
      if (this.alive('content_files', this.mapped('file', String(j.ext_id)))) return { done: 'exists' };
      if (!new RegExp(`^content/${course.id}/[0-9a-f-]{36}\\.pdf$`).test(a.p_key)) fail('bad_key');
      const id = crypto.randomUUID();
      this.db.run('insert into content_files (id, course_id, chapter_id, topic_id, title, r2_key, size, sort, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, course.id, j.chapter || null, j.topic || null, cut(j.title, 200) ?? 'File', a.p_key, Number(a.p_size) || 0, Number(j.sort) || 0, this.nowIso());
      this.map('file', String(j.ext_id), id);
      return { done: 'file', id };
    }
    if (j.kind === 'image') {
      if (!new RegExp(`^qbank/${course.id}/[0-9a-f]{64}\\.(png|jpe?g|webp)$`).test(a.p_key)) fail('bad_key');
      this.map('image', String(j.ext_id), a.p_key);
      this.db.run('update quiz_questions set image_key = ? where src_image = ? and course_id = ?', a.p_key, String(j.ext_id), course.id);
      return { done: 'image' };
    }
    return fail('bad_import');
  }
}
