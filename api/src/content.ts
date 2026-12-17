// المحتوى على Cloudflare (قسم «المحتوى» في اللوحة الجديدة، tasks/PLAN_cloudflare.md):
// مادة ← فصل ← موضوع، وملفات PDF على R2 للمادة أو الفصل أو الموضوع، وفيديو اختياري (VdoCipher أو YouTube).
// تسجيلات المجموعات = موضوع مربوط بمجموعة (group_id)، بيظهر جوه المادة في قسم لوحده.
// المحتوى إنجليزي (قرار 10 ديسمبر)، والعنوان العربي اختياري. الحذف ناعم (deleted_at)، والملف بيفضل على R2.
// على نفس قاعدة الحسابات (Durable Object واحد)، فبيدخل في النسخة الليلية والرجوع منها.
import { BillingError, type Db } from './billing.ts';

const fail = (code: string): never => { throw new BillingError(code); };
const isUuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const clean = (s: unknown, max: number, code = 'bad_title', required = true): string | null => {
  const t = String(s ?? '').trim().replace(/\s+/g, ' ');
  if (!t) { if (required) fail(code); return null; }
  if ([...t].length > max) fail(code);
  return t;
};
const bool = (v: unknown) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

// كود VdoCipher (32 حرف hex) أو رابط/كود YouTube (11 حرف)
export function parseVideo(provider: unknown, raw: unknown): { provider: string | null; id: string | null } {
  const v = String(raw ?? '').trim();
  if (!v) return { provider: null, id: null };
  if (provider === 'vdocipher' || (!provider && /^[0-9a-f]{32}$/i.test(v))) {
    if (!/^[0-9a-f]{32}$/i.test(v)) fail('bad_video');
    return { provider: 'vdocipher', id: v.toLowerCase() };
  }
  const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/.exec(v) ?? /^([A-Za-z0-9_-]{11})$/.exec(v);
  if (!m) fail('bad_video');
  return { provider: 'youtube', id: m![1] };
}

export class Content {
  private db: Db; private nowIso: () => string;
  constructor(db: Db, nowIso: () => string) { this.db = db; this.nowIso = nowIso; }
  private one(sql: string, ...a: unknown[]) { return this.db.all(sql, ...a)[0]; }
  private course(id: unknown) { const c = isUuid(id) && this.one('select * from courses where id = ? and deleted_at is null', id); if (!c) fail('not_found'); return c; }
  private chapter(id: unknown, course?: string) {
    const c = isUuid(id) && this.one('select * from chapters where id = ? and deleted_at is null', id);
    if (!c || (course && c.course_id !== course)) fail('not_found');
    return c;
  }
  private nextSort(sql: string, ...a: unknown[]) { return (this.one(`select coalesce(max(sort), -1) + 1 n from ${sql}`, ...a)?.n ?? 0) as number; }

  // ---------------------------------------------------------------- قراءة
  content_courses() {
    return this.db.all(`select c.id, c.code, c.title, c.title_ar, c.instructor, c.published,
        (select count(*) from chapters h where h.course_id = c.id and h.deleted_at is null) chapters,
        (select count(*) from topics t where t.course_id = c.id and t.deleted_at is null and t.group_id is null) topics,
        (select count(*) from topics t where t.course_id = c.id and t.deleted_at is null and t.group_id is null and t.published = 1) published_topics,
        (select count(*) from topics t where t.course_id = c.id and t.deleted_at is null and t.video_id is not null) videos,
        (select count(*) from content_files f where f.course_id = c.id and f.deleted_at is null) files,
        (select count(*) from topics t where t.course_id = c.id and t.deleted_at is null and t.group_id is not null) recordings,
        (select count(*) from class_groups g where g.course_id = c.id and g.is_active = 1) groups
      from courses c where c.deleted_at is null order by c.sort, c.created_at`);
  }
  content_course(a: { p_course: string }) {
    const c = this.course(a.p_course);
    const files = this.db.all(`select id, chapter_id, topic_id, title, size, r2_key, created_at from content_files
      where course_id = ? and deleted_at is null order by sort, created_at`, c.id)
      .map(f => ({ id: f.id, chapter_id: f.chapter_id, topic_id: f.topic_id, title: f.title, size: f.size, url: '/api/' + f.r2_key, created_at: f.created_at }));
    const topics = this.db.all(`select t.id, t.chapter_id, t.group_id, g.title group_title, t.title, t.title_ar, t.video_provider, t.video_id,
        t.duration_seconds, t.free_preview, t.published, t.created_at
      from topics t left join class_groups g on g.id = t.group_id where t.course_id = ? and t.deleted_at is null order by t.sort, t.created_at`, c.id)
      .map(t => ({ ...t, files: files.filter(f => f.topic_id === t.id) }));
    const chapters = this.db.all('select id, title, title_ar from chapters where course_id = ? and deleted_at is null order by sort, created_at', c.id)
      .map(h => ({ ...h, files: files.filter(f => f.chapter_id === h.id && !f.topic_id), topics: topics.filter(t => t.chapter_id === h.id && !t.group_id) }));
    return {
      course: { id: c.id, code: c.code, title: c.title, title_ar: c.title_ar, instructor: c.instructor, description: c.description, published: c.published },
      chapters,
      loose: topics.filter(t => !t.chapter_id && !t.group_id),
      course_files: files.filter(f => !f.chapter_id && !f.topic_id),
      recordings: topics.filter(t => t.group_id),
      groups: this.db.all('select id, title, is_active from class_groups where course_id = ? order by is_active desc, title', c.id),
    };
  }

  // ---------------------------------------------------------------- كتابة
  course_save(a: { p_id?: string; p_code?: string; p_title: string; p_title_ar?: string; p_instructor?: string; p_description?: string; p_published?: boolean }) {
    const v = {
      code: clean(a.p_code, 40, 'bad_code', false), title: clean(a.p_title, 200)!, title_ar: clean(a.p_title_ar, 200, 'bad_title', false),
      instructor: clean(a.p_instructor, 120, 'bad_title', false), description: clean(a.p_description, 2000, 'bad_title', false), published: bool(a.p_published),
    };
    if (a.p_id) {
      const c = this.course(a.p_id);
      this.db.run('update courses set code = ?, title = ?, title_ar = ?, instructor = ?, description = ?, published = ? where id = ?',
        v.code, v.title, v.title_ar, v.instructor, v.description, v.published, c.id);
      return { id: c.id };
    }
    const id = crypto.randomUUID();
    this.db.run('insert into courses (id, code, title, title_ar, instructor, description, published, sort, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, v.code, v.title, v.title_ar, v.instructor, v.description, v.published, this.nextSort('courses where deleted_at is null'), this.nowIso());
    return { id };
  }
  course_delete(a: { p_id: string }) {
    const c = this.course(a.p_id);
    if (this.one('select 1 x from topics where course_id = ? and deleted_at is null', c.id) || this.one('select 1 x from content_files where course_id = ? and deleted_at is null', c.id)) fail('not_empty');
    this.db.run('update courses set deleted_at = ? where id = ?', this.nowIso(), c.id);
    return { deleted: true };
  }
  chapter_save(a: { p_id?: string; p_course?: string; p_title: string; p_title_ar?: string }) {
    const title = clean(a.p_title, 200)!, title_ar = clean(a.p_title_ar, 200, 'bad_title', false);
    if (a.p_id) {
      const h = this.chapter(a.p_id);
      this.db.run('update chapters set title = ?, title_ar = ? where id = ?', title, title_ar, h.id);
      return { id: h.id };
    }
    const c = this.course(a.p_course);
    const id = crypto.randomUUID();
    this.db.run('insert into chapters (id, course_id, title, title_ar, sort, created_at) values (?, ?, ?, ?, ?, ?)',
      id, c.id, title, title_ar, this.nextSort('chapters where course_id = ? and deleted_at is null', c.id), this.nowIso());
    return { id };
  }
  chapter_delete(a: { p_id: string }) {
    const h = this.chapter(a.p_id);
    if (this.one('select 1 x from topics where chapter_id = ? and deleted_at is null', h.id) || this.one('select 1 x from content_files where chapter_id = ? and deleted_at is null', h.id)) fail('not_empty');
    this.db.run('update chapters set deleted_at = ? where id = ?', this.nowIso(), h.id);
    return { deleted: true };
  }
  // موضوع في شاشة واحدة: الفصل (أو فصل جديد)، العنوان، الفيديو اختياري، والنشر. الملفات بتترفع بعدها على الموضوع نفسه.
  // تسجيل مجموعة: p_group بدل الفصل.
  topic_save(a: { p_id?: string; p_course?: string; p_chapter?: string | null; p_new_chapter?: string; p_group?: string | null; p_title: string; p_title_ar?: string;
    p_video_provider?: string; p_video?: string; p_duration_minutes?: number; p_free_preview?: boolean; p_published?: boolean }) {
    const old = a.p_id ? (isUuid(a.p_id) && this.one('select * from topics where id = ? and deleted_at is null', a.p_id)) || fail('not_found') : null;
    const c = this.course(old ? old.course_id : a.p_course);
    let group: string | null = null, chapter: string | null = null;
    if (a.p_group) {
      if (!isUuid(a.p_group) || !this.one('select 1 x from class_groups where id = ?', a.p_group)) fail('group_not_found');
      group = a.p_group;
    }
    if (a.p_new_chapter && String(a.p_new_chapter).trim()) chapter = this.chapter_save({ p_course: c.id, p_title: a.p_new_chapter }).id;
    else if (a.p_chapter) chapter = this.chapter(a.p_chapter, c.id).id;
    if (!chapter && !group) fail('chapter_required');
    const title = clean(a.p_title, 200)!, title_ar = clean(a.p_title_ar, 200, 'bad_title', false);
    const vid = parseVideo(a.p_video_provider || null, a.p_video);
    const mins = Number(a.p_duration_minutes);
    const dur = a.p_duration_minutes == null || a.p_duration_minutes === ('' as any) ? null : Number.isFinite(mins) && mins >= 0 && mins <= 600 ? Math.round(mins * 60) : fail('bad_duration');
    const pub = bool(a.p_published), free = bool(a.p_free_preview);
    if (old) {
      const moved = old.chapter_id !== chapter || old.group_id !== group;
      this.db.run(`update topics set chapter_id = ?, group_id = ?, title = ?, title_ar = ?, video_provider = ?, video_id = ?, duration_seconds = ?,
          free_preview = ?, published = ?, sort = ? where id = ?`, chapter, group, title, title_ar, vid.provider, vid.id, dur, free, pub,
        moved ? this.nextSort('topics where course_id = ? and chapter_id is ? and group_id is ? and deleted_at is null', c.id, chapter, group) : old.sort, old.id);
      return { id: old.id, chapter_id: chapter };
    }
    const id = crypto.randomUUID();
    this.db.run(`insert into topics (id, course_id, chapter_id, group_id, title, title_ar, video_provider, video_id, duration_seconds, free_preview, published, sort, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, c.id, chapter, group, title, title_ar, vid.provider, vid.id, dur, free, pub,
      this.nextSort('topics where course_id = ? and chapter_id is ? and group_id is ? and deleted_at is null', c.id, chapter, group), this.nowIso());
    return { id, chapter_id: chapter };
  }
  topic_publish(a: { p_id: string; p_published: boolean }) {
    const t = isUuid(a.p_id) && this.one('select id from topics where id = ? and deleted_at is null', a.p_id);
    if (!t) fail('not_found');
    this.db.run('update topics set published = ? where id = ?', bool(a.p_published), t.id);
    return { id: t.id };
  }
  topic_delete(a: { p_id: string }) {
    const t = isUuid(a.p_id) && this.one('select id from topics where id = ? and deleted_at is null', a.p_id);
    if (!t) fail('not_found');
    const now = this.nowIso();
    this.db.run('update topics set deleted_at = ? where id = ?', now, t.id);
    this.db.run('update content_files set deleted_at = ? where topic_id = ? and deleted_at is null', now, t.id);
    return { deleted: true };
  }
  // الترتيب بالسحب: القايمة الجديدة كلها بالترتيب. للمواضيع p_chapter = الفصل اللي اتنقلت له.
  content_reorder(a: { p_kind: 'course' | 'chapter' | 'topic' | 'file'; p_ids: string[]; p_chapter?: string | null }) {
    const ids = Array.isArray(a.p_ids) ? a.p_ids : [];
    if (!ids.length || ids.length > 500 || !ids.every(isUuid) || new Set(ids).size !== ids.length) fail('bad_order');
    const table = { course: 'courses', chapter: 'chapters', topic: 'topics', file: 'content_files' }[a.p_kind] ?? fail('bad_order');
    const rows = this.db.all(`select * from ${table} where id in (${ids.map(() => '?').join(',')}) and deleted_at is null`, ...ids);
    if (rows.length !== ids.length) fail('not_found');
    if (a.p_kind !== 'course' && new Set(rows.map(r => r.course_id)).size !== 1) fail('bad_order');
    let chapter: string | null | undefined;
    if (a.p_kind === 'topic' && a.p_chapter !== undefined) {
      chapter = a.p_chapter ? this.chapter(a.p_chapter, rows[0].course_id).id : null;
      if (rows.some(r => r.group_id)) fail('bad_order');
      if (!chapter) fail('chapter_required');
    }
    ids.forEach((id, i) => {
      if (chapter !== undefined) this.db.run(`update ${table} set sort = ?, chapter_id = ? where id = ?`, i, chapter, id);
      else this.db.run(`update ${table} set sort = ? where id = ?`, i, id);
    });
    return { n: ids.length };
  }
  content_file_add(a: { p_course: string; p_chapter?: string | null; p_topic?: string | null; p_title: string; p_key: string; p_size: number }) {
    const c = this.course(a.p_course);
    let chapter: string | null = null, topic: string | null = null;
    if (a.p_topic) {
      const t = isUuid(a.p_topic) && this.one('select * from topics where id = ? and deleted_at is null', a.p_topic);
      if (!t || t.course_id !== c.id) fail('not_found');
      topic = t.id; chapter = t.chapter_id;
    } else if (a.p_chapter) chapter = this.chapter(a.p_chapter, c.id).id;
    if (typeof a.p_key !== 'string' || !new RegExp(`^content/${c.id}/[0-9a-f-]{36}\\.pdf$`).test(a.p_key)) fail('bad_file');
    const title = clean(String(a.p_title ?? '').replace(/\.pdf$/i, ''), 200)!;
    const id = crypto.randomUUID();
    this.db.run('insert into content_files (id, course_id, chapter_id, topic_id, title, r2_key, size, sort, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, c.id, chapter, topic, title, a.p_key, Math.max(0, Math.round(Number(a.p_size) || 0)),
      this.nextSort('content_files where course_id = ? and chapter_id is ? and topic_id is ? and deleted_at is null', c.id, chapter, topic), this.nowIso());
    return { id };
  }
  // ---------------------------------------------------------------- ملف المحتوى بمعرّفات ثابتة (17 ديسمبر)
  // {format:'madar-content', version:1, course:'AECH 2142', chapters:[{id, title, title_ar?, files?:[{id, title}],
  //   topics:[{id, title, title_ar?, video?, duration_minutes?, published?, files?:[{id, title}]}]}]}
  // المعرّف (id) ثابت عند المصدر: نفس المعرّف = نفس الفصل أو الموضوع أو الملف هنا، فإعادة الرفع بتحدّث ومش بتكرر،
  // والطالب بيفضل محتفظ بتقدّمه وملاحظاته. اللي مش في الملف ما بيتمسحش (بيتعد في not_in_file بس).
  private ext(course: string, kind: string, id: string) {
    return this.one('select local_id from import_map where source = ? and kind = ? and ext_id = ?', 'content:' + course, kind, id)?.local_id as string | undefined;
  }
  private setExt(course: string, kind: string, id: string, local: string) {
    this.db.run('insert or replace into import_map (source, kind, ext_id, local_id) values (?, ?, ?, ?)', 'content:' + course, kind, id, local);
  }
  content_sync(a: { p_doc: any }) {
    const d = a?.p_doc;
    if (d?.format !== 'madar-content' || d.version !== 1 || !Array.isArray(d.chapters)) fail('bad_import');
    const n = String(d.course ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const c = n && this.db.all('select * from courses where deleted_at is null and code is not null').find(r => String(r.code).toUpperCase().replace(/[^A-Z0-9]/g, '') === n);
    if (!c) fail('course_not_found');
    const idOk = (x: unknown) => typeof x === 'string' && /^[A-Za-z0-9._-]{1,120}$/.test(x);
    const seen = new Set<string>();
    const uniq = (kind: string, x: unknown) => { if (!idOk(x) || seen.has(kind + ':' + x)) fail('bad_id'); seen.add(kind + ':' + x); return x as string; };
    const out = { chapters_added: 0, chapters_updated: 0, topics_added: 0, topics_updated: 0, files_declared: 0, files_missing: [] as string[], not_in_file: 0 };
    const now = this.nowIso(), kept = new Set<string>();
    const slot = (f: any, chapter: string, topic: string | null, sort: number) => {
      const id = uniq('file', f?.id);
      const title = clean(f.title ?? id, 200)!;
      this.db.run(`insert into content_slots (course_id, ext_id, chapter_id, topic_id, title, sort) values (?, ?, ?, ?, ?, ?)
        on conflict (course_id, ext_id) do update set chapter_id = excluded.chapter_id, topic_id = excluded.topic_id, title = excluded.title, sort = excluded.sort`,
        c.id, id, chapter, topic, title, sort);
      out.files_declared++;
      const fid = this.ext(c.id, 'file', id);
      const row = fid && this.one('select id from content_files where id = ? and deleted_at is null', fid);
      if (row) this.db.run('update content_files set chapter_id = ?, topic_id = ?, title = ?, sort = ? where id = ?', chapter, topic, title, sort, row.id);
      else out.files_missing.push(id);
    };
    d.chapters.forEach((h: any, hi: number) => {
      const hid = uniq('chapter', h?.id);
      const title = clean(h.title, 200)!, title_ar = clean(h.title_ar, 200, 'bad_title', false);
      let ch = this.ext(c.id, 'chapter', hid);
      if (ch && !this.one('select 1 x from chapters where id = ? and deleted_at is null', ch)) ch = undefined;
      if (ch) { this.db.run('update chapters set title = ?, title_ar = ?, sort = ? where id = ?', title, title_ar, hi, ch); out.chapters_updated++; }
      else {
        ch = crypto.randomUUID();
        this.db.run('insert into chapters (id, course_id, title, title_ar, sort, created_at) values (?, ?, ?, ?, ?, ?)', ch, c.id, title, title_ar, hi, now);
        this.setExt(c.id, 'chapter', hid, ch); out.chapters_added++;
      }
      (Array.isArray(h.files) ? h.files : []).forEach((f: any, i: number) => slot(f, ch!, null, i));
      (Array.isArray(h.topics) ? h.topics : []).forEach((t: any, ti: number) => {
        const tid = uniq('topic', t?.id);
        let tp = this.ext(c.id, 'topic', tid);
        const prev = tp ? this.one('select * from topics where id = ? and deleted_at is null', tp) : null;
        if (!prev) tp = undefined;
        // video: غايب = زي ما هو، null = من غير فيديو، نص = رابط يوتيوب أو معرّف VdoCipher (زي اللوحة)
        const vid = t.video === undefined ? (prev ? { provider: prev.video_provider, id: prev.video_id } : { provider: null, id: null })
          : t.video === null ? { provider: null, id: null } : parseVideo(t.video_provider || null, t.video);
        const mins = Number(t.duration_minutes);
        const dur = t.duration_minutes == null ? prev?.duration_seconds ?? null : Number.isFinite(mins) && mins >= 0 && mins <= 600 ? Math.round(mins * 60) : fail('bad_duration');
        const pub = t.published === undefined ? (prev ? prev.published : 1) : bool(t.published);
        const tt = clean(t.title, 200)!, ta = clean(t.title_ar, 200, 'bad_title', false);
        if (prev) {
          this.db.run(`update topics set chapter_id = ?, group_id = null, title = ?, title_ar = ?, video_provider = ?, video_id = ?, duration_seconds = ?, published = ?, sort = ? where id = ?`,
            ch, tt, ta, vid.provider, vid.id, dur, pub, ti, tp);
          out.topics_updated++;
        } else {
          tp = crypto.randomUUID();
          this.db.run(`insert into topics (id, course_id, chapter_id, group_id, title, title_ar, video_provider, video_id, duration_seconds, free_preview, published, sort, created_at)
            values (?, ?, ?, null, ?, ?, ?, ?, ?, 0, ?, ?, ?)`, tp, c.id, ch, tt, ta, vid.provider, vid.id, dur, pub, ti, now);
          this.setExt(c.id, 'topic', tid, tp); out.topics_added++;
        }
        kept.add(tp!);
        (Array.isArray(t.files) ? t.files : []).forEach((f: any, i: number) => slot(f, ch!, tp!, i));
      });
    });
    out.not_in_file = this.db.all('select id from topics where course_id = ? and deleted_at is null and group_id is null', c.id).filter(r => !kept.has(r.id)).length;
    return { course_id: c.id, course_code: c.code, ...out };
  }
  // رفع PDF لمعرّف ثابت: أول مرة بيتعمل في المكان اللي ملف المحتوى حدّده، وبعد كده بيستبدل الملف القديم في مكانه (نفس المعرّف عند الطالب)
  content_file_put(a: { p_course: string; p_file: string; p_key: string; p_size: number }) {
    const c = this.course(a.p_course);
    if (typeof a.p_key !== 'string' || !new RegExp(`^content/${c.id}/[0-9a-f-]{36}\\.pdf$`).test(a.p_key)) fail('bad_file');
    const s = this.one('select * from content_slots where course_id = ? and ext_id = ?', c.id, a.p_file);
    if (!s) fail('file_not_declared');
    const size = Math.max(0, Math.round(Number(a.p_size) || 0));
    const fid = this.ext(c.id, 'file', s.ext_id);
    const row = fid && this.one('select * from content_files where id = ? and deleted_at is null', fid);
    if (row) {
      this.db.run('update content_files set r2_key = ?, size = ?, title = ?, chapter_id = ?, topic_id = ? where id = ?', a.p_key, size, s.title, s.chapter_id, s.topic_id, row.id);
      return { id: row.id, replaced: true, old_key: row.r2_key };
    }
    const id = crypto.randomUUID();
    this.db.run('insert into content_files (id, course_id, chapter_id, topic_id, title, r2_key, size, sort, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, c.id, s.chapter_id, s.topic_id, s.title, a.p_key, size, s.sort, this.nowIso());
    this.setExt(c.id, 'file', s.ext_id, id);
    return { id, replaced: false, old_key: null };
  }
  content_file_update(a: { p_id: string; p_title?: string; p_delete?: boolean }) {
    const f = isUuid(a.p_id) && this.one('select * from content_files where id = ? and deleted_at is null', a.p_id);
    if (!f) fail('not_found');
    if (a.p_delete) { this.db.run('update content_files set deleted_at = ? where id = ?', this.nowIso(), f.id); return { deleted: true }; }
    this.db.run('update content_files set title = ? where id = ?', clean(a.p_title, 200), f.id);
    return { id: f.id };
  }
  // ربط مجموعة بمادة (عشان تسجيلاتها، وتقسيم شاشة الطالب بالمادة بعدين)
  group_set_course(a: { p_group: string; p_course: string | null }) {
    if (!isUuid(a.p_group) || !this.one('select 1 x from class_groups where id = ?', a.p_group)) fail('group_not_found');
    const c = a.p_course ? this.course(a.p_course).id : null;
    this.db.run('update class_groups set course_id = ? where id = ?', c, a.p_group);
    return { id: a.p_group, course_id: c };
  }
}
