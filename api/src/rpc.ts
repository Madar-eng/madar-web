// النداءات المسموحة من لوحة الحسابات. أي اسم مش هنا = 404.
// كل نداء جوه transaction واحدة، وكل نداء بيكتب بيتسجّل في audit_log في نفس الـ transaction (مين وإمتى وإيه).
import { Billing, BillingError, type Db } from './billing.ts';
import { SCHEMA, SCHEMA_VERSION } from './schema.ts';
import { Content } from './content.ts';
import { Quiz } from './quiz.ts';
import { AppData } from './appdata.ts';
import { StudentAuth } from './student.ts';
import { Security } from './security.ts';

export interface TxDb extends Db { tx<T>(fn: () => T): T; }

// المحتوى: نفس القاعدة ونفس الـ transaction ونفس سجل التعديلات
const C = (b: Billing) => (b as any).content as Content;
const Q = (b: Billing) => (b as any).quiz as Quiz;
const D = (b: Billing) => (b as any).appdata as AppData;
const SA = (b: Billing) => (b as any).auth as StudentAuth;
const SEC = (b: Billing) => (b as any).security as Security;
const ACT = (b: Billing) => (b as any).actor as string;
const READ: Record<string, (b: Billing, a: any) => unknown> = {
  content_courses: b => C(b).content_courses(),
  content_course: (b, a) => C(b).content_course(a),
  qbank_list: (b, a) => Q(b).qbank_list(a),
  qbank_course: (b, a) => ({ id: Q(b).course_by_code(a.p_code) }),
  quiz_list: (b, a) => Q(b).quiz_list(a),
  quiz_get: (b, a) => Q(b).quiz_get(a),
  quiz_results: (b, a) => Q(b).quiz_results(a),
  student_quizzes: (b, a) => Q(b).student_quizzes(a),
  settings_get: b => D(b).settings_get(),
  student_login_get: (b, a) => SA(b).login_get(a),
  security_student: (b, a) => SEC(b).security_student(a),
  security_overview: (b) => SEC(b).security_overview(),
  support_list: (b, a) => D(b).support_list(a),
  support_counts: b => D(b).support_counts(),
  support_ticket: (b, a) => D(b).support_ticket(a),
  billing_groups: b => b.billing_groups(),
  billing_roster: (b, a) => b.billing_roster(a),
  billing_status: b => b.billing_status(),
  dashboard: b => b.dashboard(),
  schedule: (b, a) => b.schedule(a),
  billing_group: (b, a) => b.billing_group(a),
  payments_list: (b, a) => b.payments_list(a),
  group_files: (b, a) => b.group_files(a),
  revenue: (b, a) => b.revenue(a),
  calendar_info: b => b.calendar_info(),
  billing_balances: b => b.billing_balances(),
  billing_student: (b, a) => b.billing_student(a),
  billing_link_suggestions: b => b.billing_link_suggestions(),
  students_list: b => b.students_list(),
  recent_sessions: (b, a) => b.recent_sessions(a?.limit),
  session_attendance: (b, a) => b.session_attendance(a.session_id),
  member_has_sessions: (b, a) => b.member_has_sessions(a.group_id, a.student_id),
  closed_periods: (b, a) => b.closed_periods(a?.limit),
};
const WRITE: Record<string, (b: Billing, a: any) => unknown> = {
  course_save: (b, a) => C(b).course_save(a),
  course_delete: (b, a) => C(b).course_delete(a),
  chapter_save: (b, a) => C(b).chapter_save(a),
  chapter_delete: (b, a) => C(b).chapter_delete(a),
  topic_save: (b, a) => C(b).topic_save(a),
  topic_publish: (b, a) => C(b).topic_publish(a),
  topic_delete: (b, a) => C(b).topic_delete(a),
  content_reorder: (b, a) => C(b).content_reorder(a),
  content_file_add: (b, a) => C(b).content_file_add(a),
  content_sync: (b, a) => C(b).content_sync(a),
  content_file_put: (b, a) => C(b).content_file_put(a),
  content_file_update: (b, a) => C(b).content_file_update(a),
  group_set_course: (b, a) => C(b).group_set_course(a),
  qbank_import: (b, a) => Q(b).qbank_import(a),
  quiz_save: (b, a) => Q(b).quiz_save(a),
  quiz_delete: (b, a) => Q(b).quiz_delete(a),
  quiz_results_save: (b, a) => Q(b).quiz_results_save(a),
  settings_save: (b, a) => D(b).settings_save(a),
  student_login_invite: (b, a) => SA(b).login_invite(a),   // من /api/student-login-invite بس (الـ Worker بيعمل التوكن)
  student_login_disable: (b, a) => SA(b).login_disable(a),
  student_erase: (b, a) => SA(b).erase(a),
  signup_list: (b) => SA(b).signup_list(),
  signup_approve: (b, a) => SA(b).signup_approve(a, (b as any).actor),
  signup_reject: (b, a) => SA(b).signup_reject(a, (b as any).actor),
  security_policies_save: (b, a) => SEC(b).security_policies_save(a),
  device_revoke: (b, a) => SEC(b).device_revoke(a),
  device_reset_state: (b, a) => SEC(b).device_reset_state(a),
  devices_reset: (b, a) => SEC(b).devices_reset(a),
  student_max_devices: (b, a) => SEC(b).student_max_devices(a),
  freeze_add: (b, a) => SEC(b).freeze_add(a, ACT(b)),
  freeze_end: (b, a) => SEC(b).freeze_end(a),
  reopen_resolve: (b, a) => SEC(b).reopen_resolve(a, ACT(b)),
  risk_dismiss: (b, a) => SEC(b).risk_dismiss(a),
  support_reply: (b, a) => D(b).support_reply(a),
  support_status: (b, a) => D(b).support_status(a),
  support_link_student: (b, a) => D(b).support_link_student(a),
  app_import: (b, a) => D(b).app_import(a),
  app_import_file: (b, a) => D(b).app_import_file(a),
  calendar_reset: b => b.calendar_reset(),
  group_file_add: (b, a) => b.group_file_add(a),
  group_file_update: (b, a) => b.group_file_update(a),
  billing_month: (b, a) => b.billing_month(a),            // بيعمل الفترة لو مش موجودة
  billing_save_session: (b, a) => b.billing_save_session(a),
  billing_cancel_session: (b, a) => b.billing_cancel_session(a),
  billing_record_payment: (b, a) => b.billing_record_payment(a),
  billing_adjust: (b, a) => b.billing_adjust(a),
  billing_close_period: (b, a) => b.billing_close_period(a),
  billing_reopen_period: (b, a) => b.billing_reopen_period(a),
  billing_mark_sent: (b, a) => b.billing_mark_sent(a),
  admin_reverse_entry: (b, a) => b.admin_reverse_entry(a),
  student_create: (b, a) => b.student_create(a),
  student_update: (b, a) => b.student_update(a.id, a.values ?? {}),
  group_create: (b, a) => b.group_create(a),
  group_update: (b, a) => b.group_update(a.id, a.values ?? {}),
  member_upsert: (b, a) => b.member_upsert(a),
  member_update: (b, a) => b.member_update(a.group_id, a.student_id, a.values ?? {}),
  member_delete: (b, a) => b.member_delete(a.group_id, a.student_id),
};
// staging بس: تاريخ «النهارده» وبداية الحسابات للتجربة
const STAGING: Record<string, (db: Db, a: any) => unknown> = {
  staging_set_clock: (db, a) => {
    for (const d of [a.today, a.start_on]) if (d != null && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new BillingError('date_required');
    db.run('update config set today_override = ?, start_on = coalesce(?, start_on) where id = 1', a.today ?? null, a.start_on ?? null);
    return null;
  },
};

export function migrate(db: TxDb) {
  db.tx(() => {
    for (const stmt of splitSql(SCHEMA)) db.run(stmt);
    db.run("insert into meta (key, value) values ('schema_version', ?) on conflict (key) do update set value = excluded.value", String(SCHEMA_VERSION));
  });
}
// بيقسم على «;» آخر السطر، ومن غير ما يقطع جوه trigger (begin … end;)
function splitSql(sql: string): string[] {
  const out: string[] = []; let cur = '', depth = 0;
  for (const line of sql.split('\n')) {
    cur += line + '\n';
    if (/\bbegin\b/i.test(line) && /create trigger/i.test(cur)) depth = 1;
    if (/\bend;\s*$/i.test(line)) depth = 0;
    if (depth === 0 && /;\s*$/.test(line)) { out.push(cur.trim()); cur = ''; }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function call(db: TxDb, actor: string, name: string, args: unknown, opts: { staging: boolean; now?: () => string }) {
  const a = args && typeof args === 'object' ? args : {};
  const b = new Billing(db, actor, opts.now);
  const nowIso = opts.now ?? (() => new Date().toISOString());
  (b as any).content = new Content(db, nowIso);
  (b as any).quiz = new Quiz(db, nowIso, actor);
  (b as any).appdata = new AppData(db, nowIso, actor);
  (b as any).auth = new StudentAuth(db, nowIso);
  (b as any).security = new Security(db, nowIso);
  (b as any).actor = actor;
  if (READ[name]) return db.tx(() => READ[name](b, a));
  const w = WRITE[name] ?? (opts.staging ? STAGING[name] && ((bb: Billing, x: any) => STAGING[name](db, x)) : undefined);
  if (!w) throw new BillingError('not_found');
  return db.tx(() => {
    const r = w(b, a);
    db.run('insert into audit_log (at, actor, action, data) values (?, ?, ?, ?)', (opts.now ?? (() => new Date().toISOString()))(), actor, name, JSON.stringify(a, (k, v) => k === 'p_setup_hash' ? undefined : v));
    return r;
  });
}
