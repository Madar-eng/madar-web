#!/usr/bin/env node
// نسخة من محتوى التطبيق الحالي على Supabase **التجربة بس** (madar-staging) لملف JSON، عشان يتنسخ على Cloudflare (نسخة التجربة)
// من قسم «المحتوى» ← «نسخ محتوى التطبيق الحالي».
// قراية بس: `supabase db query --read-only` على مشروع التجربة، والمشروع مكتوب هنا ثابت. الإنتاج ممنوع.
// المحتوى (المواد والفصول والمواضيع والملفات والكويزات) + الإعدادات + تذاكر الدعم.
//   node scripts/export-supabase-staging.mjs [ملف الناتج]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { homedir, tmpdir } from 'node:os';

const STAGING = 'dpbakjkchjwqtehekuci';            // madar-staging
const PROD = 'dkuxxestxjmlplhodayi';
if (STAGING === PROD) throw new Error('prod');
const CLI = `${homedir()}/development/tools/supabase-cli/supabase`;
const out = process.argv[2] ?? `${homedir()}/madar/cf_import/app-content-staging.json`;

const SQL = `
select json_build_object(
  'courses', (select coalesce(json_agg(c order by c.sort), '[]') from (
    select c.id, c.code, c.title_en title, c.title_ar, c.instructor, coalesce(c.description_en, c.short_description) description, c.is_published published, c.sort_order sort,
      (select coalesce(json_agg(json_build_object('id', h.id, 'title', h.title_en, 'title_ar', h.title_ar, 'sort', h.sort_order, 'published', h.is_published) order by h.sort_order), '[]')
         from chapters h where h.course_id = c.id) chapters,
      (select coalesce(json_agg(json_build_object('id', l.id, 'chapter_id', l.chapter_id, 'group_id', l.group_id, 'title', l.title_en, 'title_ar', l.title_ar,
          'video_provider', case when l.video_source = 'youtube' and l.youtube_id is not null then 'youtube' when l.vdocipher_video_id is not null then 'vdocipher' end,
          'video_id', case when l.video_source = 'youtube' then l.youtube_id else l.vdocipher_video_id end,
          'duration_seconds', l.duration_seconds, 'published', l.is_published, 'sort', l.sort_order) order by l.sort_order), '[]')
         from lessons l where l.course_id = c.id) lessons,
      (select coalesce(json_agg(json_build_object('id', f.id, 'lesson_id', f.lesson_id, 'chapter_id', f.chapter_id, 'title', coalesce(f.title_en, f.title_ar),
          'r2_key', f.r2_key, 'size', f.size_bytes, 'mime', f.mime, 'kind', f.kind, 'sort', f.sort_order, 'published', f.is_published) order by f.sort_order), '[]')
         from lesson_files f left join lessons l on l.id = f.lesson_id left join chapters h on h.id = f.chapter_id
         where coalesce(l.course_id, h.course_id) = c.id) files,
      (select coalesce(json_agg(json_build_object('id', z.id, 'lesson_id', z.lesson_id, 'title', z.title, 'status', z.status, 'time_limit_minutes', z.time_limit_minutes,
          'pass_percent', z.pass_percent, 'max_attempts', z.max_attempts, 'shuffle', z.shuffle,
          'questions', (select coalesce(json_agg(json_build_object('id', q.id, 'text', q.question_text, 'explain', q.explanation, 'options', q.options,
              'correct', q.correct_option, 'points', q.points, 'type', q.question_type, 'difficulty', q.difficulty, 'image_key', q.image_key) order by q.question_order), '[]')
            from quiz_questions q where q.quiz_id = z.id)) order by z.created_at), '[]')
         from quizzes z where z.course_id = c.id) quizzes
    from courses c) c),
  'settings', (select coalesce(json_object_agg(key, value), '{}') from app_settings),
  'support', (select coalesce(json_agg(t order by t.created_at), '[]') from (
    select t.id, p.full_name name, p.email contact, t.category, t.subject, t.status, t.created_at, t.updated_at, t.resolved_at,
      (select coalesce(json_agg(json_build_object('id', m.id, 'is_staff', m.is_staff, 'body', m.body, 'created_at', m.created_at) order by m.created_at), '[]')
         from support_messages m where m.ticket_id = t.id) messages
    from support_tickets t left join profiles p on p.id = t.user_id) t)
) data`;

const raw = execFileSync(CLI, ['db', 'query', `--remote=${STAGING}`, '--read-only', '--output-format', 'json', SQL], { encoding: 'utf8', maxBuffer: 64 << 20, cwd: tmpdir() });
const json = JSON.parse(raw.slice(raw.indexOf('{')));
let data = json.rows[0].data;
if (typeof data === 'string') data = JSON.parse(data);
const doc = { format: 'madar-app-content', version: 1, source: 'supabase-staging', exported_at: new Date().toISOString(), ...data };
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(doc));
const n = (k) => doc.courses.reduce((s, c) => s + c[k].length, 0);
console.log(`✅ ${out}\n  ${doc.courses.length} مادة، ${n('chapters')} فصل، ${n('lessons')} موضوع، ${n('files')} ملف، ${n('quizzes')} كويز، ${Object.keys(doc.settings).length} إعداد، ${doc.support.length} تذكرة دعم`);
