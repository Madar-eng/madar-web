// المحتوى: مادة ← فصل ← موضوع، والملفات، والترتيب، وتسجيلات المجموعة
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './nodedb.ts';
import { parseVideo } from '../src/content.ts';

test('المحتوى', () => {
  const { rpc, fails } = harness();
  const ok = (c: boolean, m: string) => assert.ok(c, m);
  ok(parseVideo(null, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3').id === 'dQw4w9WgXcQ' && parseVideo(null, 'youtu.be/dQw4w9WgXcQ').provider === 'youtube'
    && parseVideo(null, 'A1B2C3D4E5F6A7B8C9D0E1F2A3B4C5D6').id === 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6', 'روابط الفيديو');
  ok(fails('course_save', { p_title: ' ' }, 'bad_title'), 'المادة محتاجة اسم');
  const c = (rpc('course_save', { p_code: 'AECH 2142', p_title: 'Basic Fluid Mechanics' }) as any).id;
  ok(fails('topic_save', { p_course: c, p_title: 'X' }, 'chapter_required'), 'الموضوع محتاج فصل');
  const t1: any = rpc('topic_save', { p_course: c, p_new_chapter: 'Ch1 · Fluid Properties', p_title: 'Density', p_video: 'https://youtu.be/dQw4w9WgXcQ', p_published: true });
  const h1 = t1.chapter_id;
  const t2: any = rpc('topic_save', { p_course: c, p_chapter: h1, p_title: 'Viscosity' });
  ok(fails('topic_save', { p_course: c, p_chapter: h1, p_title: 'Bad', p_video: 'not a video' }, 'bad_video'), 'كود فيديو غلط');
  const h2 = (rpc('chapter_save', { p_course: c, p_title: 'Ch2 · Statics' }) as any).id;
  rpc('content_file_add', { p_course: c, p_topic: t1.id, p_title: 'density-summary.pdf', p_key: `content/${c}/${crypto.randomUUID()}.pdf`, p_size: 2048 });
  ok(fails('content_file_add', { p_course: c, p_title: 'x', p_key: 'content/other/x.pdf', p_size: 1 }, 'bad_file'), 'مسار الملف لازم يبقى للمادة');
  let C: any = rpc('content_course', { p_course: c });
  ok(C.chapters.length === 2 && C.chapters[0].topics.map((t: any) => t.title).join() === 'Density,Viscosity', 'الفصول والمواضيع بالترتيب');
  ok(C.chapters[0].topics[0].files[0].title === 'density-summary' && C.chapters[0].topics[0].video_provider === 'youtube', 'ملف الموضوع والفيديو');
  // سحب: Viscosity للفصل التاني، وترتيب الفصول
  rpc('content_reorder', { p_kind: 'topic', p_ids: [t2.id], p_chapter: h2 });
  rpc('content_reorder', { p_kind: 'chapter', p_ids: [h2, h1] });
  C = rpc('content_course', { p_course: c });
  ok(C.chapters[0].id === h2 && C.chapters[0].topics[0].id === t2.id && C.chapters[1].topics.length === 1, 'الترتيب والنقل بالسحب');
  ok(fails('chapter_delete', { p_id: h2 }, 'not_empty'), 'فصل فيه مواضيع ما يتمسحش');
  // تسجيل مجموعة
  const g = (rpc('group_create', { title: 'Fluid A', default_rate_per_hour: 150 }) as any);
  const gid = g.id ?? g;
  rpc('group_set_course', { p_group: gid, p_course: c });
  rpc('topic_save', { p_course: c, p_group: gid, p_title: 'Session 1 recording', p_video: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6' });
  C = rpc('content_course', { p_course: c });
  ok(C.recordings.length === 1 && C.recordings[0].group_title === 'Fluid A' && C.groups.length === 1, 'تسجيل المجموعة جوه المادة');
  const L: any = (rpc('content_courses') as any[])[0];
  ok(L.topics === 2 && L.published_topics === 1 && L.videos === 2 && L.files === 1 && L.recordings === 1 && L.groups === 1, 'أرقام كارت المادة');
  rpc('topic_delete', { p_id: t1.id });
  ok((rpc('content_courses') as any[])[0].files === 0, 'حذف الموضوع بيشيل ملفاته');
});
