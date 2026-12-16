import { prayerTimes } from './prayer.ts';
// قواعد حسابات المجموعات: نقل حرفي لـ backend/014_group_billing.sql على SQLite.
// كل دالة عامة هنا = دالة 014 بنفس الاسم والمدخلات والمخرجات (بالريال)، عشان شاشات الحسابات الحالية تشتغل زي ما هي.
// الفلوس جوه بالدرهم (أرقام صحيحة)، وبتتحوّل لريال على الحدود بس.
// كل نداء بيتنفّذ جوه transaction واحدة (Durable Object = كاتب واحد)، وأي خطأ = مفيش ولا كتابة.

export interface Db {
  all(sql: string, ...args: unknown[]): any[];
  run(sql: string, ...args: unknown[]): void;
}

export class BillingError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}
const fail = (code: string): never => { throw new BillingError(code); };

// ------------------------------------------------------------------ أدوات
const QAR = (c: number | null | undefined) => (c == null ? null : c / 100);
const cents = (q: unknown): number => {
  const n = Number(q);
  if (q === null || q === undefined || q === '' || !Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
};
const isUuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'))
  && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const addDays = (d: string, n: number) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const addMonths = (d: string, n: number) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCMonth(t.getUTCMonth() + n); return t.toISOString().slice(0, 10); };
const trimOrNull = (s: unknown) => { const t = typeof s === 'string' ? s.trim() : s == null ? '' : String(s).trim(); return t === '' ? null : t; };
const left = (s: string | null, n: number) => (s == null ? null : [...s].slice(0, n).join(''));
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const nameCmp = (a: string, b: string) => a.localeCompare(b, 'ar');

// زي normalize_phone + phone_is_valid في 004
export function normalizePhone(p: unknown): string | null {
  if (p == null) return null;
  let s = String(p).replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6f0));
  s = s.replace(/[\s\-().‎‏]/g, '');
  if (s === '') return null;
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (/^[0-9]{8}$/.test(s)) s = '+974' + s;
  return s;
}
const phoneValid = (p: string) => /^\+[1-9][0-9]{7,14}$/.test(p);

// _qar_text: 1,234.5 (من غير أصفار زيادة)
// سطر الدفع في رسالة الواتساب (أحمد: «التحويل فورًا» وجنبه معرّف فورًا بتاعه)، والسطر الأخير
export const PAY_LINE = 'التحويل فورًا: *ahmedakl*';
export const MSG_FOOTER = 'هذه رسالة مولّدة تلقائيًا من موقع مدار.';

export function qarText(c: number): string {
  const neg = c < 0, a = Math.abs(c), whole = Math.floor(a / 100), frac = a % 100;
  let s = whole.toLocaleString('en-US');
  if (frac) s += '.' + String(frac).padStart(2, '0').replace(/0$/, '');
  return (neg ? '-' : '') + s;
}
export function hoursText(h: number): string {
  if (h === 1) return 'ساعة واحدة';
  if (h === 2) return 'ساعتان';
  if (Number.isInteger(h) && h >= 3 && h <= 10) return `${h} ساعات`;
  return qarText(Math.round(h * 100)) + ' ساعة';
}

const DOHA = new Set(['doha university', 'university of doha', 'udst', 'university of doha for science and technology',
  'university of doha for science & technology', 'جامعة الدوحة', 'جامعة الدوحه', 'جامعة الدوحة للعلوم والتكنولوجيا']);
export const isDohaUniversity = (p: string | null) => p != null && DOHA.has(p.trim().replace(/\s+/g, ' ').toLowerCase());

// بالدرهم. null = فردي وجامعته مش مكتوبة
export function suggestRate(delivery: string, live: number, university: string | null): number | null {
  if (delivery === 'video_only') return 10000;
  if (live >= 3) return 15000;
  if (live === 2) return 20000;
  if (live === 1 && trimOrNull(university) == null) return null;
  if (live === 1) return isDohaUniversity(university) ? 25000 : 30000;
  return null;
}

// ------------------------------------------------------------------ الحسابات
export class Billing {
  private db: Db; private actor: string; private nowIso: () => string;
  constructor(db: Db, actor: string, nowIso?: () => string) { this.db = db; this.actor = actor; this.nowIso = nowIso ?? (() => new Date().toISOString()); }

  private one(sql: string, ...a: unknown[]) { return this.db.all(sql, ...a)[0]; }
  private uuid() { return crypto.randomUUID(); }

  today(): string {
    const o = this.one('select today_override from config where id = 1')?.today_override;
    if (o) return o;
    return new Date(Date.parse(this.nowIso()) + 3 * 3600e3).toISOString().slice(0, 10);   // قطر = UTC+3 طول السنة
  }
  private startOn(): string { return this.one('select start_on from config where id = 1').start_on; }

  // ---------------------------------------------------------------- الفترات
  periodBounds(on: string) {
    if (!on) fail('date_required');
    const start = this.startOn();
    if (on < start) fail('before_start');
    let month = on.slice(0, 8) + '01';
    if (Number(on.slice(8, 10)) >= 28) month = addMonths(month, 1);
    const ends_on = addDays(month, 26);
    const s = addDays(addMonths(month, -1), 27);
    return { starts_on: s > start ? s : start, ends_on };
  }
  ensurePeriod(on: string): string {
    const b = this.periodBounds(on);
    const label = MONTHS[Number(b.ends_on.slice(5, 7)) - 1] + ' ' + Number(b.ends_on.slice(0, 4));
    this.db.run('insert or ignore into billing_periods (id, label, starts_on, ends_on) values (?, ?, ?, ?)', this.uuid(), label, b.starts_on, b.ends_on);
    const p = this.one('select id from billing_periods where starts_on = ? and ends_on = ?', b.starts_on, b.ends_on);
    if (!p) fail('period_conflict');
    return p.id;
  }
  periodOpen(id: string): boolean {
    return !this.one(`select 1 x from billing_periods c, billing_periods p
      where p.id = ? and c.closed_at is not null and c.starts_on >= p.starts_on`, id);
  }
  private openPeriod(on: string): string {
    const id = this.ensurePeriod(on);
    if (this.periodOpen(id)) return id;
    const last = this.one('select max(ends_on) m from billing_periods where closed_at is not null').m;
    return this.ensurePeriod(addDays(last, 1));
  }

  // ---------------------------------------------------------------- الدفتر
  private add(e: { id?: string | null; student: string; type: string; amount: number; source: string; period: string; on: string;
    group?: string | null; session?: string | null; gross?: number | null; discount?: number; method?: string | null;
    receipt?: string | null; note?: string | null; reverses?: string | null }): string {
    if (!e.reverses && !this.periodOpen(e.period)) fail('period_closed');
    const id = e.id ?? this.uuid();
    this.db.run(`insert into ledger_entries (id, student_id, entry_type, amount, gross, discount_percent, source, group_id, session_id,
        period_id, occurred_on, method, receipt_path, note, reverses_id, created_at, created_by)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, e.student, e.type, e.amount, e.gross ?? null, e.discount ?? 0, e.source, e.group ?? null, e.session ?? null,
      e.period, e.on, e.method ?? null, trimOrNull(e.receipt), left(trimOrNull(e.note), 500), e.reverses ?? null, this.nowIso(), this.actor);
    return id;
  }
  // _billing_reverse: في نفس الفترة لو مفتوحة، وإلا أول فترة مفتوحة (بيظهر فيها تسوية)
  private reverse(entryId: string, reason: string): string {
    const e = this.one('select * from ledger_entries where id = ?', entryId);
    if (!e) fail('entry_not_found');
    if (e.reverses_id) fail('cannot_reverse_reversal');
    if (this.one('select 1 x from ledger_entries where reverses_id = ?', e.id)) fail('already_reversed');
    const period = this.periodOpen(e.period_id) ? e.period_id : this.openPeriod(e.occurred_on);
    return this.add({ student: e.student_id, type: e.entry_type === 'charge' ? 'payment' : 'charge', amount: e.amount, gross: e.gross,
      discount: e.discount_percent, source: e.source, group: e.group_id, session: e.session_id, period, on: e.occurred_on,
      method: e.method, note: reason.trim(), reverses: e.id });
  }
  admin_reverse_entry(a: { p_entry: string; p_reason: string }) {
    if (!trimOrNull(a.p_reason)) fail('reason_required');
    const e = this.one('select source from ledger_entries where id = ?', a.p_entry);
    if (!e) fail('entry_not_found');
    if (e.source === 'session') fail('use_session_edit');
    return this.reverse(a.p_entry, a.p_reason);
  }

  // ---------------------------------------------------------------- الأسعار
  groupSuggestedRate(groupId: string, on: string): number | null {
    const g = this.one('select delivery from class_groups where id = ?', groupId);
    if (!g) return null;
    const r = this.one(`select count(s.id) n, max(s.university) u from group_members m join students s on s.id = m.student_id and s.is_active = 1
      where m.group_id = ? and m.attend_mode = 'live' and coalesce(m.joined_on, ?) <= ? and coalesce(m.left_on, ?) >= ?`, groupId, on, on, on, on);
    return suggestRate(g.delivery, r.n, r.u);
  }
  memberRate(groupId: string, studentId: string, mode: string): number | null {
    const r = this.one(`select g.delivery, g.default_rate, m.rate_override, m.attend_mode from class_groups g join group_members m on m.group_id = g.id
      where g.id = ? and m.student_id = ?`, groupId, studentId);
    if (!r) return null;
    if (r.rate_override != null && (mode === 'absent' || mode === r.attend_mode || r.delivery === 'video_only')) return r.rate_override;
    if (r.delivery === 'live' && (mode === 'video' || (mode === 'absent' && r.attend_mode === 'video'))) return 10000;
    return r.default_rate;
  }

  // ---------------------------------------------------------------- المجموعات وتسجيل الحصة
  private groupOut(g: any) {
    return { id: g.id, course_id: g.course_id, title: g.title, university: g.university, professor: g.professor, section: g.section,
      delivery: g.delivery, default_rate_per_hour: QAR(g.default_rate), weekly_slots: JSON.parse(g.weekly_slots), is_active: !!g.is_active, created_at: g.created_at };
  }
  billing_groups() {
    const d = this.today();
    const groups = this.db.all('select * from class_groups');
    groups.sort((a, b) => (b.is_active - a.is_active) || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0));
    return groups.map(g => ({
      ...this.groupOut(g),
      suggested_rate: QAR(this.groupSuggestedRate(g.id, d)),
      members: this.db.all(`select s.id student_id, s.full_name name, s.university, s.phone, m.attend_mode, m.rate_override, m.joined_on, m.left_on
          from group_members m join students s on s.id = m.student_id where m.group_id = ?`, g.id)
        .sort((a, b) => nameCmp(a.name, b.name))
        .map(m => ({ student_id: m.student_id, name: m.name, university: m.university, phone: m.phone, attend_mode: m.attend_mode,
          rate_override: QAR(m.rate_override), joined_on: m.joined_on, left_on: m.left_on })),
      last_session: this.sessionStartsAt(this.one(`select session_date, start_time from class_sessions where group_id = ? and cancelled_at is null
          order by session_date desc, start_time desc limit 1`, g.id)),
    }));
  }
  private sessionStartsAt(s: any) { return s ? `${s.session_date}T${s.start_time}:00+03:00` : null; }

  billing_roster(a: { p_group: string; p_on?: string | null }) {
    const g = this.one('select * from class_groups where id = ?', a.p_group);
    if (!g) fail('group_not_found');
    const d = a.p_on || this.today();
    const l = this.one('select * from class_sessions where group_id = ? and cancelled_at is null order by session_date desc, start_time desc, created_at desc limit 1', g.id);
    const rows = this.db.all(`select s.id, s.full_name, m.attend_mode from group_members m join students s on s.id = m.student_id
        where m.group_id = ? and s.is_active = 1 and coalesce(m.joined_on, ?) <= ? and coalesce(m.left_on, ?) >= ?`, g.id, d, d, d, d)
      .sort((x, y) => nameCmp(x.full_name, y.full_name))
      .map(s => {
        const at = l ? this.one('select mode, discount_percent, price from session_attendance where session_id = ? and student_id = ?', l.id, s.id) : null;
        return { student_id: s.id, name: s.full_name, mode: g.delivery === 'video_only' ? 'video' : s.attend_mode,
          live_rate: QAR(this.memberRate(g.id, s.id, 'live')), video_rate: QAR(this.memberRate(g.id, s.id, 'video')),
          absent_rate: QAR(this.memberRate(g.id, s.id, 'absent')),
          last_mode: at?.mode ?? null, last_discount: at?.discount_percent ?? null, last_charged: at ? at.price > 0 : null };
      });
    return { group_id: g.id, title: g.title, delivery: g.delivery, rate: QAR(g.default_rate), suggested_rate: QAR(this.groupSuggestedRate(g.id, d)),
      last: l ? { date: l.session_date, hours: l.duration_hours, recorded_only: !!l.recorded_only } : null, rows };
  }

  // p_session من المتصفح: الحفظ مرتين = تعديل على نفس الحصة. p_rows = القايمة كاملة.
  billing_save_session(a: { p_session: string; p_group: string; p_date: string; p_hours: number; p_rows: any[]; p_time?: string | null;
    p_recorded_only?: boolean | null; p_mode?: string | null; p_title?: string | null; p_lesson?: string | null; p_allow_same_day?: boolean | null }) {
    if (!a.p_session) fail('session_id_required');
    if (!isUuid(a.p_session)) fail('bad_rows');
    if (!Array.isArray(a.p_rows)) fail('bad_rows');
    const hours = Number(a.p_hours);
    if (a.p_hours == null || !(hours > 0) || hours > 8 || hours * 2 !== Math.trunc(hours * 2)) fail('bad_hours');
    if (a.p_mode != null && a.p_mode !== 'in_person' && a.p_mode !== 'zoom') fail('bad_mode');
    if (!isDate(a.p_date)) fail('date_required');
    if (a.p_date > this.today()) fail('future_date');
    if (a.p_time != null && !/^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(a.p_time)) fail('bad_time');
    const ids = a.p_rows.map(r => r?.student_id);
    if (new Set(ids).size !== ids.length) fail('bad_rows');
    const g = this.one('select * from class_groups where id = ?', a.p_group);
    if (!g) fail('group_not_found');
    const recorded = !!a.p_recorded_only;

    const period = this.ensurePeriod(a.p_date);
    if (!this.periodOpen(period)) fail('period_closed');

    const s = this.one('select * from class_sessions where id = ?', a.p_session);
    const isNew = !s;
    let moved = false;
    if (s) {
      if (s.group_id !== g.id) fail('session_group_fixed');
      if (s.cancelled_at) fail('session_cancelled');
      if (!this.periodOpen(this.ensurePeriod(s.session_date))) fail('period_closed');
      moved = s.session_date !== a.p_date;
    }
    if ((isNew || moved) && !a.p_allow_same_day
        && this.one('select 1 x from class_sessions where group_id = ? and id <> ? and cancelled_at is null and session_date = ?', g.id, a.p_session, a.p_date)) {
      fail('same_day_exists');
    }
    const time = a.p_time ? a.p_time.slice(0, 5) : null;
    if (isNew) {
      this.db.run(`insert into class_sessions (id, group_id, course_id, title, session_date, start_time, mode, default_price, duration_hours, recorded_only, lesson_id, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, a.p_session, g.id, g.course_id, trimOrNull(a.p_title) ?? g.title.trim(), a.p_date, time ?? '12:00',
        a.p_mode ?? (g.delivery === 'video_only' ? 'zoom' : 'in_person'), Math.round(g.default_rate * hours), hours, recorded ? 1 : 0, a.p_lesson ?? null, this.nowIso());
    } else {
      this.db.run(`update class_sessions set title = coalesce(?, title), session_date = ?, start_time = coalesce(?, start_time), mode = coalesce(?, mode),
        duration_hours = ?, recorded_only = ?, lesson_id = coalesce(?, lesson_id) where id = ?`,
        trimOrNull(a.p_title), a.p_date, time, a.p_mode ?? null, hours, recorded ? 1 : 0, a.p_lesson ?? null, s.id);
    }

    // طالب مش في القايمة = يتشال وقيده يتعكس
    const keep = new Set(ids);
    for (const at of this.db.all('select * from session_attendance where session_id = ?', a.p_session)) {
      if (keep.has(at.student_id)) continue;
      this.db.run('delete from session_attendance where id = ?', at.id);
      if (at.ledger_entry_id) this.reverse(at.ledger_entry_id, 'حذف الطالب من الحصة');
    }

    let total = 0, n = 0;
    for (const r of a.p_rows) {
      const student = r.student_id, mode = r.mode;
      const disc = r.discount == null ? 0 : Number(r.discount);
      if (mode == null || !['live', 'video', 'absent'].includes(mode)) fail('bad_rows');
      if (!Number.isInteger(disc) || disc < 0 || disc > 100) fail('bad_discount');   // أي نسبة صحيحة (كانت 0/50/80/100 بس في 014)
      if (mode === 'live' && (recorded || g.delivery === 'video_only')) fail('no_live_here');
      if (!this.one('select 1 x from group_members where group_id = ? and student_id = ?', g.id, student)) fail('not_a_member');
      const at = this.one('select * from session_attendance where session_id = ? and student_id = ?', a.p_session, student);

      let rate: number;
      if (r.rate != null && r.rate !== '') { rate = cents(r.rate); if (Number.isNaN(rate)) fail('bad_amount'); }
      else if (at && at.mode === mode) rate = at.rate;
      else rate = this.memberRate(g.id, student, mode)!;
      if (rate < 0) fail('bad_amount');
      const gross = mode === 'absent' && !r.charge ? 0 : Math.round(hours * rate / 50) * 50;      // أقرب نص ريال
      const net = Math.round(gross * (100 - disc) / 100 / 50) * 50;
      total += net;
      if (net > 0) n++;

      if (at && !moved && at.mode === mode && at.hours === hours && at.rate === rate && at.discount_percent === disc && at.price === gross) continue;
      let entry: string | null = null;
      if (gross > 0) {
        entry = this.add({ student, type: 'charge', amount: net, source: 'session', period, on: a.p_date, group: g.id, session: a.p_session,
          gross, discount: disc, note: disc === 100 ? 'منحة' : mode === 'absent' ? 'غياب محسوب' : null });
      }
      if (!at) {
        this.db.run(`insert into session_attendance (id, session_id, student_id, mode, hours, rate, price, discount_percent, ledger_entry_id)
          values (?, ?, ?, ?, ?, ?, ?, ?, ?)`, this.uuid(), a.p_session, student, mode, hours, rate, gross, disc, entry);
      } else {
        this.db.run(`update session_attendance set mode = ?, hours = ?, rate = ?, price = ?, discount_percent = ?, ledger_entry_id = ?, marked_by = ?, marked_at = ?
          where id = ?`, mode, hours, rate, gross, disc, entry, this.actor, this.nowIso(), at.id);
        if (at.ledger_entry_id) this.reverse(at.ledger_entry_id, 'تعديل الحصة');
      }
    }
    return { session_id: a.p_session, created: isNew, charged_students: n, total: QAR(total) };
  }

  billing_cancel_session(a: { p_session: string; p_reason: string }) {
    if (!trimOrNull(a.p_reason)) fail('reason_required');
    const s = this.one('select * from class_sessions where id = ?', a.p_session);
    if (!s) fail('session_not_found');
    if (s.cancelled_at) return null;
    if (!this.periodOpen(this.ensurePeriod(s.session_date))) fail('period_closed');
    for (const at of this.db.all('select * from session_attendance where session_id = ?', s.id)) {
      this.db.run('delete from session_attendance where id = ?', at.id);
      if (at.ledger_entry_id) this.reverse(at.ledger_entry_id, a.p_reason);
    }
    this.db.run('update class_sessions set cancelled_at = ? where id = ?', this.nowIso(), s.id);
    return null;
  }

  // ---------------------------------------------------------------- الدفعات والتسويات
  private manual(id: string, student: string, type: string, amountQ: unknown, source: string, on: string | null | undefined,
    group: string | null, method: string | null, receipt: string | null, note: string | null): string {
    const d = on || this.today();
    if (!id) fail('entry_id_required');
    if (!isUuid(id)) fail('entry_id_required');
    const amount = cents(amountQ);
    if (!(amount > 0) || amount % 50 !== 0) fail('bad_amount');
    if (!isDate(d)) fail('date_required');
    if (d > this.today()) fail('future_date');
    if (!this.one('select 1 x from students where id = ?', student)) fail('student_not_found');
    const e = this.one('select * from ledger_entries where id = ?', id);
    if (e) {
      if (e.student_id === student && e.entry_type === type && e.amount === amount && e.source === source) return e.id;
      fail('entry_id_used');
    }
    return this.add({ id, student, type, amount, source, period: this.openPeriod(d), on: d, group, method, receipt, note });
  }
  billing_record_payment(a: { p_id: string; p_student: string; p_amount: number; p_method: string; p_paid_on?: string | null;
    p_receipt_path?: string | null; p_note?: string | null }) {
    if (!a.p_method || !['cash', 'transfer', 'fawran', 'other'].includes(a.p_method)) fail('method_required');
    return this.manual(a.p_id, a.p_student, 'payment', a.p_amount, 'manual', a.p_paid_on, null, a.p_method, a.p_receipt_path ?? null, a.p_note ?? null);
  }
  billing_adjust(a: { p_id: string; p_student: string; p_amount: number; p_note: string; p_on?: string | null; p_group?: string | null }) {
    if (!trimOrNull(a.p_note)) fail('reason_required');
    const n = Number(a.p_amount);
    return this.manual(a.p_id, a.p_student, n < 0 ? 'credit' : 'charge', Math.abs(n), 'adjustment', a.p_on, a.p_group ?? null, null, null, a.p_note);
  }

  // ---------------------------------------------------------------- الكشف والرسالة
  private signed(e: any) { return e.entry_type === 'charge' ? e.amount : -e.amount; }

  // القيد واللي عكسه في نفس الفترة بيلغوا بعض. عكس قيد من فترة مقفولة = تسوية في الفترة دي.
  statement(periodId: string, studentId: string) {
    const p = this.one('select * from billing_periods where id = ?', periodId);
    const opening = this.one(`select coalesce(sum(case when e.entry_type = 'charge' then e.amount else -e.amount end), 0) v
      from ledger_entries e join billing_periods b on b.id = e.period_id where e.student_id = ? and b.starts_on < ?`, studentId, p.starts_on).v;
    const cur = this.db.all(`select e.* from ledger_entries e where e.student_id = ? and e.period_id = ?
        and not exists (select 1 from ledger_entries x where x.period_id = ? and (x.reverses_id = e.id or x.id = e.reverses_id))
      order by e.seq`, studentId, periodId, periodId)
      .map(e => ({ ...e, signed: this.signed(e),
        bucket: !e.reverses_id && e.source === 'session' ? 'session' : !e.reverses_id && e.entry_type === 'payment' ? 'payment' : 'adjustment' }));
    const sum = (b: string) => cur.filter(e => e.bucket === b).reduce((t, e) => t + e.signed, 0);
    const charges = sum('session'), adj = sum('adjustment'), pay = -sum('payment');

    // سطر لكل (مجموعة، نوع، سعر، خصم). tag: غياب محسوب، أو فيديو في مجموعة حضوري
    const lines = new Map<string, any>();
    for (const e of cur.filter(x => x.bucket === 'session')) {
      const r = this.one(`select g.id gid, g.title, g.delivery, a.mode, a.rate, a.hours from session_attendance a join class_groups g on g.id = ?
        where a.ledger_entry_id = ?`, e.group_id, e.id);
      if (!r) continue;
      const tag = r.mode === 'absent' ? 'absent' : r.mode === 'video' && r.delivery === 'live' ? 'video' : null;
      const k = [r.gid, tag, r.rate, e.discount_percent].join('|');
      const l = lines.get(k) ?? { group: r.title, tag, rate: r.rate, discount: e.discount_percent, hours: 0, amount: 0 };
      l.hours += r.hours; l.amount += e.amount;
      lines.set(k, l);
    }
    const tagOrd = (t: string | null) => (t == null ? '' : t);
    const lineArr = [...lines.values()].sort((x, y) => (x.group < y.group ? -1 : x.group > y.group ? 1 : 0)
      || (tagOrd(x.tag) < tagOrd(y.tag) ? -1 : tagOrd(x.tag) > tagOrd(y.tag) ? 1 : 0) || (y.rate - x.rate) || (x.discount - y.discount));
    return {
      opening, charges, adjustments: adj, payments: pay, closing: opening + charges + adj - pay,
      lines: lineArr.map(l => ({ group: l.group, tag: l.tag, hours: l.hours, rate: l.rate, discount: l.discount, amount: l.amount })),
      adjustment_lines: cur.filter(e => e.bucket === 'adjustment').map(e => ({ note: e.note, amount: e.signed })),
    };
  }
  // رسالة الواتساب (قرار أحمد 16 ديسمبر): زي الجدول، الاسم فوق، وكل مادة في سطرين (اسمها، وبعدين الساعات × السعر = المبلغ)،
  // وتحت المجموع والمدفوع والمطلوب، وطريقة الدفع. نص عادي بعلامات واتساب (*عريض*)، والسطور اللي بتبدأ برقم قبلها RLM عشان تفضل يمين لشمال.
  message(name: string, label: string, st: ReturnType<Billing['statement']>): string {
    const R = '\u200F', rial = (c: number) => (c < 0 ? '\u2066' + qarText(c) + '\u2069' : qarText(c)) + ' ريال', bar = '━━━━━━━━━━━━';
    const out = ['السلام عليكم ورحمة الله وبركاته،', `🤖 *مدار | كشف حساب ${label}*`, `👤 *${name}*`, bar];
    for (const l of st.lines) {
      const tag = l.tag === 'absent' ? ' (غياب محسوب)' : l.tag === 'video' ? ' (فيديو)' : '';
      out.push(`${l.tag === 'video' ? '🎥' : '📚'} *${l.group}*${tag}`);
      out.push(`${R}${qarText(Math.round(l.hours * 100))} ${Number.isInteger(l.hours) && l.hours >= 3 && l.hours <= 10 ? 'ساعات' : 'ساعة'} × ${qarText(l.rate)}`
        + (l.discount > 0 ? ` (خصم ${l.discount}%)` : '') + ` = *${rial(l.amount)}*`);
    }
    for (const l of st.adjustment_lines) out.push(`${l.amount < 0 ? '➖' : '➕'} ${l.note ?? 'تسوية'}: ${R}${rial(l.amount)}`);
    if (!st.lines.length && !st.adjustment_lines.length) out.push('لا توجد حصص هذا الشهر.');
    out.push(bar);
    // أحمد (16 ديسمبر): «إجمالي شهر نوفمبر» ثم «المتبقي من شهر أكتوبر» ثم «الإجمالي»
    const mi = MONTHS.indexOf(label.split(' ')[0]), mon = mi < 0 ? 'الشهر' : 'شهر ' + MONTHS[mi], prev = mi < 0 ? 'الشهر السابق' : 'شهر ' + MONTHS[(mi + 11) % 12];
    out.push(`🧾 إجمالي ${mon}: ${R}${rial(st.charges + st.adjustments)}`);
    if (st.opening > 0) out.push(`⏳ المتبقي من ${prev}: ${R}${rial(st.opening)}`);
    if (st.opening < 0) out.push(`💚 رصيد لكم من ${prev}: ${R}${rial(-st.opening)}`);
    if (st.payments !== 0) out.push(`✅ المدفوع: ${R}${rial(st.payments)}`);
    if (st.closing > 0) out.push(`💰 *الإجمالي المطلوب: ${R}${rial(st.closing)}*`, '', `💳 ${PAY_LINE}`);
    else if (st.closing < 0) out.push(`💚 *الرصيد لصالحكم: ${R}${rial(-st.closing)}*`);
    else out.push('✅ تم السداد بالكامل، شكرًا لك.');
    out.push('', `_${MSG_FOOTER}_`);
    return out.join('\n');
  }
  private stOut(st: any) {
    return { opening: QAR(st.opening), charges: QAR(st.charges), adjustments: QAR(st.adjustments), payments: QAR(st.payments), closing: QAR(st.closing),
      lines: st.lines.map((l: any) => ({ ...l, rate: QAR(l.rate), amount: QAR(l.amount) })),
      adjustment_lines: st.adjustment_lines.map((l: any) => ({ note: l.note, amount: QAR(l.amount) })) };
  }

  billing_status() {
    const d = this.today();
    const last = this.one('select max(ends_on) m from billing_periods where closed_at is not null').m;
    const b = this.periodBounds(last ? addDays(last, 1) : this.startOn());
    return { today: d, start_on: this.startOn(), next_starts_on: b.starts_on, next_ends_on: b.ends_on, due: d >= b.ends_on };
  }
  private periodOut(p: any) { return { ...p }; }

  billing_month(a: { p_on?: string | null } = {}) {
    const id = this.ensurePeriod(a.p_on || this.billing_status().next_starts_on);
    const p = this.one('select * from billing_periods where id = ?', id);
    let rows: any[];
    if (p.closed_at) {
      rows = this.db.all(`select s.id student_id, s.full_name name, s.phone, t.* from statements t join students s on s.id = t.student_id where t.period_id = ?`, p.id)
        .map(t => ({ student_id: t.student_id, name: t.name, phone: t.phone, opening: QAR(t.opening_balance), charges: QAR(t.charges),
          adjustments: QAR(t.adjustments), payments: QAR(t.payments), closing: QAR(t.closing_balance), lines: JSON.parse(t.lines),
          adjustment_lines: JSON.parse(t.adjustment_lines), message: t.message_text, sent_at: t.sent_at, first_sent_at: t.first_sent_at }));
    } else {
      rows = [];
      for (const s of this.db.all('select s.id, s.full_name, s.phone from students s where exists (select 1 from ledger_entries e where e.student_id = s.id)')) {
        const st = this.statement(p.id, s.id);
        if (!(st.opening || st.closing || st.charges || st.payments || st.adjustments)) continue;
        rows.push({ ...this.stOut(st), student_id: s.id, name: s.full_name, phone: s.phone, message: this.message(s.full_name, p.label, st), sent_at: null, first_sent_at: null });
      }
    }
    rows.sort((x, y) => nameCmp(x.name, y.name));
    const tot = (k: string) => Math.round(rows.reduce((t, r) => t + Math.round(r[k] * 100), 0)) / 100;
    return { period: this.periodOut(p), open: this.periodOpen(p.id), can_close: !p.closed_at && this.periodOpen(p.id) && this.today() >= p.ends_on, rows,
      totals: { opening: tot('opening'), charges: tot('charges'), adjustments: tot('adjustments'), payments: tot('payments'), closing: tot('closing') } };
  }

  billing_close_period(a: { p_period: string }) {
    const p = this.one('select * from billing_periods where id = ?', a.p_period);
    if (!p) fail('period_not_found');
    if (p.closed_at || !this.periodOpen(p.id)) fail('period_closed');
    if (this.today() < p.ends_on) fail('too_early');
    for (const b of this.db.all(`select distinct b.id from billing_periods b join ledger_entries e on e.period_id = b.id where b.starts_on < ?`, p.starts_on)) {
      if (this.periodOpen(b.id)) fail('close_previous_first');
    }
    const m = this.billing_month({ p_on: p.starts_on });
    for (const r of m.rows) {
      this.db.run(`insert into statements (period_id, student_id, opening_balance, charges, adjustments, payments, closing_balance, lines, adjustment_lines, message_text)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, p.id, r.student_id, cents(r.opening), cents(r.charges), cents(r.adjustments), cents(r.payments), cents(r.closing),
        JSON.stringify(r.lines), JSON.stringify(r.adjustment_lines), r.message);
    }
    this.db.run('update billing_periods set closed_at = ?, closed_by = ? where id = ?', this.nowIso(), this.actor, p.id);
    return this.billing_month({ p_on: p.starts_on });
  }

  // ينفع يتفتح تاني طالما آخر شهر مقفول ومفيش كشف اتعلّم «اتبعت» ولا مرة
  billing_reopen_period(a: { p_period: string; p_reason: string }) {
    if (!trimOrNull(a.p_reason)) fail('reason_required');
    const p = this.one('select * from billing_periods where id = ?', a.p_period);
    if (!p || !p.closed_at) fail('period_not_closed');
    if (this.one('select 1 x from billing_periods where closed_at is not null and starts_on > ?', p.starts_on)) fail('not_last_period');
    if (this.one('select 1 x from statements where period_id = ? and first_sent_at is not null', p.id)) fail('already_sent');
    this.db.run('delete from statements where period_id = ?', p.id);
    this.db.run('update billing_periods set closed_at = null, closed_by = null, reopened_at = ?, reopen_reason = ? where id = ?',
      this.nowIso(), left(a.p_reason.trim(), 500), p.id);
    return null;
  }
  billing_mark_sent(a: { p_period: string; p_student: string; p_sent?: boolean }) {
    const on = a.p_sent !== false, now = this.nowIso();
    const t = this.one('select sent_at, first_sent_at from statements where period_id = ? and student_id = ?', a.p_period, a.p_student);
    if (!t) fail('statement_not_found');
    this.db.run('update statements set sent_at = ?, first_sent_at = ? where period_id = ? and student_id = ?',
      on ? t.sent_at ?? now : null, on ? t.first_sent_at ?? now : t.first_sent_at, a.p_period, a.p_student);
    return null;
  }

  // ---------------------------------------------------------------- مين عليه فلوس، وصفحة الطالب
  private effective(studentId: string) {
    return this.db.all(`select e.* from ledger_entries e where e.student_id = ? and e.reverses_id is null
      and not exists (select 1 from ledger_entries r where r.reverses_id = e.id) order by e.occurred_on, e.seq`, studentId);
  }
  balances() {
    const out: { student_id: string; charges: number; paid: number; balance: number; oldest_unpaid_on: string | null }[] = [];
    for (const { student_id } of this.db.all('select distinct student_id from ledger_entries')) {
      const bal = this.one(`select sum(case when entry_type = 'charge' then amount else -amount end) v from ledger_entries where student_id = ?`, student_id).v;
      const eff = this.effective(student_id);
      const ch = eff.filter(e => e.entry_type === 'charge').reduce((t, e) => t + e.amount, 0);
      const pd = eff.filter(e => e.entry_type !== 'charge').reduce((t, e) => t + e.amount, 0);
      let cum = 0, oldest: string | null = null;
      for (const e of eff.filter(x => x.entry_type === 'charge' && x.amount > 0)) { cum += e.amount; if (cum > pd) { oldest = e.occurred_on; break; } }
      out.push({ student_id, charges: ch, paid: pd, balance: bal, oldest_unpaid_on: oldest });
    }
    return out;
  }
  billing_balances() {
    const lim = addDays(this.today(), -30);
    return this.balances().filter(b => b.balance !== 0).map(b => {
      const s = this.one('select full_name, phone, university from students where id = ?', b.student_id);
      return { student_id: b.student_id, name: s.full_name, phone: s.phone, university: s.university, total: QAR(b.charges), paid: QAR(b.paid),
        balance: QAR(b.balance), oldest_unpaid_on: b.oldest_unpaid_on, overdue: b.balance > 0 && b.oldest_unpaid_on != null && b.oldest_unpaid_on < lim,
        group_ids: this.db.all('select group_id from group_members where student_id = ?', b.student_id).map(x => x.group_id) };
    }).sort((x, y) => (y.balance! - x.balance!) || nameCmp(x.name, y.name));
  }
  // جدول الأسبوع من المواعيد الأسبوعية: لكل يوم الحصص ومدتها (آخر حصة متسجلة للمجموعة، وإلا ساعتين)،
  // ومواعيد الصلاة، والتنبيهات: حصتين أقل من نص ساعة بين بعض، أو حصة داخلة على وقت صلاة.
  private slotHours(gid: string): number {
    return this.one('select duration_hours h from class_sessions where group_id = ? and cancelled_at is null order by session_date desc, created_at desc limit 1', gid)?.h ?? 2;
  }
  weekSlots() {
    return this.db.all('select id, title, delivery, weekly_slots from class_groups where is_active = 1').flatMap(g =>
      (JSON.parse(g.weekly_slots || '[]') as any[]).filter(x => x && x.day && /^\d{2}:\d{2}$/.test(x.time || ''))
        .map(x => ({ group_id: g.id as string, title: g.title as string, day: x.day as string, time: x.time as string, hours: this.slotHours(g.id) })));
  }
  schedule(a: { p_from?: string | null } = {}) {
    const from = a.p_from && isDate(a.p_from) ? a.p_from : this.today();
    const slots = this.weekSlots();
    const keys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const PR: [string, string][] = [['dhuhr', 'الظهر'], ['asr', 'العصر'], ['maghrib', 'المغرب'], ['isha', 'العشاء']];
    const days = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(from, i), key = keys[new Date(date + 'T00:00:00Z').getUTCDay()];
      const pr = prayerTimes(date);
      const list = slots.filter(x => x.day === key).map(x => ({ ...x, start: toMin(x.time), end: toMin(x.time) + Math.round(x.hours * 60), warnings: [] as string[] }))
        .sort((x, y) => x.start - y.start);
      for (let j = 1; j < list.length; j++) {
        const p = list[j - 1], c = list[j], gap = c.start - p.end;
        if (gap < 30) {
          const mins = gap === 0 ? 'دون استراحة' : `بـ ${gap === 1 ? 'دقيقة واحدة' : gap === 2 ? 'دقيقتين' : gap <= 10 ? gap + ' دقائق' : gap + ' دقيقة'} فقط`;
          c.warnings.push(gap < 0 ? `متداخلة مع ${p.title}` : `بعد ${p.title} ${mins}`);
          p.warnings.push(gap < 0 ? `متداخلة مع ${c.title}` : `قبل ${c.title} ${mins}`);
        }
      }
      for (const x of list) for (const [k, n] of PR) {
        const t = (pr as any)[k] as number;
        if (x.start < t + 15 && x.end > t) x.warnings.push(`داخلة على صلاة ${n}`);
      }
      days.push({ date, day: key, prayers: pr, sessions: list.map(x => ({ group_id: x.group_id, title: x.title, time: x.time, hours: x.hours,
        end: String(Math.floor(x.end / 60) % 24).padStart(2, '0') + ':' + String(x.end % 60).padStart(2, '0'), warnings: x.warnings,
        recorded: !!this.one('select 1 x from class_sessions where group_id = ? and session_date = ? and cancelled_at is null', x.group_id, date) })) });
    }
    return { from, days, warnings: days.reduce((t, d) => t + d.sessions.filter(s => s.warnings.length).length, 0) };
  }

  // ---------------------------------------------------------------- رابط التقويم (iCal): سري، ومفيهوش أسماء طلبة
  calendar_info() {
    return { token: this.one("select value from meta where key = 'cal_token'")?.value ?? null };
  }
  calendar_reset() {
    const t = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');
    this.db.run("insert into meta (key, value) values ('cal_token', ?) on conflict (key) do update set value = excluded.value", t);
    return { token: t };
  }
  calendarIcs(token: string): string | null {
    const want = this.one("select value from meta where key = 'cal_token'")?.value as string | undefined;
    if (!want || typeof token !== 'string' || token.length !== want.length) return null;
    let diff = 0; for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ token.charCodeAt(i);
    if (diff) return null;
    const keys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const start = this.startOn(), now = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Madar Eng//Schedule//AR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'X-WR-CALNAME:' + esc('مدار: الحصص'), 'X-WR-TIMEZONE:Asia/Qatar', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H'];
    for (const s of this.weekSlots()) {
      let d = start; for (let i = 0; i < 7 && keys[new Date(d + 'T00:00:00Z').getUTCDay()] !== s.day; i++) d = addDays(d, 1);
      // قطر +3 طول السنة (مفيش توقيت صيفي)، فبنكتب الوقت UTC
      const utc = new Date(Date.parse(`${d}T${s.time}:00+03:00`)).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
      const mins = Math.round(s.hours * 60);
      lines.push('BEGIN:VEVENT', `UID:${s.group_id}-${s.day}-${s.time.replace(':', '')}@madareng.net`, 'DTSTAMP:' + now, 'DTSTART:' + utc,
        `DURATION:PT${Math.floor(mins / 60)}H${mins % 60}M`, 'RRULE:FREQ=WEEKLY', 'SUMMARY:' + esc(s.title), 'TRANSP:OPAQUE', 'END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    // سطور iCal ما تزيدش عن 75 بايت
    const fold = (l: string) => { const out: string[] = []; let cur = '', n = 0;
      for (const ch of l) { const b = new TextEncoder().encode(ch).length; if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; } cur += ch; n += b; }
      out.push(cur); return out.join('\r\n '); };
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  // صفحة «اليوم»: حصص النهارده من المواعيد الأسبوعية، والحصص اللي فاتت ولسه ما اتسجلتش، وأرقام الشهر والرسوم
  dashboard() {
    const d = this.today(), start = this.startOn();
    const dayKey = (x: string) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(x + 'T00:00:00Z').getUTCDay()];
    const groups = this.db.all('select id, title, delivery, weekly_slots from class_groups where is_active = 1')
      .map(g => ({ ...g, slots: (JSON.parse(g.weekly_slots || '[]') as any[]).filter(x => x && x.day) }));
    const recorded = (gid: string, on: string) => !!this.one('select 1 x from class_sessions where group_id = ? and session_date = ? and cancelled_at is null', gid, on);
    const slotsOn = (on: string) => groups.flatMap(g => g.slots.filter((x: any) => x.day === dayKey(on))
      .map((x: any) => ({ group_id: g.id, title: g.title, date: on, time: x.time || '', recorded: recorded(g.id, on) })))
      .sort((x, y) => (x.time < y.time ? -1 : x.time > y.time ? 1 : 0));
    const today = d >= start ? slotsOn(d) : [];
    const missed: any[] = [];
    const st = this.billing_status();
    // الحصص اللي لسه ينفع تتسجل بس: من أول الشهر المفتوح
    for (let i = 14; i >= 1; i--) { const on = addDays(d, -i); if (on >= start && on >= st.next_starts_on) missed.push(...slotsOn(on).filter(x => !x.recorded)); }

    const m = d >= start ? this.billing_month({ p_on: st.next_starts_on }) : null;
    const per = m ? m.period : null;
    // ساعات الحصص كل أسبوع في الشهر المفتوح (حصة واحدة = مدتها، مهما كان عدد الطلبة)
    const weeks: { from: string; to: string; hours: number; sessions: number }[] = [];
    if (per) {
      for (let f = per.starts_on; f <= per.ends_on; f = addDays(f, 7)) {
        const t = addDays(f, 6) < per.ends_on ? addDays(f, 6) : per.ends_on;
        const r = this.one('select coalesce(sum(duration_hours), 0) h, count(*) n from class_sessions where cancelled_at is null and session_date between ? and ?', f, t);
        weeks.push({ from: f, to: t, hours: r.h, sessions: r.n });
      }
    }
    // آخر 6 شهور مقفولة: الحصص والتسويات، والمدفوع
    const months = this.db.all(`select p.label, p.starts_on, coalesce(sum(t.charges + t.adjustments), 0) billed, coalesce(sum(t.payments), 0) paid
      from billing_periods p left join statements t on t.period_id = p.id where p.closed_at is not null group by p.id order by p.starts_on desc limit 6`)
      .reverse().map(r => ({ label: r.label, billed: QAR(r.billed), paid: QAR(r.paid) }));
    const lastClosed = this.one('select id, label from billing_periods where closed_at is not null order by starts_on desc limit 1');
    const unsent = lastClosed ? this.one('select count(*) n from statements where period_id = ? and sent_at is null and closing_balance > 0', lastClosed.id).n : 0;
    // حضور آخر 7 أيام لكل مجموعة
    const att = this.db.all(`select g.title, sum(a.mode = 'live') live, sum(a.mode = 'video') video, sum(a.mode = 'absent') absent
      from session_attendance a join class_sessions c on c.id = a.session_id join class_groups g on g.id = c.group_id
      where c.cancelled_at is null and c.session_date between ? and ? group by g.id order by g.title`, addDays(d, -6), d);
    const debt = this.billing_balances().filter(b => (b.balance ?? 0) > 0);
    return { today: d, start_on: start, before_start: d < start, today_sessions: today, missed,
      period: per && { id: per.id, label: per.label, starts_on: per.starts_on, ends_on: per.ends_on, can_close: m!.can_close, days_left: Math.max(0, Math.round((Date.parse(per.ends_on) - Date.parse(d)) / 864e5)) },
      totals: m ? m.totals : null, students_billed: m ? m.rows.length : 0, weeks, months,
      last_closed: lastClosed && { label: lastClosed.label, unsent }, attendance: att,
      debtors: debt.slice(0, 5).map(b => ({ student_id: b.student_id, name: b.name, balance: b.balance, overdue: b.overdue })), debtors_count: debt.length,
      debt_total: Math.round(debt.reduce((t, b) => t + Math.round((b.balance ?? 0) * 100), 0)) / 100 };
  }
  // ---------------------------------------------------------------- صفحة المجموعة وصفحة الطالب: كل حاجة في مكان واحد
  // الشهر المفتوح (من غير ما يتعمل لو مش موجود)
  private openRange() {
    const st = this.billing_status();
    return { label: this.one('select label from billing_periods where starts_on = ?', st.next_starts_on)?.label ?? null, from: st.next_starts_on as string, to: st.next_ends_on as string };
  }
  // المواعيد الجاية من المواعيد الأسبوعية (أول n من النهارده)
  private nextSlots(slots: { day: string; time: string }[], n: number) {
    const keys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], out: { date: string; time: string }[] = [];
    for (let i = 0; i < 14 && out.length < n; i++) {
      const on = addDays(this.today(), i), k = keys[new Date(on + 'T00:00:00Z').getUTCDay()];
      for (const s of slots.filter(x => x.day === k).sort((x, y) => (x.time < y.time ? -1 : 1))) if (out.length < n) out.push({ date: on, time: s.time || '' });
    }
    return out;
  }
  billing_group(a: { p_group: string }) {
    const g = this.one('select * from class_groups where id = ?', a.p_group);
    if (!g) fail('group_not_found');
    const R = this.openRange(), bal = new Map(this.balances().map(b => [b.student_id, b.balance]));
    const members = this.db.all(`select m.*, s.full_name, s.phone from group_members m join students s on s.id = m.student_id where m.group_id = ?`, g.id)
      .sort((x, y) => (x.left_on ? 1 : 0) - (y.left_on ? 1 : 0) || nameCmp(x.full_name, y.full_name))
      .map(m => {
        const t = this.one(`select coalesce(sum(a.mode = 'live'), 0) live, coalesce(sum(a.mode = 'video'), 0) video, coalesce(sum(a.mode = 'absent'), 0) absent,
            coalesce(sum(l.amount), 0) charged from session_attendance a join class_sessions c on c.id = a.session_id left join ledger_entries l on l.id = a.ledger_entry_id
            where a.student_id = ? and c.group_id = ? and c.cancelled_at is null and c.session_date between ? and ?`, m.student_id, g.id, R.from, R.to);
        return { student_id: m.student_id, name: m.full_name, phone: m.phone, attend_mode: m.attend_mode, rate_override: QAR(m.rate_override), joined_on: m.joined_on, left_on: m.left_on,
          balance: QAR(bal.get(m.student_id) ?? 0), month: { live: t.live, video: t.video, absent: t.absent, charged: QAR(t.charged) } };
      });
    const sessions = this.db.all(`select c.id, c.session_date, c.start_time, c.duration_hours, c.recorded_only,
        coalesce(sum(a.mode = 'live'), 0) live, coalesce(sum(a.mode = 'video'), 0) video, coalesce(sum(a.mode = 'absent'), 0) absent, coalesce(sum(l.amount), 0) charged
        from class_sessions c left join session_attendance a on a.session_id = c.id left join ledger_entries l on l.id = a.ledger_entry_id
        where c.group_id = ? and c.cancelled_at is null group by c.id order by c.session_date desc, c.start_time desc limit 30`, g.id)
      .map(c => ({ id: c.id, date: c.session_date, time: c.start_time, hours: c.duration_hours, recorded_only: !!c.recorded_only, live: c.live, video: c.video, absent: c.absent, charged: QAR(c.charged) }));
    const m = this.one(`select count(*) n, coalesce(sum(duration_hours), 0) h from class_sessions where group_id = ? and cancelled_at is null and session_date between ? and ?`, g.id, R.from, R.to);
    const billed = this.one(`select coalesce(sum(l.amount), 0) v from ledger_entries l join class_sessions c on c.id = l.session_id
        where c.group_id = ? and l.entry_type = 'charge' and c.cancelled_at is null and c.session_date between ? and ?`, g.id, R.from, R.to).v;
    const slots = (JSON.parse(g.weekly_slots || '[]') as any[]).filter(x => x && x.day);
    return { id: g.id, month: { label: R.label, from: R.from, to: R.to, sessions: m.n, hours: m.h, billed: QAR(billed) },
      next: g.is_active ? this.nextSlots(slots, 3) : [], members, sessions };
  }
  // ملفات المجموعة
  group_files(a: { p_group: string }) {
    return this.db.all('select id, title, r2_key, size, created_at from group_files where group_id = ? and deleted_at is null order by created_at desc', a.p_group)
      .map(f => ({ id: f.id, title: f.title, url: '/api/' + f.r2_key, size: f.size, created_at: f.created_at }));
  }
  group_file_add(a: { p_group: string; p_title: string; p_key: string; p_size: number }) {
    if (!this.one('select 1 x from class_groups where id = ?', a.p_group)) fail('group_not_found');
    if (typeof a.p_key !== 'string' || !a.p_key.startsWith(`group-files/${a.p_group}/`) || !/^group-files\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf$/.test(a.p_key)) fail('bad_file');
    const title = String(a.p_title ?? '').trim().replace(/\s+/g, ' ').replace(/\.pdf$/i, '');
    if (!title || [...title].length > 200) fail('bad_title');
    const id = this.uuid();
    this.db.run('insert into group_files (id, group_id, title, r2_key, size, created_at) values (?, ?, ?, ?, ?, ?)', id, a.p_group, title, a.p_key, Math.max(0, Math.round(Number(a.p_size) || 0)), this.nowIso());
    return { id };
  }
  group_file_update(a: { p_id: string; p_title?: string; p_delete?: boolean }) {
    const f = this.one('select * from group_files where id = ? and deleted_at is null', a.p_id);
    if (!f) fail('not_found');
    if (a.p_delete) { this.db.run('update group_files set deleted_at = ? where id = ?', this.nowIso(), f.id); return { deleted: true }; }
    const title = String(a.p_title ?? '').trim().replace(/\s+/g, ' ');
    if (!title || [...title].length > 200) fail('bad_title');
    this.db.run('update group_files set title = ? where id = ?', title, f.id);
    return { id: f.id };
  }
  // إضافات صفحة الطالب: الشهر المفتوح، وحضوره، ومواعيده الجاية
  private studentExtra(id: string) {
    const R = this.openRange();
    const att = this.db.all(`select c.session_date, c.start_time, c.duration_hours, g.id gid, g.title, a.mode, coalesce(l.amount, 0) charged
        from session_attendance a join class_sessions c on c.id = a.session_id join class_groups g on g.id = c.group_id left join ledger_entries l on l.id = a.ledger_entry_id
        where a.student_id = ? and c.cancelled_at is null order by c.session_date desc, c.start_time desc limit 40`, id)
      .map(r => ({ date: r.session_date, time: r.start_time, hours: r.duration_hours, group_id: r.gid, title: r.title, mode: r.mode, charged: QAR(r.charged) }));
    const t = this.one(`select coalesce(sum(a.mode = 'live'), 0) live, coalesce(sum(a.mode = 'video'), 0) video, coalesce(sum(a.mode = 'absent'), 0) absent,
        coalesce(sum(case when a.mode != 'absent' then c.duration_hours else 0 end), 0) hours
        from session_attendance a join class_sessions c on c.id = a.session_id where a.student_id = ? and c.cancelled_at is null and c.session_date between ? and ?`, id, R.from, R.to);
    const sum = (type: string) => this.one(`select coalesce(sum(amount), 0) v from ledger_entries where student_id = ? and occurred_on between ? and ? and entry_type ${type}`, id, R.from, R.to).v;
    const gs = this.db.all(`select g.id, g.title, g.weekly_slots from group_members m join class_groups g on g.id = m.group_id where m.student_id = ? and m.left_on is null and g.is_active = 1`, id);
    const next = gs.flatMap(g => this.nextSlots((JSON.parse(g.weekly_slots || '[]') as any[]).filter(x => x && x.day), 3).map(x => ({ ...x, title: g.title, group_id: g.id })))
      .sort((x, y) => (x.date + x.time < y.date + y.time ? -1 : 1)).slice(0, 3);
    return { month: { label: R.label, from: R.from, to: R.to, live: t.live, video: t.video, absent: t.absent, hours: t.hours, charged: QAR(sum("= 'charge'")), paid: QAR(sum("!= 'charge'")) },
      attendance: att, next };
  }

  // ---------------------------------------------------------------- الفلوس: الدفعات، والإيراد
  // الدفعات (والخصومات) في فترة: الافتراضي الشهر المفتوح. القيود المعكوسة بتظهر بعلامة، ومش بتدخل في المجموع.
  payments_list(a: { p_from?: string | null; p_to?: string | null } = {}) {
    const R = this.openRange();
    const from = a.p_from && isDate(a.p_from) ? a.p_from : R.from, to = a.p_to && isDate(a.p_to) ? a.p_to : R.to;
    const rows = this.db.all(`select e.*, s.full_name, exists (select 1 from ledger_entries r where r.reverses_id = e.id) reversed
        from ledger_entries e join students s on s.id = e.student_id
        where e.entry_type != 'charge' and e.reverses_id is null and e.occurred_on between ? and ? order by e.occurred_on desc, e.seq desc`, from, to)
      .map(e => ({ id: e.id, student_id: e.student_id, name: e.full_name, type: e.entry_type, source: e.source, amount: QAR(e.amount), on: e.occurred_on,
        method: e.method, receipt_path: e.receipt_path, note: e.note, reversed: !!e.reversed }));
    const live = rows.filter(r => !r.reversed);
    const by: Record<string, number> = {};
    for (const r of live.filter(x => x.type === 'payment')) by[r.method || 'other'] = Math.round(((by[r.method || 'other'] || 0) + r.amount!) * 100) / 100;
    const tot = (xs: typeof rows) => Math.round(xs.reduce((t, r) => t + Math.round(r.amount! * 100), 0)) / 100;
    return { from, to, label: from === R.from && to === R.to ? R.label : null, rows,
      total_paid: tot(live.filter(r => r.type === 'payment')), total_credit: tot(live.filter(r => r.type === 'credit')), by_method: by };
  }
  // الإيراد: لكل شهر فوترة (آخر 12) المطلوب من الحصص والتسويات والمحصّل، ولكل مجموعة في الشهر المختار
  revenue(a: { p_period?: string | null } = {}) {
    const per = this.db.all('select id, label, starts_on, ends_on, closed_at from billing_periods order by starts_on desc limit 12');
    const sum = (sql: string, ...p: unknown[]) => this.one(sql, ...p).v as number;
    const months = per.map(p => {
      const charged = sum(`select coalesce(sum(amount), 0) v from ledger_entries where period_id = ? and entry_type = 'charge'`, p.id);
      const credit = sum(`select coalesce(sum(amount), 0) v from ledger_entries where period_id = ? and entry_type = 'credit'`, p.id);
      const paid = sum(`select coalesce(sum(amount), 0) v from ledger_entries where period_id = ? and entry_type = 'payment'`, p.id);
      const hours = sum(`select coalesce(sum(duration_hours), 0) v from class_sessions where cancelled_at is null and session_date between ? and ?`, p.starts_on, p.ends_on);
      return { id: p.id, label: p.label, starts_on: p.starts_on, ends_on: p.ends_on, closed: !!p.closed_at, billed: QAR(charged - credit), charged: QAR(charged), credit: QAR(credit), paid: QAR(paid), hours };
    }).reverse();
    const pick = per.find(p => p.id === a.p_period) ?? per[0];
    const groups = pick ? this.db.all(`select g.id, g.title, count(distinct c.id) sessions, coalesce(sum(l.amount), 0) billed
        from class_sessions c join class_groups g on g.id = c.group_id left join session_attendance at on at.session_id = c.id left join ledger_entries l on l.id = at.ledger_entry_id
        where c.cancelled_at is null and c.session_date between ? and ? group by g.id order by billed desc`, pick.starts_on, pick.ends_on)
      .map(g => ({ id: g.id, title: g.title, sessions: g.sessions,
        hours: sum('select coalesce(sum(duration_hours), 0) v from class_sessions where group_id = ? and cancelled_at is null and session_date between ? and ?', g.id, pick.starts_on, pick.ends_on),
        billed: QAR(g.billed) })) : [];
    return { months, period: pick ? { id: pick.id, label: pick.label } : null, groups };
  }

  billing_student(a: { p_student: string }) {
    const s = this.one('select * from students where id = ?', a.p_student);
    if (!s) fail('student_not_found');
    let run = 0;
    return {
      ...this.studentOut(s), ...this.studentExtra(s.id),
      balance: QAR(this.one(`select coalesce(sum(case when entry_type = 'charge' then amount else -amount end), 0) v from ledger_entries where student_id = ?`, s.id).v),
      groups: this.db.all(`select m.*, g.title from group_members m join class_groups g on g.id = m.group_id where m.student_id = ? order by g.title`, s.id)
        .map(m => ({ group_id: m.group_id, student_id: m.student_id, attend_mode: m.attend_mode, rate_per_hour_override: QAR(m.rate_override),
          joined_on: m.joined_on, left_on: m.left_on, title: m.title })),
      statements: this.db.all(`select t.*, p.label, p.ends_on from statements t join billing_periods p on p.id = t.period_id where t.student_id = ? order by p.starts_on desc`, s.id)
        .map(t => ({ period_id: t.period_id, student_id: t.student_id, opening_balance: QAR(t.opening_balance), charges: QAR(t.charges), adjustments: QAR(t.adjustments),
          payments: QAR(t.payments), closing_balance: QAR(t.closing_balance), lines: JSON.parse(t.lines), adjustment_lines: JSON.parse(t.adjustment_lines),
          message_text: t.message_text, sent_at: t.sent_at, first_sent_at: t.first_sent_at, label: t.label, ends_on: t.ends_on })),
      entries: this.db.all(`select e.*, g.title group_title, exists (select 1 from ledger_entries r where r.reverses_id = e.id) reversed
          from ledger_entries e left join class_groups g on g.id = e.group_id where e.student_id = ? order by e.occurred_on, e.seq`, s.id)
        .map(e => { run += this.signed(e); return { id: e.id, student_id: e.student_id, entry_type: e.entry_type, amount_qar: QAR(e.amount), gross_qar: QAR(e.gross),
          discount_percent: e.discount_percent, source: e.source, group_id: e.group_id, session_id: e.session_id, period_id: e.period_id, occurred_on: e.occurred_on,
          method: e.method, receipt_path: e.receipt_path, note: e.note, reverses_id: e.reverses_id, created_at: e.created_at, group_title: e.group_title,
          balance_after: QAR(run), reversed: !!e.reversed }; }),
    };
  }
  billing_link_suggestions() { return []; }   // حسابات التطبيق لسه على Supabase (المرحلة 3)

  // ---------------------------------------------------------------- الطلبة والمجموعات والأعضاء (بدل الجداول المباشرة في Supabase)
  studentOut(s: any) {
    return { id: s.id, full_name: s.full_name, phone: s.phone, university: s.university, user_id: s.user_id, notes: s.notes, is_active: !!s.is_active, created_at: s.created_at };
  }
  private cleanStudent(v: any, old?: any) {
    const name = v.full_name !== undefined ? String(v.full_name ?? '').trim().replace(/\s+/g, ' ') : old.full_name;
    if (!name || [...name].length > 120) fail('bad_name');
    const phone = v.phone !== undefined ? normalizePhone(v.phone) : old?.phone ?? null;
    if (phone != null && !phoneValid(phone)) fail('bad_phone');
    const uni = v.university !== undefined ? trimOrNull(v.university) : old?.university ?? null;
    if (uni != null && [...uni].length > 120) fail('bad_university');
    const notes = v.notes !== undefined ? trimOrNull(v.notes) : old?.notes ?? null;
    if (notes != null && [...notes].length > 1000) fail('bad_notes');
    const active = v.is_active !== undefined ? (v.is_active ? 1 : 0) : old ? old.is_active : 1;
    return { name, phone, uni, notes, active };
  }
  students_list() { return this.db.all('select * from students').sort((a, b) => nameCmp(a.full_name, b.full_name)).map(s => this.studentOut(s)); }
  student_create(v: any) {
    const c = this.cleanStudent(v);
    const id = v.id && isUuid(v.id) ? v.id : this.uuid();
    if (this.one('select 1 x from students where id = ?', id)) return { id };   // نفس الضغطة مرتين
    this.db.run('insert into students (id, full_name, phone, university, notes, is_active, created_at) values (?, ?, ?, ?, ?, ?, ?)',
      id, c.name, c.phone, c.uni, c.notes, c.active, this.nowIso());
    return { id };
  }
  student_update(id: string, v: any) {
    const old = this.one('select * from students where id = ?', id);
    if (!old) fail('student_not_found');
    const c = this.cleanStudent(v, old);
    this.db.run('update students set full_name = ?, phone = ?, university = ?, notes = ?, is_active = ? where id = ?', c.name, c.phone, c.uni, c.notes, c.active, id);
    return null;
  }
  private cleanGroup(v: any, old?: any) {
    const pick = (k: string, d: any) => (v[k] !== undefined ? v[k] : d);
    const title = String(pick('title', old?.title) ?? '').trim();
    if (!title || [...title].length > 200) fail('bad_title');
    const delivery = pick('delivery', old?.delivery ?? 'live');
    if (delivery !== 'live' && delivery !== 'video_only') fail('bad_delivery');
    const rate = v.default_rate_per_hour !== undefined ? cents(v.default_rate_per_hour) : old?.default_rate;
    if (rate == null || Number.isNaN(rate) || rate < 0) fail('bad_amount');
    const slots = v.weekly_slots !== undefined ? v.weekly_slots : old ? JSON.parse(old.weekly_slots) : [];
    if (!Array.isArray(slots)) fail('bad_slots');
    return { title, delivery, rate, slots: JSON.stringify(slots), course: trimOrNull(pick('course_id', old?.course_id)), uni: trimOrNull(pick('university', old?.university)),
      prof: trimOrNull(pick('professor', old?.professor)), section: trimOrNull(pick('section', old?.section)),
      active: v.is_active !== undefined ? (v.is_active ? 1 : 0) : old ? old.is_active : 1 };
  }
  group_create(v: any) {
    const c = this.cleanGroup(v), id = v.id && isUuid(v.id) ? v.id : this.uuid();
    this.db.run(`insert into class_groups (id, course_id, title, university, professor, section, delivery, default_rate, weekly_slots, is_active, created_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, c.course, c.title, c.uni, c.prof, c.section, c.delivery, c.rate, c.slots, c.active, this.nowIso());
    return { id };
  }
  group_update(id: string, v: any) {
    const old = this.one('select * from class_groups where id = ?', id);
    if (!old) fail('group_not_found');
    const c = this.cleanGroup(v, old);
    this.db.run(`update class_groups set course_id = ?, title = ?, university = ?, professor = ?, section = ?, delivery = ?, default_rate = ?, weekly_slots = ?, is_active = ?
      where id = ?`, c.course, c.title, c.uni, c.prof, c.section, c.delivery, c.rate, c.slots, c.active, id);
    return null;
  }
  member_upsert(v: any) {
    if (!this.one('select 1 x from class_groups where id = ?', v.group_id)) fail('group_not_found');
    if (!this.one('select 1 x from students where id = ?', v.student_id)) fail('student_not_found');
    const mode = v.attend_mode ?? 'live';
    if (mode !== 'live' && mode !== 'video') fail('bad_mode');
    const old = this.one('select * from group_members where group_id = ? and student_id = ?', v.group_id, v.student_id);
    if (old) this.db.run('update group_members set attend_mode = ?, left_on = ? where group_id = ? and student_id = ?', mode, v.left_on ?? null, v.group_id, v.student_id);
    else this.db.run('insert into group_members (group_id, student_id, attend_mode, left_on) values (?, ?, ?, ?)', v.group_id, v.student_id, mode, v.left_on ?? null);
    return null;
  }
  member_update(groupId: string, studentId: string, v: any) {
    const old = this.one('select * from group_members where group_id = ? and student_id = ?', groupId, studentId);
    if (!old) fail('not_a_member');
    const mode = v.attend_mode !== undefined ? v.attend_mode : old.attend_mode;
    if (mode !== 'live' && mode !== 'video') fail('bad_mode');
    const over = v.rate_per_hour_override !== undefined ? (v.rate_per_hour_override == null ? null : cents(v.rate_per_hour_override)) : old.rate_override;
    if (over != null && (Number.isNaN(over) || over < 0)) fail('bad_amount');
    const joined = v.joined_on !== undefined ? v.joined_on : old.joined_on, leftOn = v.left_on !== undefined ? v.left_on : old.left_on;
    for (const d of [joined, leftOn]) if (d != null && !isDate(d)) fail('date_required');
    if (joined && leftOn && leftOn < joined) fail('bad_dates');
    this.db.run('update group_members set attend_mode = ?, rate_override = ?, joined_on = ?, left_on = ? where group_id = ? and student_id = ?',
      mode, over, joined ?? null, leftOn ?? null, groupId, studentId);
    return null;
  }
  // له حصص = ما يتشالش (الشاشة بتسجّل تاريخ خروج بدل كده)
  member_delete(groupId: string, studentId: string) {
    if (this.one(`select 1 x from session_attendance a join class_sessions s on s.id = a.session_id where a.student_id = ? and s.group_id = ?`, studentId, groupId)) fail('has_sessions');
    this.db.run('delete from group_members where group_id = ? and student_id = ?', groupId, studentId);
    return null;
  }
  member_has_sessions(groupId: string, studentId: string) {
    return !!this.one(`select 1 x from session_attendance a join class_sessions s on s.id = a.session_id where a.student_id = ? and s.group_id = ?`, studentId, groupId);
  }
  recent_sessions(limit = 40) {
    return this.db.all(`select * from class_sessions where cancelled_at is null order by session_date desc, start_time desc limit ?`, Math.min(limit, 500)).map(s => ({
      id: s.id, title: s.title, group_id: s.group_id, starts_at: this.sessionStartsAt(s), duration_hours: s.duration_hours, recorded_only: !!s.recorded_only,
      attendance: this.db.all('select mode, price, discount_percent from session_attendance where session_id = ?', s.id)
        .map(a => ({ mode: a.mode, price_qar: QAR(a.price), discount_percent: a.discount_percent })),
    }));
  }
  session_attendance(sessionId: string) {
    return this.db.all('select student_id, mode, rate, price, discount_percent from session_attendance where session_id = ?', sessionId)
      .map(a => ({ student_id: a.student_id, mode: a.mode, rate_per_hour: QAR(a.rate), price_qar: QAR(a.price), discount_percent: a.discount_percent }));
  }
  closed_periods(limit = 12) {
    return this.db.all('select * from billing_periods where closed_at is not null order by starts_on desc limit ?', Math.min(limit, 120));
  }
}
