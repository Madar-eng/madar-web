// بيانات تجربة لنسخة التجربة بس (طلب أحمد 16 ديسمبر: «املاها بيانات تجربة»). كل الأسماء وهمية.
// بتمسح الحسابات، وتبدأ الحسابات من قبل النهارده بـ 7 أسابيع، وتعمل مجموعات بمواعيد أسبوعية (منها النهارده)،
// وحصص متسجلة في الأسابيع اللي فاتت (وكام حصة فاتت من غير تسجيل)، ودفعات ومبالغ لسه عليهم، وتقفل الشهر اللي فات.
// «امسح كل البيانات» في /trial بيمسحها.
// api = { rpc(name, args) -> data، wipe(), log(text, cls) }

const NAMES = [
  'يوسف التجريبي', 'مريم التجريبية', 'عمر التجريبي', 'نورة التجريبية', 'حمد التجريبي', 'لولوة التجريبية',
  'سالم التجريبي', 'العنود التجريبية', 'فهد التجريبي', 'شيخة التجريبية', 'جاسم التجريبي', 'دانة التجريبية',
  'خليفة التجريبي', 'روضة التجريبية'];
const UNIS = ['Doha University', 'Qatar University', 'Doha University', 'Lusail University'];
const KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// أرقام عشوائية ثابتة (نفس البيانات كل مرة)
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const keyOf = d => KEYS[new Date(d + 'T12:00:00Z').getUTCDay()];

export async function seedDemo(api) {
  const { rpc, log } = api, R = rng(20261216);
  await api.wipe(); log('مُسحت البيانات.');
  await rpc('staging_set_clock', { today: null });
  const today = (await rpc('billing_status')).today;
  const k0 = keyOf(today), k = n => KEYS[(KEYS.indexOf(k0) + n + 7) % 7];
  // بداية الحسابات: يوم 28 قبل النهارده بشهرين تقريبًا، عشان يبقى فيه شهر مقفول وشهر مفتوح
  const t = new Date(today + 'T12:00:00Z'); t.setUTCMonth(t.getUTCMonth() - (t.getUTCDate() >= 28 ? 1 : 2)); t.setUTCDate(28);
  const start = t.toISOString().slice(0, 10);
  await rpc('staging_set_clock', { start_on: start, today: null });
  log(`بداية الحسابات ${start}، واليوم ${today}.`);

  const studs = [];
  for (let i = 0; i < NAMES.length; i++) {
    const id = crypto.randomUUID();
    await rpc('student_create', { id, full_name: NAMES[i], phone: `+9745550${String(1000 + i).padStart(4, '0')}`, university: i === 13 ? null : UNIS[i % UNIS.length] });
    studs.push(id);
  }
  // المجموعات: مواعيد منها النهارده (حصتين ورا بعض بـ 15 دقيقة، والتانية داخلة على المغرب)، وباقي الأسبوع
  const G = [
    { title: 'Heat Transfer (B) 1', university: 'Doha University', professor: 'Dr. Example', section: 'B', rate: 150, slots: [{ day: k0, time: '14:00' }, { day: k(3), time: '14:00' }], members: [0, 1, 2, 3, 4], video: [4] },
    { title: 'Calc 2 · Section A', university: 'Doha University', professor: 'Dr. Sample', section: 'A', rate: 200, slots: [{ day: k0, time: '16:15' }, { day: k(2), time: '19:30' }], members: [5, 6], video: [] },
    { title: 'Basic Fluid AECH 2142', university: 'Doha University', professor: 'Dr. Demo', section: 'C', rate: 150, slots: [{ day: k(1), time: '17:00' }, { day: k(4), time: '17:00' }], members: [7, 8, 9, 10, 2], video: [10] },
    { title: 'Thermodynamics · فردي', university: 'Qatar University', professor: null, section: null, rate: 300, slots: [{ day: k(2), time: '12:00' }], members: [11], video: [] },
    { title: 'Linear Algebra · فيديو', university: null, professor: null, section: null, rate: 100, delivery: 'video_only', slots: [{ day: k(5), time: '20:00' }], members: [12, 13, 0], video: [12, 13, 0] },
  ];
  for (const g of G) {
    g.id = crypto.randomUUID();
    await rpc('group_create', { id: g.id, title: g.title, university: g.university, professor: g.professor, section: g.section, delivery: g.delivery || 'live',
      default_rate_per_hour: g.rate, weekly_slots: g.slots });
    for (const m of g.members) await rpc('member_upsert', { group_id: g.id, student_id: studs[m], attend_mode: g.video.includes(m) || g.delivery ? 'video' : 'live' });
  }
  log(`${studs.length} طالبًا و${G.length} مجموعات.`);

  // الحصص: كل موعد من بداية الحسابات لحد امبارح، ونسيب آخر حصتين فاتوا من غير تسجيل
  let n = 0;
  const all = [];
  for (let d = start; d < today; d = addDays(d, 1)) for (const g of G) for (const s of g.slots.filter(x => x.day === keyOf(d))) all.push({ g, s, d });
  const skip = new Set(all.slice(-4).filter((_, i) => i % 2 === 0).map(x => x.g.id + x.d));
  for (const { g, s, d } of all) {
    if (skip.has(g.id + d)) continue;
    const hours = R() < 0.25 ? 1.5 : 2;
    const rows = g.members.map(m => {
      const video = g.video.includes(m) || g.delivery;
      if (video) return { student_id: studs[m], mode: 'video' };
      const r = R();
      return r < 0.1 ? { student_id: studs[m], mode: 'absent' } : r < 0.18 ? { student_id: studs[m], mode: 'video' } : { student_id: studs[m], mode: 'live' };
    });
    await rpc('billing_save_session', { p_session: crypto.randomUUID(), p_group: g.id, p_date: d, p_time: s.time, p_hours: hours, p_rows: rows,
      p_recorded_only: g.delivery === 'video_only' ? true : null });
    n++;
  }
  log(`سُجّلت ${n} حصة، وتُركت ${skip.size} دون تسجيل.`);

  // قفل الشهر اللي فات، والكشوف: نصهم اتبعت
  const st = await rpc('billing_status');
  const prev = await rpc('billing_month', { p_on: start });
  if (prev.period && prev.period.ends_on < st.today && prev.can_close) {
    const m = await rpc('billing_close_period', { p_period: prev.period.id });
    let sent = 0;
    for (const r of m.rows) if (R() < 0.5) { await rpc('billing_mark_sent', { p_period: prev.period.id, p_student: r.student_id }); sent++; }
    log(`أُقفل ${prev.period.label}: ${m.rows.length} كشفًا، أُرسل منها ${sent}.`);
    // الدفعات في الشهر المفتوح: ناس دفعت كل اللي عليها، وناس جزء، وناس لسه
    const methods = ['cash', 'transfer', 'fawran', 'fawran', 'cash'];
    let p = 0;
    for (const r of m.rows) {
      const x = R(), amt = x < 0.4 ? r.closing : x < 0.7 ? Math.round(r.closing / 2 / 50) * 50 : 0;
      if (amt > 0) {
        await rpc('billing_record_payment', { p_id: crypto.randomUUID(), p_student: r.student_id, p_amount: amt, p_method: methods[p % methods.length],
          p_paid_on: addDays(st.next_starts_on, Math.min(p * 2, Math.max(0, Math.round((Date.parse(today) - Date.parse(st.next_starts_on)) / 864e5)))), p_note: amt === r.closing ? null : 'دفعة جزئية' });
        p++;
      }
    }
    log(`${p} دفعة في الشهر المفتوح.`);
  }
  await rpc('billing_adjust', { p_id: crypto.randomUUID(), p_student: studs[6], p_amount: -100, p_note: 'خصم الأخوين', p_on: today });
  // محتوى تجريبي: مادتان بفصول ومواضيع (بدون ملفات)، ومجموعة مربوطة بمادة وتسجيل لها
  const COURSES = [
    { code: 'DEMO 2142', title: 'Basic Fluid Mechanics (demo)', group: 2, chapters: [
      ['Ch1 · Fluid Properties', ['Density and Specific Weight', 'Viscosity', 'Surface Tension']],
      ['Ch2 · Fluid Statics', ['Pressure at a Point', 'Manometers', 'Forces on Plane Surfaces', 'Buoyancy']],
      ['Ch3 · Bernoulli Equation', ['Streamlines', 'Bernoulli Applications']]] },
    { code: 'MECH 3310', title: 'Heat Transfer', group: 0, chapters: [
      ['Ch1 · Introduction', ['Modes of Heat Transfer', 'Energy Balance']],
      ['Ch2 · Conduction', ['Fourier Law', 'Plane Wall', 'Cylinders and Spheres']]] },
  ];
  let nt = 0;
  for (const C of COURSES) {
    const c = (await rpc('course_save', { p_code: C.code, p_title: C.title, p_instructor: 'م. أحمد عقل', p_published: true })).id;
    for (const [hi, [ht, topics]] of C.chapters.entries()) {
      const h = (await rpc('chapter_save', { p_course: c, p_title: ht })).id;
      for (const [ti, t] of topics.entries()) {
        await rpc('topic_save', { p_course: c, p_chapter: h, p_title: t, p_published: hi === 0 || ti < 2, p_duration_minutes: 10 + ((ti * 7 + hi * 5) % 25),
          p_video_provider: ti % 3 === 2 ? null : ti % 2 ? 'youtube' : 'vdocipher', p_video: ti % 3 === 2 ? '' : ti % 2 ? 'https://youtu.be/dQw4w9WgXcQ' : 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d' + hi });
        nt++;
      }
    }
    await rpc('group_set_course', { p_group: G[C.group].id, p_course: c });
    await rpc('topic_save', { p_course: c, p_group: G[C.group].id, p_title: 'Session recording · ' + today, p_video_provider: 'vdocipher', p_video: 'f0e1d2c3b4a5968778695a4b3c2d1e0f', p_published: true });
  }
  log(`المحتوى: مادتان و${nt} موضوعًا، وتسجيل لكل مجموعة مرتبطة.`);
  log('✅ بيانات التجربة جاهزة. افتح /billing.', 'ok');
}
