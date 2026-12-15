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
