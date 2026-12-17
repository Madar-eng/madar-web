// الأجهزة والأمان على Cloudflare (المرحلة 3، staging الأول). نفس قواعد Supabase (001_platform_core.sql §2 و§6 و§7 و§10 و003):
// - جهازين لكل طالب (أساسي + احتياطي)، والأدمن يقدر يغيّر العدد لطالب. جهاز زيادة = device_limit + نقاط خطر.
// - التطبيق بيبلّغ بحالة الجهاز (normal / suspicious / restricted). المقيّد ما يشغّلش فيديو (jailbreak_policy = restrict).
// - جلسة تشغيل واحدة نشطة (concurrent_sessions = 1، deny)، ونبض كل ~30 ثانية، والجلسة اللي نبضها وقف 90 ثانية بتخلص.
// - التجميد بيقفل المادة (أو كل المواد) في مدته. طلب إعادة فتح للموضوع، والموافقة بتدي جلسات زيادة 7 أيام.
// - نقاط الخطر: مجموع الإشارات في 30 يوم (بحد 100)، والإشارة نفسها ما تتكررش في 10 دقايق.
// كل الأوقات ISO (UTC). القاعدة كاتب واحد (Durable Object)، فمفيش داعي لأقفال زي pg_advisory_xact_lock.
import { BillingError, type Db } from './billing.ts';

const fail = (code: string): never => { throw new BillingError(code); };
const isUuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const okDevice = (s: unknown) => typeof s === 'string' && /^[A-Za-z0-9._:-]{8,128}$/.test(s);
const cut = (s: unknown, n: number) => { const t = String(s ?? '').trim(); return t ? t.slice(0, n) : null; };

export const POLICY_DEFAULTS: Record<string, string> = {
  max_devices: '1', concurrent_sessions: '1', concurrent_action: 'deny', lesson_expiry_days: '0', max_playback_sessions: '0',
  reopen_extra_sessions: '3', jailbreak_policy: 'restrict', screen_capture_action: 'stop_video', critical_app_version: '1.0.0',
};
const POLICY_CHECK: Record<string, (v: string) => boolean> = {
  max_devices: v => /^[1-5]$/.test(v), concurrent_sessions: v => /^[0-5]$/.test(v), concurrent_action: v => ['deny', 'log', 'replace'].includes(v),
  lesson_expiry_days: v => /^\d{1,3}$/.test(v), max_playback_sessions: v => /^\d{1,3}$/.test(v), reopen_extra_sessions: v => /^\d{1,2}$/.test(v),
  jailbreak_policy: v => ['off', 'log', 'restrict'].includes(v), screen_capture_action: v => ['stop_video', 'log'].includes(v),
  critical_app_version: v => /^\d{1,6}(\.\d{1,6}){0,3}$/.test(v),
};
const EVENTS = ['app_open', 'login', 'lesson_open', 'lesson_complete', 'app_background', 'app_foreground', 'screen_capture_started',
  'screen_capture_stopped', 'screenshot_taken', 'exam_background', 'search', 'review_done', 'support_opened'];
const verArr = (v: unknown) => { const t = String(v ?? '').trim(); return (/^\d{1,6}(\.\d{1,6}){0,3}$/.test(t) ? t.split('.').map(Number) : [0]).concat([0, 0, 0, 0]).slice(0, 4); };
export const verLt = (a: unknown, b: unknown) => { const x = verArr(a), y = verArr(b); for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
export const riskLevel = (s: number) => s <= 30 ? 'normal' : s <= 60 ? 'suspicious' : s <= 80 ? 'high' : 'critical';

export class Security {
  private db: Db; private nowIso: () => string;
  constructor(db: Db, nowIso: () => string) { this.db = db; this.nowIso = nowIso; }
  private one(sql: string, ...a: unknown[]) { return this.db.all(sql, ...a)[0]; }
  private ago(ms: number) { return new Date(Date.parse(this.nowIso()) - ms).toISOString(); }
  private later(ms: number) { return new Date(Date.parse(this.nowIso()) + ms).toISOString(); }

  policy(key: string): string {
    return (this.one('select value from security_policies where key = ?', key)?.value as string) ?? POLICY_DEFAULTS[key];
  }
  private policyInt(key: string) { return Number(this.policy(key)) || 0; }

  event(student: string, type: string, data: Record<string, unknown> = {}, device: string | null = null, entity: string | null = null) {
    this.db.run('insert into student_events (id, student_id, type, entity_id, data, device_id, created_at) values (?, ?, ?, ?, ?, ?, ?)',
      crypto.randomUUID(), student, type, entity, JSON.stringify(data).slice(0, 2000), device, this.nowIso());
  }
  risk(student: string, signal: string, weight: number, detail: Record<string, unknown> = {}) {
    if (this.one('select 1 x from risk_signals where student_id = ? and signal = ? and created_at > ?', student, signal, this.ago(10 * 6e4))) return;
    this.db.run('insert into risk_signals (id, student_id, signal, weight, detail, created_at) values (?, ?, ?, ?, ?, ?)',
      crypto.randomUUID(), student, signal, Math.max(1, Math.min(100, weight)), JSON.stringify(detail).slice(0, 1000), this.nowIso());
  }
  riskScore(student: string) {
    return Math.min(100, Number(this.one('select coalesce(sum(weight), 0) s from risk_signals where student_id = ? and dismissed_at is null and created_at > ?',
      student, this.ago(30 * 864e5)).s) || 0);
  }
  // التجميد السارية دلوقتي: course = null يعني كل المواد
  frozen(student: string, course: string) {
    const now = this.nowIso();
    return !!this.one('select 1 x from student_freezes where student_id = ? and (course_id is null or course_id = ?) and starts_at <= ? and ends_at > ?', student, course, now, now);
  }
  frozenCourses(student: string): { all: boolean; courses: Set<string> } {
    const now = this.nowIso();
    const rows = this.db.all('select course_id from student_freezes where student_id = ? and starts_at <= ? and ends_at > ?', student, now, now);
    return { all: rows.some(r => r.course_id == null), courses: new Set(rows.filter(r => r.course_id).map(r => r.course_id as string)) };
  }
  private endSessions(where: string, ...a: unknown[]) { this.db.run(`update playback_log set ended_at = ? where ended_at is null and ${where}`, this.nowIso(), ...a); }

  // ---------------------------------------------------------------- الطالب (من التطبيق أو المتصفح)
  bind(student: string, a: { device_id: string; name?: string; app_version?: string; os_version?: string }) {
    if (!okDevice(a?.device_id)) fail('bad_device');
    const now = this.nowIso();
    const max = Number(this.one('select max_devices from student_limits where student_id = ?', student)?.max_devices) || this.policyInt('max_devices') || 1;
    const d = this.one('select * from student_devices where student_id = ? and device_id = ?', student, a.device_id);
    const name = cut(a.name, 80), app = cut(a.app_version, 20), os = cut(a.os_version, 40);
    if (d && !d.revoked_at) {
      this.db.run('update student_devices set last_seen_at = ?, app_version = coalesce(?, app_version), os_version = coalesce(?, os_version), name = coalesce(?, name) where id = ?', now, app, os, name, d.id);
      return { status: 'ok', role: d.role };
    }
    const cnt = Number(this.one('select count(*) n from student_devices where student_id = ? and revoked_at is null', student).n);
    if (cnt < max) {
      const role = cnt === 0 ? 'primary' : 'backup';
      if (d) this.db.run('update student_devices set revoked_at = null, role = ?, last_seen_at = ?, app_version = ?, os_version = ?, name = coalesce(?, name) where id = ?', role, now, app, os, name, d.id);
      else this.db.run(`insert into student_devices (id, student_id, device_id, name, role, app_version, os_version, state, bound_at, last_seen_at)
        values (?, ?, ?, ?, ?, ?, ?, 'normal', ?, ?)`, crypto.randomUUID(), student, a.device_id, name, role, app, os, now, now);
      this.event(student, 'device_added', { name, count: cnt + 1 }, a.device_id);
      if (cnt > 0) this.risk(student, 'device_change', 10, { name });
      return { status: 'ok', role };
    }
    this.event(student, 'device_limit', { name }, a.device_id);
    this.risk(student, 'device_limit_hit', 15, { name });
    return { status: 'device_limit', max };
  }
  // الجلسة ← الجهاز: بعد bind ناجح، وبعدها المحتوى بيتفحص بيها (الجهاز لسه مش موقوف)
  linkSession(sessionHash: string, deviceId: string) {
    this.db.run('insert into session_devices (token_hash, device_id, bound_at) values (?, ?, ?) on conflict (token_hash) do update set device_id = excluded.device_id, bound_at = excluded.bound_at',
      sessionHash, deviceId, this.nowIso());
  }
  sessionDevice(student: string, sessionHash: string): string | null {
    return (this.one(`select s.device_id from session_devices s join student_devices d on d.device_id = s.device_id and d.student_id = ?
      where s.token_hash = ? and d.revoked_at is null`, student, sessionHash)?.device_id as string) ?? null;
  }
  deviceState(student: string, a: { device_id: string; state: string; reason?: string }) {
    if (!okDevice(a?.device_id)) fail('bad_device');
    if (!['normal', 'suspicious', 'restricted'].includes(a.state)) fail('bad_state');
    const d = this.one('select id from student_devices where student_id = ? and device_id = ? and revoked_at is null', student, a.device_id);
    if (!d) return null;
    const reason = cut(a.reason, 200);
    this.db.run('update student_devices set state = ?, state_reason = ? where id = ?', a.state, reason, d.id);
    if (a.state === 'restricted' && this.policy('jailbreak_policy') === 'restrict') this.endSessions('student_id = ? and device_id = ?', student, a.device_id);
    this.event(student, 'device_state', { state: a.state, reason }, a.device_id);
    if (a.state === 'suspicious') this.risk(student, 'device_suspicious', 15, { reason });
    if (a.state === 'restricted') this.risk(student, 'device_restricted', 30, { reason });
    return null;
  }
  logEvent(student: string, a: { type: string; entity_id?: string; data?: unknown; device_id?: string }) {
    if (!EVENTS.includes(a?.type)) fail('event_not_allowed');
    const data = a.data && typeof a.data === 'object' ? a.data as Record<string, unknown> : {};
    if (JSON.stringify(data).length > 2000) fail('event_too_large');
    const dev = okDevice(a.device_id) ? a.device_id! : null;
    this.event(student, a.type, data, dev, isUuid(a.entity_id) ? a.entity_id! : null);
    if (a.type === 'screen_capture_started' || a.type === 'screenshot_taken') this.risk(student, 'screen_capture', 10, { type: a.type });
    if (a.type === 'screen_capture_started' && this.policy('screen_capture_action') === 'stop_video') this.endSessions('student_id = ?', student);
    return null;
  }
  // بداية التشغيل: كل الفحوص، وبعدين جلسة جديدة. topic مفحوص الصلاحية قبلها (Portal.video).
  beginPlayback(student: string, topic: { id: string; course_id: string }, a: { device_id: string; app_version?: string; ip?: string }) {
    const deny = (reason: string, extra: Record<string, unknown> = {}) => ({ allowed: false, reason, ...extra });
    if (!okDevice(a?.device_id)) return deny('device_not_allowed');
    if (this.frozen(student, topic.course_id)) return deny('account_frozen');
    const d = this.one('select * from student_devices where student_id = ? and device_id = ? and revoked_at is null', student, a.device_id);
    if (!d) return deny('device_not_allowed');
    if (d.state === 'restricted' && this.policy('jailbreak_policy') === 'restrict') {
      this.event(student, 'playback_denied', { reason: 'device_restricted' }, a.device_id, topic.id);
      return deny('device_restricted');
    }
    if (verLt(cut(a.app_version, 20) ?? d.app_version ?? '1.0.0', this.policy('critical_app_version'))) return deny('update_required');
    const ov = this.one('select * from viewing_overrides where student_id = ? and topic_id = ?', student, topic.id);
    const extended = ov?.extended_until && ov.extended_until > this.nowIso();
    const days = this.policyInt('lesson_expiry_days');
    if (days > 0) {
      const first = this.one('select min(created_at) t from playback_log where student_id = ? and topic_id = ?', student, topic.id)?.t;
      if (first && Date.parse(first) + days * 864e5 < Date.parse(this.nowIso()) && !extended) return deny('expired');
    }
    const max = this.policyInt('max_playback_sessions');
    if (max > 0) {
      const used = Number(this.one('select count(*) n from playback_log where student_id = ? and topic_id = ? and counted = 1', student, topic.id).n);
      const limit = max + (Number(ov?.extra_sessions) || 0);
      if (used >= limit) { this.event(student, 'playback_denied', { reason: 'view_limit', used }, a.device_id, topic.id); return deny('view_limit', { used, limit }); }
    }
    const conc = this.policyInt('concurrent_sessions');
    if (conc > 0) {
      const active = Number(this.one('select count(*) n from playback_log where student_id = ? and ended_at is null and last_heartbeat_at > ? and device_id <> ?',
        student, this.ago(90e3), a.device_id).n);
      if (active >= conc) {
        const action = this.policy('concurrent_action');
        this.event(student, 'concurrent_playback', { action }, a.device_id, topic.id);
        this.risk(student, 'concurrent_session', 15, { action });
        if (action === 'replace') this.endSessions('student_id = ? and device_id <> ?', student, a.device_id);
        else if (action !== 'log') return deny('concurrent_session');
      }
    }
    this.endSessions('student_id = ? and device_id = ?', student, a.device_id);
    const id = crypto.randomUUID(), now = this.nowIso();
    this.db.run(`insert into playback_log (id, student_id, topic_id, course_id, device_id, ip, created_at, last_heartbeat_at, seconds_watched, counted)
      values (?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`, id, student, topic.id, topic.course_id, a.device_id, cut(a.ip, 64), now, now);
    this.db.run('update student_devices set last_seen_at = ? where id = ?', now, d.id);
    this.event(student, 'playback_started', {}, a.device_id, topic.id);
    return { allowed: true, log_id: id, session_code: id.replace(/-/g, '').slice(0, 4).toUpperCase() };
  }
  // stillOk: الـ Portal بيقول لو الموضوع لسه مسموح (المجموعة والنشر)
  heartbeat(student: string, logId: string, seconds: unknown, stillOk: (topic: string) => boolean) {
    const l = isUuid(logId) && this.one('select * from playback_log where id = ? and student_id = ?', logId, student);
    if (!l) return { active: false, reason: 'ended' };
    let reason: string | null = null;
    const d = this.one('select * from student_devices where student_id = ? and device_id = ? and revoked_at is null', student, l.device_id);
    // جلسة اتقفلت من مكان تاني (الأدمن أو تجميد أو جهاز تاني): نقول السبب لو باين
    if (l.ended_at) return { active: false, reason: !d ? 'device_revoked' : this.frozen(student, l.course_id) ? 'account_frozen'
      : d.state === 'restricted' && this.policy('jailbreak_policy') === 'restrict' ? 'device_restricted' : 'ended' };
    if (l.last_heartbeat_at < this.ago(90e3)) reason = 'expired_session';
    else if (this.frozen(student, l.course_id)) reason = 'account_frozen';
    else if (!stillOk(l.topic_id)) reason = 'no_access';
    else if (!d) reason = 'device_revoked';
    else if (d.state === 'restricted' && this.policy('jailbreak_policy') === 'restrict') reason = 'device_restricted';
    if (reason) { this.db.run('update playback_log set ended_at = ? where id = ?', this.nowIso(), l.id); return { active: false, reason }; }
    const delta = Math.max(0, Math.min(Number(seconds) || 0, 60)), total = Number(l.seconds_watched) + delta;
    this.db.run('update playback_log set last_heartbeat_at = ?, seconds_watched = ?, counted = ? where id = ?', this.nowIso(), total, l.counted || total >= 30 ? 1 : 0, l.id);
    return { active: true };
  }
  endPlayback(student: string, logId: string) { if (isUuid(logId)) this.endSessions('id = ? and student_id = ?', logId, student); return null; }
  requestReopen(student: string, topicId: string, reason: unknown) {
    if (this.one("select 1 x from reopen_requests where student_id = ? and topic_id = ? and status = 'pending'", student, topicId)) return null;
    this.db.run(`insert into reopen_requests (id, student_id, topic_id, reason, status, created_at) values (?, ?, ?, ?, 'pending', ?)`,
      crypto.randomUUID(), student, topicId, cut(reason, 300), this.nowIso());
    this.event(student, 'reopen_requested', {}, null, topicId);
    return null;
  }

  // ---------------------------------------------------------------- الأدمن
  security_student(a: { p_student: string }) {
    if (!isUuid(a?.p_student) || !this.one('select 1 x from students where id = ?', a.p_student)) fail('not_found');
    const s = a.p_student, score = this.riskScore(s);
    return {
      max_devices: this.one('select max_devices from student_limits where student_id = ?', s)?.max_devices ?? null,
      default_max_devices: this.policyInt('max_devices') || 1,
      devices: this.db.all('select id, name, role, app_version, os_version, state, state_reason, bound_at, last_seen_at, revoked_at from student_devices where student_id = ? order by revoked_at is not null, bound_at', s),
      freezes: this.db.all(`select f.id, f.course_id, c.code course_code, f.starts_at, f.ends_at, f.reason, f.created_at from student_freezes f
        left join courses c on c.id = f.course_id where f.student_id = ? order by f.starts_at desc limit 20`, s),
      reopen: this.db.all(`select r.id, r.reason, r.status, r.created_at, t.title topic_title from reopen_requests r join topics t on t.id = r.topic_id
        where r.student_id = ? order by r.status = 'pending' desc, r.created_at desc limit 10`, s),
      risk: { score, level: riskLevel(score), signals: this.db.all(`select signal, weight, created_at from risk_signals where student_id = ? and dismissed_at is null and created_at > ? order by created_at desc limit 20`, s, this.ago(30 * 864e5)) },
      events: this.db.all('select type, data, device_id, created_at from student_events where student_id = ? order by created_at desc limit 20', s),
      active_playback: this.db.all(`select p.id, t.title topic_title, p.device_id, p.created_at, p.last_heartbeat_at from playback_log p join topics t on t.id = p.topic_id
        where p.student_id = ? and p.ended_at is null and p.last_heartbeat_at > ?`, s, this.ago(90e3)),
    };
  }
  security_overview() {
    const at = this.db.all(`select r.student_id, s.full_name, sum(r.weight) score from risk_signals r join students s on s.id = r.student_id
      where r.dismissed_at is null and r.created_at > ? group by r.student_id having sum(r.weight) > 30 order by score desc limit 50`, this.ago(30 * 864e5))
      .map(r => ({ ...r, score: Math.min(100, Number(r.score)), level: riskLevel(Math.min(100, Number(r.score))) }));
    return {
      at_risk: at,
      reopen: this.db.all(`select r.id, r.student_id, s.full_name, t.title topic_title, r.reason, r.created_at from reopen_requests r
        join students s on s.id = r.student_id join topics t on t.id = r.topic_id where r.status = 'pending' order by r.created_at`),
      restricted: this.db.all(`select d.id, d.student_id, s.full_name, d.name, d.state, d.state_reason, d.last_seen_at from student_devices d join students s on s.id = d.student_id
        where d.revoked_at is null and d.state <> 'normal' order by d.last_seen_at desc`),
      frozen_now: this.db.all(`select f.id, f.student_id, s.full_name, c.code course_code, f.ends_at, f.reason from student_freezes f join students s on s.id = f.student_id
        left join courses c on c.id = f.course_id where f.starts_at <= ? and f.ends_at > ? order by f.ends_at`, this.nowIso(), this.nowIso()),
      policies: this.security_policies_get(),
    };
  }
  security_policies_get() {
    const out: Record<string, string> = {};
    for (const k of Object.keys(POLICY_DEFAULTS)) out[k] = this.policy(k);
    return out;
  }
  security_policies_save(a: { p_values: Record<string, unknown> }) {
    if (!a?.p_values || typeof a.p_values !== 'object') fail('bad_policy');
    for (const [k, raw] of Object.entries(a.p_values)) {
      const v = String(raw ?? '').trim();
      if (!POLICY_CHECK[k] || !POLICY_CHECK[k](v)) fail('bad_policy');
      this.db.run('insert into security_policies (key, value, updated_at) values (?, ?, ?) on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at', k, v, this.nowIso());
    }
    return this.security_policies_get();
  }
  private device(id: unknown) { const d = isUuid(id) && this.one('select * from student_devices where id = ?', id); if (!d) fail('not_found'); return d; }
  device_revoke(a: { p_device: string }) {
    const d = this.device(a?.p_device);
    this.db.run('update student_devices set revoked_at = ? where id = ? and revoked_at is null', this.nowIso(), d.id);
    this.endSessions('student_id = ? and device_id = ?', d.student_id, d.device_id);
    return null;
  }
  // إعادة ضبط أجهزة الطالب: كل أجهزته تتوقف، وأول جهاز يدخل منه بعدها يتسجّل من جديد
  devices_reset(a: { p_student: string }) {
    if (!isUuid(a?.p_student) || !this.one('select 1 x from students where id = ?', a.p_student)) fail('not_found');
    const n = this.db.all('select id from student_devices where student_id = ? and revoked_at is null', a.p_student).length;
    this.db.run('update student_devices set revoked_at = ? where student_id = ? and revoked_at is null', this.nowIso(), a.p_student);
    this.endSessions('student_id = ?', a.p_student);
    this.event(a.p_student, 'devices_reset', { count: n }, null);
    return { revoked: n };
  }
  device_reset_state(a: { p_device: string; p_reason?: string }) {
    const d = this.device(a?.p_device);
    this.db.run("update student_devices set state = 'normal', state_reason = null where id = ?", d.id);
    this.event(d.student_id, 'device_state_reset', { from: d.state, reason: cut(a.p_reason, 200) }, d.device_id);
    return null;
  }
  student_max_devices(a: { p_student: string; p_max: number | null }) {
    if (!isUuid(a?.p_student) || !this.one('select 1 x from students where id = ?', a.p_student)) fail('not_found');
    if (a.p_max === null || a.p_max === undefined || (a.p_max as any) === '') { this.db.run('delete from student_limits where student_id = ?', a.p_student); return null; }
    const n = Number(a.p_max);
    if (!Number.isInteger(n) || n < 1 || n > 5) fail('bad_policy');
    this.db.run('insert into student_limits (student_id, max_devices) values (?, ?) on conflict (student_id) do update set max_devices = excluded.max_devices', a.p_student, n);
    return null;
  }
  freeze_add(a: { p_student: string; p_course?: string | null; p_start: string; p_end: string; p_reason: string }, actor: string) {
    if (!isUuid(a?.p_student) || !this.one('select 1 x from students where id = ?', a.p_student)) fail('not_found');
    const course = a.p_course || null;
    if (course && (!isUuid(course) || !this.one('select 1 x from courses where id = ?', course))) fail('not_found');
    const st = Date.parse(a.p_start), en = Date.parse(a.p_end);
    if (!Number.isFinite(st) || !Number.isFinite(en) || en <= st) fail('freeze_bad_range');
    const reason = cut(a.p_reason, 300);
    if (!reason) fail('freeze_reason');
    const s = new Date(st).toISOString(), e = new Date(en).toISOString();
    if (this.one('select 1 x from student_freezes where student_id = ? and (course_id is null or ? is null or course_id = ?) and starts_at < ? and ? < ends_at', a.p_student, course, course, e, s)) fail('freeze_overlaps_existing');
    const id = crypto.randomUUID();
    this.db.run('insert into student_freezes (id, student_id, course_id, starts_at, ends_at, reason, created_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)', id, a.p_student, course, s, e, reason, actor, this.nowIso());
    if (s <= this.nowIso() && e > this.nowIso()) this.endSessions(course ? 'student_id = ? and course_id = ?' : 'student_id = ?', ...(course ? [a.p_student, course] : [a.p_student]));
    return { id };
  }
  // إنهاء تجميد: اللي ما بدأش بيتمسح، واللي شغال بيخلص دلوقتي (عشان مدته تفضل في السجل)
  freeze_end(a: { p_id: string }) {
    const f = isUuid(a?.p_id) && this.one('select * from student_freezes where id = ?', a.p_id);
    if (!f) fail('not_found');
    const now = this.nowIso();
    if (f.starts_at > now) this.db.run('delete from student_freezes where id = ?', f.id);
    else if (f.ends_at > now) this.db.run('update student_freezes set ends_at = ? where id = ?', now, f.id);
    return null;
  }
  reopen_resolve(a: { p_id: string; p_approve: boolean; p_extra?: number }, actor: string) {
    const r = isUuid(a?.p_id) && this.one("select * from reopen_requests where id = ? and status = 'pending'", a.p_id);
    if (!r) fail('request_unavailable');
    const now = this.nowIso();
    if (a.p_approve) {
      const extra = a.p_extra == null ? this.policyInt('reopen_extra_sessions') : Number(a.p_extra);
      if (!Number.isInteger(extra) || extra < 0 || extra > 50) fail('bad_policy');
      this.db.run(`insert into viewing_overrides (student_id, topic_id, extra_sessions, extended_until, granted_by, created_at) values (?, ?, ?, ?, ?, ?)
        on conflict (student_id, topic_id) do update set extra_sessions = viewing_overrides.extra_sessions + excluded.extra_sessions,
          extended_until = excluded.extended_until, granted_by = excluded.granted_by`, r.student_id, r.topic_id, extra, this.later(7 * 864e5), actor, now);
    }
    this.db.run('update reopen_requests set status = ?, resolved_by = ?, resolved_at = ? where id = ?', a.p_approve ? 'approved' : 'rejected', actor, now, r.id);
    return null;
  }
  risk_dismiss(a: { p_student: string }) {
    if (!isUuid(a?.p_student)) fail('not_found');
    this.db.run('update risk_signals set dismissed_at = ? where student_id = ? and dismissed_at is null', this.nowIso(), a.p_student);
    return null;
  }
  // تنضيف: الأحداث أقدم من 180 يوم، وجلسات التشغيل المنتهية أقدم من سنة (من النسخة الليلية)
  purge() {
    this.db.run('delete from student_events where created_at < ?', this.ago(180 * 864e5));
    this.db.run('delete from playback_log where ended_at is not null and ended_at < ?', this.ago(365 * 864e5));
  }
}
