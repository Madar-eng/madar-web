// بنك الأسئلة والكويزات (مربوطة بالمادة)، والإعدادات، والدعم، ونسخ محتوى التطبيق الحالي
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './nodedb.ts';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('بنك الأسئلة والكويزات بالمادة', () => {
  const { rpc, fails } = harness();
  const ok = (c: boolean, m: string) => assert.ok(c, m);
  const aech = (rpc('course_save', { p_code: 'AECH 2142', p_title: 'Basic Fluid Mechanics' }) as any).id;
  const heat = (rpc('course_save', { p_code: 'MECH 3310', p_title: 'Heat Transfer' }) as any).id;
  ok((rpc('qbank_course', { p_code: 'aech2142' }) as any).id === aech, 'المادة بالكود من غير مسافة');
  ok(fails('qbank_course', { p_code: 'XX 1' }, 'course_not_found'), 'كود مش موجود');
  const q = (id: string, ch: number, type: string, extra: any = {}) => ({ id, chapter_no: ch, type, difficulty: 'easy', points: 2, text: `Q ${id}`, ...extra });
  const bank = [
    q('a-1', 1, 'mcq', { options: ['1', '2', '3'], answer: 1 }), q('a-2', 1, 'tf', { answer: true }), q('a-3', 1, 'numeric', { answer: 9.6, unit: 'kN' }),
    q('a-4', 2, 'mcq', { options: ['x', 'y'], answer: 0 }), q('a-5', 2, 'numeric', { answer: 3 }), q('a-6', 2, 'essay', {}),
  ];
  let r: any = rpc('qbank_import', { p_course: aech, p_questions: bank });
  ok(r.added === 6 && r.total === 6, 'استيراد البنك');
  r = rpc('qbank_import', { p_course: aech, p_questions: [{ ...bank[0], text: 'Q a-1 v2' }] });
  ok(r.added === 0 && r.updated === 1, 'إعادة الاستيراد بتحدّث من غير تكرار');
  ok(fails('qbank_import', { p_course: heat, p_questions: [bank[0]] }, 'question_other_course'), 'نفس السؤال ما يتنقلش لمادة تانية');
  ok(fails('qbank_import', { p_course: aech, p_questions: [{ ...bank[0], answer: 7 }] }, 'bad_question'), 'إجابة اختيار برة الاختيارات');
  ok(fails('qbank_import', { p_course: aech, p_questions: [{ ...bank[0], image_key: 'qbank/other/x.png' }] }, 'bad_key'), 'مسار الصورة لازم يبقى للمادة');
  const L: any = rpc('qbank_list', { p_course: aech });
  ok(L.questions.length === 6 && L.questions[0].options.length === 3 && L.questions[1].answer === true, 'قايمة البنك');

  // مجموعة وطلبة على المادة
  const g = (rpc('group_create', { title: 'Fluid A', default_rate_per_hour: 150 }) as any).id;
  rpc('group_set_course', { p_group: g, p_course: aech });
  for (const n of [1, 2]) { rpc('student_create', { id: U(n), full_name: `S${n}` }); rpc('member_upsert', { group_id: g, student_id: U(n) }); }

  const mixed = (rpc('quiz_save', { p_course: aech, p_title: 'App 1', p_kind: 'app', p_questions: ['a-1', 'a-3'] }) as any).id;
  ok(!!mixed, 'كويز التطبيق بياخد كل الأنواع (17 ديسمبر)');
  rpc('quiz_delete', { p_id: mixed });
  const app = (rpc('quiz_save', { p_course: aech, p_title: 'Quiz 1', p_kind: 'app', p_questions: ['a-1', 'a-2'], p_published: true }) as any).id;
  const paper = (rpc('quiz_save', { p_course: aech, p_group: g, p_title: 'Paper 1', p_kind: 'paper', p_questions: ['a-3', 'a-5', 'a-1'] }) as any).id;
  ok(fails('quiz_save', { p_course: aech, p_group: g, p_title: 'Paper 2', p_kind: 'paper', p_questions: ['a-5', 'a-6'] }, 'question_used'), 'السؤال ما يتكررش لنفس المجموعة');
  rpc('quiz_save', { p_course: aech, p_title: 'Paper 2 (no group)', p_kind: 'paper', p_questions: ['a-5', 'a-6'] });
  ok((rpc('qbank_list', { p_course: aech }) as any).used[g].length === 3, 'المستخدم للمجموعة');
  const G: any = rpc('quiz_get', { p_quiz: paper });
  ok(G.questions.map((x: any) => x.bank_id).join() === 'a-3,a-5,a-1' && G.questions.every((x: any) => x.course_id === aech), 'الكويز نسخة بالترتيب ومربوطة بالمادة');
  // تعديل البنك بعدين ما بيغيّرش الكويز
  rpc('qbank_import', { p_course: aech, p_questions: [{ ...bank[2], text: 'changed' }] });
  ok((rpc('quiz_get', { p_quiz: paper }) as any).questions[0].text === 'Q a-3', 'الكويز ثابت بعد تعديل البنك');

  // النتايج (ورقي): درجة كل سؤال
  ok(fails('quiz_results_save', { p_quiz: app, p_rows: [] }, 'not_paper'), 'نتايج التطبيق مش من اللوحة');
  ok(fails('quiz_results_save', { p_quiz: paper, p_rows: [{ student: U(1), points: [3, 0, 0] }] }, 'bad_points'), 'الدرجة أكبر من السؤال');
  r = rpc('quiz_results_save', { p_quiz: paper, p_rows: [{ student: U(1), points: [2, 1, 2] }, { student: U(2), points: [0, 2, null] }] });
  ok(r.saved === 2, 'حفظ النتايج');
  let R: any = rpc('quiz_results', { p_quiz: paper });
  const a1 = R.attempts.find((t: any) => t.student_id === U(1));
  ok(R.students.length === 2 && a1.score === 5 && a1.total_points === 6 && a1.percent === 83.3 && a1.course_id === aech && a1.group_id === g, 'النتيجة والنسبة والمادة');
  rpc('quiz_results_save', { p_quiz: paper, p_rows: [{ student: U(1), points: [2, 2, 2] }] });
  R = rpc('quiz_results', { p_quiz: paper });
  ok(R.attempts.length === 2 && R.attempts.find((t: any) => t.student_id === U(1)).score === 6, 'إعادة الحفظ بتبدّل من غير تكرار');
  ok(fails('quiz_save', { p_id: paper, p_title: 'Paper 1', p_questions: ['a-3', 'a-5'] }, 'has_attempts'), 'ما تتغيرش الأسئلة بعد النتايج');
  ok(fails('quiz_delete', { p_id: paper }, 'has_attempts'), 'ما يتمسحش بعد النتايج');
  rpc('quiz_save', { p_id: paper, p_title: 'Paper 1 (Ch1-2)', p_questions: ['a-3', 'a-5', 'a-1'] });

  // كويز لمادة تانية لنفس الطالب: صفحة الطالب متقسمة بالمادة
  rpc('qbank_import', { p_course: heat, p_questions: [q('h-1', 1, 'numeric', { answer: 1 })] });
  const hp = (rpc('quiz_save', { p_course: heat, p_title: 'Heat Q1', p_kind: 'paper', p_questions: ['h-1'] }) as any).id;
  rpc('quiz_results_save', { p_quiz: hp, p_rows: [{ student: U(2), points: [0.5] }] });
  const S: any = rpc('student_quizzes', { p_student: U(2) });
  ok(S.length === 2 && S.map((c: any) => c.code).sort().join() === 'AECH 2142,MECH 3310', 'الطالب: مادتين لوحدهم');
  const sa = S.find((c: any) => c.code === 'AECH 2142');
  ok(sa.attempts === 1 && sa.mistakes.length === 1 && sa.mistakes[0].chapter_no === 1 && sa.mistakes[0].n === 1, 'أخطاء AECH بالفصل');
  ok(S.find((c: any) => c.code === 'MECH 3310').mistakes[0].n === 1, 'أخطاء Heat لوحدها');
  const ql: any[] = rpc('quiz_list', { p_course: aech }) as any[];
  ok(ql.length === 3 && ql.find(z => z.id === paper).attempts === 2 && ql.find(z => z.id === paper).group_title === 'Fluid A', 'قايمة كويزات المادة');
  rpc('quiz_delete', { p_id: app });
  ok((rpc('quiz_list', { p_course: aech }) as any[]).length === 2, 'حذف كويز من غير نتايج');
});

test('الإعدادات والدعم ونسخ محتوى التطبيق', () => {
  const { rpc, fails } = harness();
  const ok = (c: boolean, m: string) => assert.ok(c, m);
  let s: any = rpc('settings_get');
  ok(s.wm_color === '#FF0000' && s.wm_alpha === '0.3' && s.fawran_alias === 'ahmedakl', 'القيم الافتراضية');
  s = rpc('settings_save', { p_values: { whatsapp_number: '+974 5555 1234', wm_color: '#00aa00', wm_alpha: '0.45' } });
  ok(s.whatsapp_number === '+97455551234' && s.wm_color === '#00AA00' && s.wm_alpha === '0.45', 'حفظ الإعدادات');
  ok(fails('settings_save', { p_values: { wm_color: 'red' } }, 'bad_color'), 'لون غلط');
  ok(fails('settings_save', { p_values: { wm_alpha: '2' } }, 'bad_alpha'), 'شفافية غلط');
  ok(fails('settings_save', { p_values: { whatsapp_number: '12' } }, 'bad_phone'), 'رقم غلط');
  ok(fails('settings_save', { p_values: { hack: '1' } }, 'bad_settings'), 'مفتاح مش معروف');

  const C = U(100), H = U(101), L1 = U(102), F1 = U(103), Z = U(104);
  const doc = {
    format: 'madar-app-content', version: 1,
    courses: [{
      id: C, code: 'AECH 2142', title: 'Basic Fluid Mechanics', title_ar: 'ميكانيكا الموائع', published: true, sort: 0,
      chapters: [{ id: H, title: 'Ch1', sort: 0 }],
      lessons: [{ id: L1, chapter_id: H, title: 'Pressure', video_provider: 'youtube', video_id: 'dQw4w9WgXcQ', published: true, sort: 0 },
        { id: U(105), chapter_id: H, group_id: U(999), title: 'Group rec' }],
      files: [{ id: F1, lesson_id: L1, title: 'Slides', r2_key: `files/${'a'.repeat(64)}.pdf`, sort: 0 }],
      quizzes: [{ id: Z, lesson_id: L1, title: 'Ch1 quiz', status: 'published', pass_percent: 60, questions: [
        { id: U(106), text: 'P = ?', options: ['1', '2'], correct: 1, points: 1, type: 'mcq', image_key: `files/${'b'.repeat(64)}.png` },
        { id: U(107), text: 'Water is a fluid', options: ['True', 'False'], correct: 0, points: 1, type: 'true_false' }] }],
    }],
    settings: { whatsapp_number: '', wm_color: '#123456', fawran_alias: 'ahmedakl', price_lesson: '150' },
    support: [{ id: U(110), name: 'Test', contact: 't@example.com', category: 'subscription', subject: 'Help', status: 'open', created_at: '2026-12-10T10:00:00Z',
      messages: [{ id: U(111), is_staff: false, body: 'Hello', created_at: '2026-12-10T10:00:00Z' }] }],
  };
  ok(fails('app_import', { p_doc: { format: 'x' } }, 'bad_import'), 'ملف غلط');
  let r: any = rpc('app_import', { p_doc: doc });
  ok(r.courses === 1 && r.chapters === 1 && r.topics === 1 && r.skipped_group_topics === 1 && r.quizzes === 1 && r.questions === 2, 'نسخ المحتوى');
  ok(r.tickets === 1 && r.messages === 1 && r.settings === 2, 'الدعم والإعدادات (اللي اتغيرت هنا ما بتتلمسش)');
  ok(r.jobs.length === 2 && r.jobs[0].kind === 'file' && r.jobs[1].kind === 'image', 'الملفات اللي هتتنسخ');
  const cid = r.jobs[0].course;
  rpc('app_import_file', { p_job: r.jobs[0], p_key: `content/${cid}/${crypto.randomUUID()}.pdf`, p_size: 1000 });
  rpc('app_import_file', { p_job: r.jobs[1], p_key: `qbank/${cid}/${'c'.repeat(64)}.png`, p_size: 10 });
  const K: any = rpc('content_course', { p_course: cid });
  ok(K.chapters[0].topics[0].files.length === 1 && K.chapters[0].topics[0].video_provider === 'youtube', 'الموضوع وملفه');
  const zl: any[] = rpc('quiz_list', { p_course: cid }) as any[];
  const G: any = rpc('quiz_get', { p_quiz: zl[0].id });
  ok(zl[0].source === 'supabase' && G.questions[0].image_key === `qbank/${cid}/${'c'.repeat(64)}.png` && G.questions[1].type === 'tf' && G.questions[1].answer === true, 'الكويز وصوره');
  // إعادة النسخ ما بتكررش
  r = rpc('app_import', { p_doc: doc });
  ok(r.courses + r.chapters + r.topics + r.quizzes + r.tickets + r.messages === 0 && r.jobs.length === 0, 'إعادة النسخ من غير تكرار');
  ok((rpc('content_courses') as any[]).length === 1, 'مادة واحدة');
  // نسخة الإنتاج: مصدر تاني، نفس المادة (بالكود)، والطلاب ونشاطهم
  const PZ = U(120), PQ = U(121), PL = U(122), PH = U(123), PS = U(124), PA = U(125);
  const prod = {
    format: 'madar-app-content', version: 1, source: 'supabase-prod',
    courses: [{ id: U(119), code: 'AECH2142', title: 'Basic Fluid', published: true, chapters: [{ id: PH, title: 'Lessons' }],
      lessons: [{ id: PL, chapter_id: PH, title: 'Test', video_provider: 'vdocipher', video_id: 'abc123', published: true }],
      quizzes: [{ id: PZ, title: 'Prod quiz', status: 'published', questions: [{ id: PQ, text: 'Q?', options: ['a', 'b'], correct: 1, points: 2, type: 'mcq' }] }] }],
    students: [{ id: PS, email: 'Prod.Student@Example.com', full_name: 'Prod Student', phone: '+97450000001',
      attempts: [{ id: PA, quiz_id: PZ, score: 0, total_points: 2, percent: 0, passed: false, submitted_at: '2026-12-01T10:00:00Z',
        answers: [{ question_id: PQ, selected: 0, is_correct: false, points: 0 }] }],
      progress: [{ lesson_id: PL, position: 120, duration: 600, watched: 300, completed: false, updated_at: '2026-12-01T10:00:00Z' }],
      notes: [{ id: U(126), lesson_id: PL, kind: 'video', position: 60, body: 'remember this' }],
      review: [{ question_id: PQ, box: 1, attempts: 1, last_result: false }], study_days: [{ day: '2026-12-01', seconds: 900 }] },
      { id: U(127), email: null, full_name: 'Idle', attempts: [], progress: [], notes: [], review: [], study_days: [] }],
    settings: {}, support: [],
  };
  r = rpc('app_import', { p_doc: prod });
  ok(r.courses === 0 && r.topics === 1 && r.quizzes === 1 && r.students_created === 1 && r.attempts === 1 && r.answers === 1, 'نسخة الإنتاج في نفس المادة، وطالب جديد بمحاولته');
  ok(r.progress === 1 && r.notes === 1 && r.review === 1 && r.study_days === 1, 'التقدّم والملاحظات والمراجعة');
  const ps = (rpc('students_list') as any[]).find((x: any) => x.full_name === 'Prod Student');
  ok(ps && (rpc('student_login_get', { p_student: ps.id }) as any).email === 'prod.student@example.com', 'إيميل الدخول من غير كلمة مرور');
  r = rpc('app_import', { p_doc: prod });
  ok(r.students_matched === 1 && r.students_created === 0 && r.attempts === 0 && r.notes === 0 && r.topics === 0, 'إعادة نسخة الإنتاج من غير تكرار');
  // الدعم
  const T: any[] = rpc('support_list', {}) as any[];
  ok(T.length === 1 && T[0].status === 'open' && T[0].last_body === 'Hello', 'قايمة الدعم');
  const t: any = rpc('support_reply', { p_ticket: T[0].id, p_body: 'Done, try again.' });
  ok(t.messages.length === 2 && t.messages[1].is_staff === 1 && t.ticket.status === 'in_progress', 'الرد');
  rpc('support_status', { p_ticket: T[0].id, p_status: 'resolved' });
  ok((rpc('support_counts') as any).resolved === 1, 'اتحلت');
  ok(fails('support_reply', { p_ticket: T[0].id, p_body: ' ' }, 'bad_body'), 'رد فاضي');
});
