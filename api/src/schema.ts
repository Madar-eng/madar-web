// قاعدة بيانات الحسابات على Cloudflare: SQLite جوه Durable Object واحد (المرحلة 1، tasks/PLAN_cloudflare.md).
// نفس جداول 014، والفلوس بالدرهم (1 ريال = 100 درهم) أرقام صحيحة.
// الدفتر وسجل التعديلات ما بيتعدّلوش وما بيتمسحوش (triggers)، والتصحيح بقيد عكسي زي 014.
export const SCHEMA_VERSION = 1;

export const SCHEMA = `
create table if not exists meta (key text primary key, value text);

create table if not exists config (
  id integer primary key check (id = 1),
  start_on text not null,
  today_override text,          -- staging بس (الـ Worker بيرفضه على الإنتاج)
  show_balance integer not null default 0
);
insert or ignore into config (id, start_on) values (1, '2027-01-01');

create table if not exists students (
  id text primary key,
  full_name text not null check (length(full_name) between 1 and 120),
  phone text check (phone is null or phone glob '+[1-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]*'),
  university text check (university is null or length(university) between 1 and 120),
  user_id text unique,
  notes text check (notes is null or length(notes) <= 1000),
  is_active integer not null default 1 check (is_active in (0, 1)),
  created_at text not null
);
create index if not exists students_phone_idx on students(phone);

create table if not exists class_groups (
  id text primary key,
  course_id text,
  title text not null check (length(title) between 1 and 200),
  university text,
  professor text,
  section text,
  delivery text not null default 'live' check (delivery in ('live', 'video_only')),
  default_rate integer not null check (default_rate >= 0),
  weekly_slots text not null default '[]' check (json_valid(weekly_slots) and json_type(weekly_slots) = 'array'),
  is_active integer not null default 1 check (is_active in (0, 1)),
  created_at text not null
);

create table if not exists group_members (
  group_id text not null references class_groups(id),
  student_id text not null references students(id),
  attend_mode text not null default 'live' check (attend_mode in ('live', 'video')),
  rate_override integer check (rate_override is null or rate_override >= 0),
  joined_on text,
  left_on text,
  primary key (group_id, student_id),
  check (left_on is null or joined_on is null or left_on >= joined_on)
);
create index if not exists group_members_student_idx on group_members(student_id);

create table if not exists billing_periods (
  id text primary key,
  label text not null,
  starts_on text not null unique,
  ends_on text not null unique,
  closed_at text,
  closed_by text,
  reopened_at text,
  reopen_reason text,
  check (ends_on >= starts_on)
);

create table if not exists statements (
  period_id text not null references billing_periods(id),
  student_id text not null references students(id),
  opening_balance integer not null,
  charges integer not null,
  adjustments integer not null,
  payments integer not null,
  closing_balance integer not null,
  lines text not null default '[]',
  adjustment_lines text not null default '[]',
  message_text text not null,
  sent_at text,
  first_sent_at text,
  primary key (period_id, student_id),
  check (closing_balance = opening_balance + charges + adjustments - payments)
);

create table if not exists class_sessions (
  id text primary key,
  group_id text not null references class_groups(id),
  course_id text,
  title text not null,
  session_date text not null,      -- بتوقيت قطر
  start_time text not null,        -- HH:MM بتوقيت قطر
  mode text not null check (mode in ('in_person', 'zoom')),
  default_price integer not null,
  duration_hours real not null check (duration_hours > 0 and duration_hours <= 8 and duration_hours * 2 = cast(duration_hours * 2 as integer)),
  recorded_only integer not null default 0,
  lesson_id text,
  cancelled_at text,
  created_at text not null
);
create index if not exists class_sessions_group_idx on class_sessions(group_id, session_date desc);

create table if not exists ledger_entries (
  seq integer primary key autoincrement,     -- ترتيب الكتابة (بدل created_at اللي بيتكرر جوه نفس العملية)
  id text not null unique,
  student_id text not null references students(id),
  entry_type text not null check (entry_type in ('charge', 'payment', 'credit')),
  amount integer not null check (amount >= 0),
  gross integer,
  discount_percent integer not null default 0,
  source text not null check (source in ('session', 'manual', 'adjustment')),
  group_id text references class_groups(id),
  session_id text references class_sessions(id),
  period_id text not null references billing_periods(id),
  occurred_on text not null,
  method text check (method is null or method in ('cash', 'transfer', 'fawran', 'other')),
  receipt_path text,
  note text,
  reverses_id text unique references ledger_entries(id),
  created_at text not null,
  created_by text not null,
  check (entry_type in ('charge', 'credit') or method is not null or reverses_id is not null)
);
create index if not exists ledger_student_idx on ledger_entries(student_id, period_id);
create trigger if not exists ledger_no_update before update on ledger_entries begin select raise(abort, 'ledger_immutable'); end;
create trigger if not exists ledger_no_delete before delete on ledger_entries begin select raise(abort, 'ledger_immutable'); end;

create table if not exists session_attendance (
  id text primary key,
  session_id text not null references class_sessions(id),
  student_id text not null references students(id),
  mode text not null check (mode in ('live', 'video', 'absent')),
  hours real not null,
  rate integer not null,
  price integer not null,
  discount_percent integer not null default 0,
  ledger_entry_id text references ledger_entries(id),
  marked_by text,
  marked_at text,
  unique (session_id, student_id)
);
create index if not exists attendance_student_idx on session_attendance(student_id);

-- ملفات المجموعة (PDF من Notability وغيره) على R2. الحذف بيشيلها من القايمة بس، والملف بيفضل.
create table if not exists group_files (
  id text primary key,
  group_id text not null references class_groups(id),
  title text not null check (length(title) between 1 and 200),
  r2_key text not null unique,
  size integer not null,
  created_at text not null,
  deleted_at text
);
create index if not exists group_files_group_idx on group_files(group_id);

-- المحتوى (قسم «المحتوى»، src/content.ts): مادة ← فصل ← موضوع، وملفات PDF على R2. إنجليزي، والعربي اختياري.
create table if not exists courses (
  id text primary key,
  code text check (code is null or length(code) between 1 and 40),
  title text not null check (length(title) between 1 and 200),
  title_ar text,
  instructor text,
  description text,
  published integer not null default 0 check (published in (0, 1)),
  sort integer not null default 0,
  created_at text not null,
  deleted_at text
);
create table if not exists chapters (
  id text primary key,
  course_id text not null references courses(id),
  title text not null check (length(title) between 1 and 200),
  title_ar text,
  sort integer not null default 0,
  created_at text not null,
  deleted_at text
);
create index if not exists chapters_course_idx on chapters(course_id);
-- group_id = تسجيل حصة لمجموعة (بيظهر لأعضائها بس)، ومن غير فصل
create table if not exists topics (
  id text primary key,
  course_id text not null references courses(id),
  chapter_id text references chapters(id),
  group_id text references class_groups(id),
  title text not null check (length(title) between 1 and 200),
  title_ar text,
  video_provider text check (video_provider in ('vdocipher', 'youtube')),
  video_id text,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  free_preview integer not null default 0 check (free_preview in (0, 1)),
  published integer not null default 0 check (published in (0, 1)),
  sort integer not null default 0,
  created_at text not null,
  deleted_at text,
  check ((video_provider is null) = (video_id is null)),
  check (chapter_id is not null or group_id is not null)
);
create index if not exists topics_course_idx on topics(course_id);
create table if not exists content_files (
  id text primary key,
  course_id text not null references courses(id),
  chapter_id text references chapters(id),
  topic_id text references topics(id),
  title text not null check (length(title) between 1 and 200),
  r2_key text not null unique,
  size integer not null,
  sort integer not null default 0,
  created_at text not null,
  deleted_at text
);
create index if not exists content_files_course_idx on content_files(course_id);

-- دخول الطلبة (src/student.ts): الإيميل وhash كلمة المرور، والجلسات (SHA-256 للتوكن بس)، وعدّاد المحاولات الغلط
create table if not exists student_logins (
  student_id text primary key references students(id),
  email text not null unique check (length(email) between 3 and 254 and email = lower(email)),
  pw_hash text,
  pw_salt text,
  pw_iter integer,
  setup_hash text unique,
  setup_expires text,
  last_login_at text,
  created_at text not null,
  updated_at text not null,
  check ((pw_hash is null) = (pw_salt is null))
);
create table if not exists student_sessions (
  token_hash text primary key,
  student_id text not null references students(id),
  created_at text not null,
  expires_at text not null,
  last_seen text not null
);
create index if not exists student_sessions_student_idx on student_sessions(student_id);
create table if not exists auth_throttle (
  key text primary key,
  fails integer not null,
  window_start text not null,
  locked_until text
);

-- بنك الأسئلة والكويزات (src/quiz.ts). course_id على كل جدول عشان التقسيم بالمادة يبقى استعلام بسيط.
create table if not exists qbank_questions (
  id text primary key,                 -- external_id من ملفات الأسئلة على الماك
  course_id text not null references courses(id),
  chapter_no integer,
  type text not null check (type in ('mcq', 'tf', 'numeric', 'essay')),
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  points real not null default 1 check (points > 0),
  text text not null,
  options text,
  answer text,
  unit text,
  explain text,
  source text,
  image_key text,
  updated_at text not null,
  deleted_at text
);
create index if not exists qbank_course_idx on qbank_questions(course_id, chapter_no);
-- إضافات السؤال (17 ديسمبر): الفرق المسموح للرقمي (٪، الافتراضي 5)، وطول الإجابة المكتوبة (short/long)، وصورة الشرح، وصور الاختيارات.
-- جدول جنب البنك عشان الأعمدة القديمة ما تتغيرش (مفيش ALTER). الكويز بيوصلها بـ bank_id.
create table if not exists qbank_meta (
  bank_id text primary key references qbank_questions(id),
  tolerance real check (tolerance is null or (tolerance >= 0 and tolerance <= 100)),
  length text check (length is null or length in ('short', 'long')),
  explain_image text,
  option_images text
);
create table if not exists quizzes (
  id text primary key,
  course_id text not null references courses(id),
  chapter_id text references chapters(id),
  topic_id text references topics(id),
  group_id text references class_groups(id),
  title text not null check (length(title) between 1 and 200),
  kind text not null check (kind in ('app', 'paper')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  time_limit_minutes integer check (time_limit_minutes is null or time_limit_minutes between 1 and 240),
  pass_percent integer not null default 50 check (pass_percent between 0 and 100),
  max_attempts integer,
  shuffle integer not null default 1,
  source text not null default 'bank' check (source in ('bank', 'supabase')),
  ext_id text unique,
  created_by text,
  created_at text not null,
  updated_at text not null,
  deleted_at text
);
create index if not exists quizzes_course_idx on quizzes(course_id);
create table if not exists quiz_questions (
  id text primary key,
  quiz_id text not null references quizzes(id),
  course_id text not null references courses(id),
  sort integer not null default 0,
  bank_id text references qbank_questions(id),
  chapter_no integer,
  type text not null check (type in ('mcq', 'tf', 'numeric', 'essay')),
  difficulty text,
  points real not null check (points > 0),
  text text not null,
  options text,
  answer text,
  unit text,
  explain text,
  image_key text,
  ext_id text,
  src_image text
);
create index if not exists quiz_questions_quiz_idx on quiz_questions(quiz_id, sort);
create table if not exists quiz_attempts (
  id text primary key,
  quiz_id text not null references quizzes(id),
  course_id text not null references courses(id),
  student_id text not null references students(id),
  group_id text references class_groups(id),
  kind text not null check (kind in ('app', 'paper')),
  score real not null,
  total_points real not null,
  percent real not null,
  passed integer not null default 0,
  submitted_at text not null,
  entered_by text
);
create index if not exists quiz_attempts_student_idx on quiz_attempts(student_id, course_id);
create index if not exists quiz_attempts_quiz_idx on quiz_attempts(quiz_id);
create table if not exists quiz_answers (
  attempt_id text not null references quiz_attempts(id),
  question_id text not null references quiz_questions(id),
  course_id text not null references courses(id),
  student_id text not null references students(id),
  points_awarded real not null,
  is_correct integer not null check (is_correct in (0, 1)),
  response text,
  primary key (attempt_id, question_id)
);
create index if not exists quiz_answers_student_idx on quiz_answers(student_id, course_id);
-- إعدادات اللوحة (العلامة المائية، ورقم الواتساب، ...): key/value زي app_settings في Supabase
create table if not exists settings (
  key text primary key,
  value text not null,
  updated_at text not null
);
-- الدعم: تذكرة ورسايلها (زي support_tickets/support_messages في Supabase). student_id اختياري لحد دخول الطلبة.
create table if not exists support_tickets (
  id text primary key,
  student_id text references students(id),
  name text,
  contact text,
  category text not null check (length(category) between 1 and 40),
  subject text not null check (length(subject) between 3 and 120),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  ext_id text unique,
  created_at text not null,
  updated_at text not null,
  resolved_at text
);
create index if not exists support_tickets_status_idx on support_tickets(status, updated_at);
create table if not exists support_messages (
  id text primary key,
  ticket_id text not null references support_tickets(id),
  is_staff integer not null default 0 check (is_staff in (0, 1)),
  sender text,
  body text not null check (length(body) between 1 and 3000),
  attachment_key text,
  ext_id text unique,
  created_at text not null
);
create index if not exists support_messages_ticket_idx on support_messages(ticket_id, created_at);
-- آخر مرة الطالب فتح التذكرة (عشان علامة «رد جديد»)
create table if not exists support_seen (
  ticket_id text primary key references support_tickets(id),
  seen_at text not null
);
-- نسخ محتوى التطبيق الحالي من Supabase: المعرّف هناك ← المعرّف هنا، عشان النسخ يتعاد من غير تكرار
-- نشاط الطالب في التطبيق (المرحلة 3، نفس جداول Supabase): التقدّم في المواضيع، والملاحظات، ومراجعة الأخطاء، وأيام المذاكرة
create table if not exists topic_progress (
  student_id text not null references students(id),
  topic_id text not null references topics(id),
  position_seconds integer not null default 0,
  duration_seconds integer,
  watched_seconds integer not null default 0,
  completed integer not null default 0 check (completed in (0, 1)),
  completed_at text,
  updated_at text not null,
  primary key (student_id, topic_id)
);
create table if not exists student_notes (
  id text primary key,
  student_id text not null references students(id),
  topic_id text references topics(id),
  kind text not null default 'video',
  position_seconds integer,
  page integer,
  file_id text,
  body text not null check (length(body) between 1 and 5000),
  ext_id text unique,
  created_at text not null,
  updated_at text not null
);
create index if not exists student_notes_idx on student_notes(student_id, topic_id);
create table if not exists review_state (
  student_id text not null references students(id),
  question_id text not null references quiz_questions(id),
  box integer not null default 1,
  next_review_at text,
  attempts integer not null default 0,
  last_result integer,
  updated_at text not null,
  primary key (student_id, question_id)
);
create table if not exists study_days (
  student_id text not null references students(id),
  day text not null,
  seconds integer not null default 0,
  primary key (student_id, day)
);
-- امتحان التطبيق وهو شغال (زي quiz_attempts + quiz_attempt_snapshots في Supabase). بعد التسليم بيتنسخ لـ quiz_attempts بنفس الرقم
create table if not exists app_attempts (
  id text primary key,
  quiz_id text not null references quizzes(id),
  student_id text not null references students(id),
  status text not null check (status in ('in_progress', 'submitted', 'expired')),
  started_at text not null,
  expires_at text,
  submitted_at text,
  draft text not null default '{}',
  snapshot text not null,
  background_count integer not null default 0
);
create index if not exists app_attempts_idx on app_attempts(student_id, quiz_id, status);
create table if not exists import_map (
  source text not null,
  kind text not null,
  ext_id text not null,
  local_id text not null,
  primary key (source, kind, ext_id)
);
-- ملفات PDF اللي ملف المحتوى (madar-content) أعلن عنها بمعرّف ثابت، ومكانها، قبل ما تترفع. أول رفع بيعمل الملف، وأي رفع بعده بنفس المعرّف بيستبدله في مكانه.
create table if not exists content_slots (
  course_id text not null references courses(id),
  ext_id text not null,
  chapter_id text,
  topic_id text,
  title text not null,
  sort integer not null default 0,
  primary key (course_id, ext_id)
);
-- الأجهزة والأمان (المرحلة 3): نفس قواعد Supabase (001_platform_core.sql)
create table if not exists security_policies (
  key text primary key,
  value text not null,
  updated_at text not null
);
create table if not exists student_limits (
  student_id text primary key references students(id),
  max_devices integer not null check (max_devices between 1 and 5)
);
create table if not exists student_devices (
  id text primary key,
  student_id text not null references students(id),
  device_id text not null,
  name text,
  role text not null check (role in ('primary', 'backup')),
  app_version text,
  os_version text,
  state text not null default 'normal' check (state in ('normal', 'suspicious', 'restricted')),
  state_reason text,
  bound_at text not null,
  last_seen_at text,
  revoked_at text,
  unique (student_id, device_id)
);
-- كل جلسة دخول مربوطة بالجهاز اللي اتسجّل منها (التطبيق أو المتصفح). المحتوى ما بيفتحش من غيره.
create table if not exists session_devices (
  token_hash text primary key,
  device_id text not null,
  bound_at text not null
);
create table if not exists student_events (
  id text primary key,
  student_id text not null references students(id),
  type text not null,
  entity_id text,
  data text not null default '{}',
  device_id text,
  created_at text not null
);
create index if not exists student_events_idx on student_events(student_id, created_at);
create table if not exists risk_signals (
  id text primary key,
  student_id text not null references students(id),
  signal text not null,
  weight integer not null check (weight between 1 and 100),
  detail text not null default '{}',
  dismissed_at text,
  created_at text not null
);
create index if not exists risk_signals_idx on risk_signals(student_id, created_at);
create table if not exists student_freezes (
  id text primary key,
  student_id text not null references students(id),
  course_id text references courses(id),
  starts_at text not null,
  ends_at text not null,
  reason text not null,
  created_by text,
  created_at text not null,
  check (ends_at > starts_at)
);
create index if not exists student_freezes_idx on student_freezes(student_id);
create table if not exists playback_log (
  id text primary key,
  student_id text not null references students(id),
  topic_id text not null references topics(id),
  course_id text not null,
  device_id text not null,
  ip text,
  created_at text not null,
  last_heartbeat_at text not null,
  ended_at text,
  seconds_watched integer not null default 0,
  counted integer not null default 0 check (counted in (0, 1))
);
create index if not exists playback_student_idx on playback_log(student_id, topic_id, created_at);
create table if not exists viewing_overrides (
  student_id text not null references students(id),
  topic_id text not null references topics(id),
  extra_sessions integer not null default 0,
  extended_until text,
  granted_by text,
  created_at text not null,
  primary key (student_id, topic_id)
);
create table if not exists reopen_requests (
  id text primary key,
  student_id text not null references students(id),
  topic_id text not null references topics(id),
  reason text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at text not null,
  resolved_by text,
  resolved_at text
);
create index if not exists reopen_status_idx on reopen_requests(status, created_at);
-- التسجيل الذاتي (قرار أحمد 17 ديسمبر): الطالب بيطلب حساب، والحساب مش بيتعمل غير لما الأدمن يوافق.
-- كلمة المرور hash بس (زي student_logins)، وبتتنقل للحساب عند الموافقة.
create table if not exists signup_requests (
  id text primary key,
  full_name text not null,
  phone text not null,
  university text,
  email text not null check (length(email) between 3 and 254 and email = lower(email)),
  pw_hash text not null,
  pw_salt text not null,
  pw_iter integer not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  student_id text references students(id),
  created_at text not null,
  resolved_by text,
  resolved_at text
);
create index if not exists signup_status_idx on signup_requests(status, created_at);
create unique index if not exists signup_pending_email on signup_requests(email) where status = 'pending';
create table if not exists audit_log (
  seq integer primary key autoincrement,
  at text not null,
  actor text not null,
  action text not null,
  data text not null
);
create trigger if not exists audit_no_update before update on audit_log begin select raise(abort, 'audit_immutable'); end;
create trigger if not exists audit_no_delete before delete on audit_log begin select raise(abort, 'audit_immutable'); end;
`;
