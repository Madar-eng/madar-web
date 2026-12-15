// صفحة staging بس: بتمسح الحسابات وتعيد تجربة ديسمبر من ملف النداءات (scripts/trial-json.ts) وتفحص شرط 29 ديسمبر.
const $ = s => document.querySelector(s);
const log = (t, c) => { const d = document.createElement('div'); d.textContent = t; if (c) d.className = c; $('#log').append(d); return d; };
let data = null, want = null;
async function rpc(name, args) {
  const t0 = performance.now();
  const r = await fetch('/api/rpc/' + name, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args || {}) });
  const ms = Math.round(performance.now() - t0);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error(`${name}: ${j && j.error ? j.error : 'HTTP ' + r.status} (${ms} ms)`);
  return { data: j.data, ms };
}
async function wipe() {
  const r = await fetch('/api/staging/wipe', { method: 'POST' });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error('المسح: ' + (j && j.error || 'HTTP ' + r.status));
}
async function check() {
  if (!want) throw new Error('اختر ملف النداءات أولًا.');
  const times = [];
  let m;
  for (let i = 0; i < 3; i++) { const x = await rpc('billing_month', { p_on: '2026-12-12' }); m = x.data; times.push(x.ms); }
  const w = new Map(want);
  let bad = 0;
  for (const [id, amt] of w) if ((m.rows.find(r => r.student_id === id)?.closing ?? 0) !== amt) bad++;
  bad += m.rows.filter(r => !w.has(r.student_id) && r.closing !== 0).length;
  log(`شاشة الشهر: ${times.join(' / ')} ms (من المتصفح، شاملة الشبكة)`);
  if (!bad && m.totals.closing === 36000 && w.size === 62) log(`✅ ديسمبر على Cloudflare = ${m.totals.closing} (حصص ${m.totals.charges} + تسويات ${m.totals.adjustments})، والـ ${w.size} طالب مطابقين`, 'ok');
  else log(`❌ ديسمبر = ${m.totals.closing}، ومش مطابقين ${bad} من ${w.size}`, 'bad');
}
const busy = async fn => {
  for (const b of document.querySelectorAll('button')) b.disabled = true;
  try { await fn(); } catch (e) { log('ERROR: ' + e.message, 'bad'); }
  for (const b of document.querySelectorAll('button')) b.disabled = false;
  $('#run').disabled = !data;
};
$('#f').onchange = async e => {
  $('#log').textContent = '';
  try {
    const j = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(j.calls) || !Array.isArray(j.want)) throw new Error();
    data = j.calls; want = j.want;
    log(`الملف: ${data.length} نداء، و${want.length} طالب متوقَّع.`);
  } catch { data = want = null; log('ERROR: الملف ليس ملف نداءات صحيحًا.', 'bad'); }
  $('#run').disabled = !data;
};
$('#run').onclick = () => busy(async () => {
  if (!confirm('سيُمسح كل ما في الحسابات على نسخة التجربة ثم تُدخَل بيانات ديسمبر. متابعة؟')) return;
  await wipe(); log('اتمسحت البيانات.');
  const p = log(''); let max = 0;
  for (let i = 0; i < data.length; i++) {
    const [name, args] = data[i];
    const x = await rpc(name, args); max = Math.max(max, x.ms);
    if (i % 10 === 0 || i === data.length - 1) p.textContent = `إدخال: ${i + 1} من ${data.length} (أبطأ نداء ${max} ms)`;
  }
  await check();
});
$('#check').onclick = () => busy(check);
$('#wipe').onclick = () => busy(async () => {
  if (!confirm('سيُمسح كل ما في الحسابات على نسخة التجربة. متابعة؟')) return;
  await wipe(); log('اتمسحت البيانات، والحسابات رجعت فاضية.', 'ok');
});
