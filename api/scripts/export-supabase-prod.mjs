#!/usr/bin/env node
// نسخة من بيانات التطبيق الحالي على Supabase **الإنتاج** لملف JSON، عشان تتنسخ على Cloudflare **التجربة** بس.
// أحمد وافق 16 ديسمبر: «موافق، اقرا ونسخ لـ Cloudflare التجربة». قراية بس: `--read-only`، ومفيش أي كتابة على الإنتاج.
// المحتوى (المواد والمواضيع بالفيديو والكويزات) + الطلاب ونشاطهم (المحاولات والإجابات والتقدّم والملاحظات والمراجعة).
// الملف فيه أسماء وإيميلات حقيقية: بيتحفظ في ~/madar/cf_import (برّه git) وما يترفعش على أي مكان غير لوحة التجربة.
//   node scripts/export-supabase-prod.mjs [ملف الناتج]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { homedir, tmpdir } from 'node:os';

const PROD = 'dkuxxestxjmlplhodayi';
const CLI = `${homedir()}/development/tools/supabase-cli/supabase`;
const out = process.argv[2] ?? `${homedir()}/madar/cf_import/app-prod.json`;

const SQL = `
select json_build_object(
  'courses', (select coalesce(json_agg(c order by c.sort), '[]') from (
    select c.id, c.code, c.title_en title, c.title_ar, c.instructor, c.short_description description, (c.status = 'published' or c.is_published) published, c.sort_order sort,
      (select coalesce(json_agg(json_build_object('id', l.id, 'title', l.title_en, 'title_ar', l.title_ar,
          'video_provider', case when l.video_source = 'youtube' and l.youtube_id is not null then 'youtube' when l.vdocipher_video_id is not null then 'vdocipher' end,
          'video_id', case when l.video_source = 'youtube' then l.youtube_id else l.vdocipher_video_id end,
          'duration_seconds', l.duration_seconds, 'published', (l.status = 'published' or l.is_published), 'sort', l.sort_order) order by l.sort_order), '[]')
         from lessons l where l.course_id = c.id) lessons,
      (select coalesce(json_agg(json_build_object('id', z.id, 'lesson_id', z.lesson_id, 'title', z.title, 'status', z.status, 'time_limit_minutes', z.time_limit_minutes,
          'pass_percent', z.pass_percent, 'max_attempts', z.max_attempts, 'shuffle', z.shuffle,
          'questions', (select coalesce(json_agg(json_build_object('id', q.id, 'text', q.question_text, 'explain', q.explanation, 'options', q.options,
              'correct', q.correct_option, 'points', q.points, 'type', q.question_type, 'difficulty', q.difficulty) order by q.question_order), '[]')
            from quiz_questions q where q.quiz_id = z.id)) order by z.created_at), '[]')
         from quizzes z where z.course_id = c.id) quizzes
    from courses c) c),
  'students', (select coalesce(json_agg(s order by s.created_at), '[]') from (
    select p.id, p.email, p.full_name, p.phone, p.is_admin, p.created_at,
      (select coalesce(json_agg(json_build_object('id', a.id, 'quiz_id', a.quiz_id, 'score', a.score, 'total_points', a.total_points, 'percent', a.percent,
          'passed', a.passed, 'submitted_at', a.submitted_at,
          'answers', (select coalesce(json_agg(json_build_object('question_id', w.question_id, 'selected', w.selected_option, 'is_correct', w.is_correct,
              'points', w.points_awarded)), '[]') from quiz_answers w where w.attempt_id = a.id)) order by a.submitted_at), '[]')
         from quiz_attempts a where a.student_id = p.id and a.submitted_at is not null) attempts,
      (select coalesce(json_agg(json_build_object('lesson_id', g.lesson_id, 'position', g.position_seconds, 'duration', g.duration_seconds,
          'watched', g.watched_seconds, 'completed', g.completed, 'completed_at', g.completed_at, 'updated_at', g.updated_at)), '[]')
         from lesson_progress g where g.user_id = p.id) progress,
      (select coalesce(json_agg(json_build_object('id', n.id, 'lesson_id', n.lesson_id, 'kind', n.kind, 'position', n.position_seconds, 'page', n.page,
          'body', n.body, 'created_at', n.created_at, 'updated_at', n.updated_at)), '[]')
         from notes n where n.user_id = p.id) notes,
      (select coalesce(json_agg(json_build_object('question_id', r.question_id, 'box', r.box, 'next_review_at', r.next_review_at, 'attempts', r.attempts,
          'last_result', r.last_result, 'updated_at', r.updated_at)), '[]')
         from review_state r where r.user_id = p.id) review,
      (select coalesce(json_agg(json_build_object('day', d.day, 'seconds', d.seconds)), '[]') from study_days d where d.user_id = p.id) study_days
    from profiles p) s),
  'settings', (select coalesce(json_object_agg(key, value), '{}') from app_settings)
) data`;

const raw = execFileSync(CLI, ['db', 'query', `--remote=${PROD}`, '--read-only', '--output-format', 'json', SQL], { encoding: 'utf8', maxBuffer: 64 << 20, cwd: tmpdir() });
const json = JSON.parse(raw.slice(raw.indexOf('{')));
if (json.error) throw new Error(JSON.stringify(json.error));
let data = json.rows[0].data;
if (typeof data === 'string') data = JSON.parse(data);

// الإنتاج ما فيهوش فصول: كل مادة بياخد مواضيعها فصل واحد «Lessons» (id ثابت من id المادة، عشان النسخ يتعاد من غير تكرار)
const uuidOf = (s) => { const h = createHash('sha256').update(s).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
for (const c of data.courses) {
  const ch = uuidOf(`chapter:${c.id}`);
  c.chapters = c.lessons.length ? [{ id: ch, title: 'Lessons', sort: 0, published: true }] : [];
  for (const l of c.lessons) l.chapter_id = ch;
  c.files = [];   // ملف الإنتاج الوحيد على Supabase Storage مش R2، فمش بيتنسخ هنا
}
const doc = { format: 'madar-app-content', version: 1, source: 'supabase-prod', exported_at: new Date().toISOString(), ...data, support: [] };
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(doc), { mode: 0o600 });
const n = (k) => doc.courses.reduce((s, c) => s + c[k].length, 0);
const m = (k) => doc.students.reduce((s, x) => s + x[k].length, 0);
console.log(`✅ ${out}\n  ${doc.courses.length} مادة، ${n('lessons')} موضوع (${doc.courses.flatMap(c => c.lessons).filter(l => l.video_id).length} بفيديو)، ${n('quizzes')} كويز`);
console.log(`  ${doc.students.length} حساب، ${m('attempts')} محاولة، ${m('progress')} تقدّم، ${m('notes')} ملاحظة، ${m('review')} مراجعة، ${m('study_days')} يوم مذاكرة`);
