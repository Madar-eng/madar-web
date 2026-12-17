// الكويزات وبنك الأسئلة جوه صفحة المادة (قسم «المحتوى»)، ومربوطة بالمادة (src/quiz.ts):
// - «بنك الأسئلة»: استيراد الملف اللي بيطلّعه `qbank.py export` على الماك.
// - «كويز»: يختار الأسئلة من البنك بالفصول والعدد (ومن غير تكرار للمجموعة)، ويتعدّل قبل الحفظ، ويتطبع بمساحة حل منقطة.
// - «النتائج» للكويز الورقي: درجة كل سؤال لكل طالب، ومنها الأخطاء في صفحة الطالب متقسمة بالمادة.
// - «نسخ محتوى التطبيق الحالي»: ملف scripts/export-supabase-staging.mjs، والملفات بتتنسخ على R2 واحد واحد.
const QTYPE = { mcq: 'اختيار من متعدد', tf: 'صح وخطأ', numeric: 'مسألة', essay: 'مقالي' };
const QDIFF = { easy: 'سهل', medium: 'متوسط', hard: 'صعب' };
const DEPENDENT = /^\s*(for|using|in|with) the (same|previous|above)\b/i;
const qCount = n => arCount(n, 'سؤال', 'سؤالان', 'أسئلة', 'سؤالًا');
const deg = n => Number.isInteger(+n) ? arCount(+n, 'درجة', 'درجتان', 'درجات', 'درجة', true) : `${String(n).replace('.', '٫')} درجة`;
const pct = n => n == null ? '' : `${String(n).replace('.', '٫')}٪`;

const cLoadQ = cLoad;
cLoad = async function (id) {
  await cLoadQ(id);
  const [z, b] = await Promise.all([cRpc('quiz_list', { p_course: id }), cRpc('qbank_list', { p_course: id })]);
  S.ccur.quizzes = z; S.ccur.bank = b;
};

// ---------------------------------------------------------------- كارت الكويزات في صفحة المادة
const accCoursePageQ = accCoursePage;
accCoursePage = function () {
  const C = S.ccur, B = C.bank || { questions: [], used: {} }, Z = C.quizzes || [];
  const byType = {}, chs = new Set();
  for (const q of B.questions) { byType[q.type] = (byType[q.type] || 0) + 1; chs.add(q.chapter_no); }
  const bankLine = B.questions.length
    ? `${esc(qCount(B.questions.length))} في ${esc(arCount(chs.size, 'فصل', 'فصلين', 'فصول', 'فصلًا'))}: ${Object.entries(byType).map(([t, n]) => `${esc(QTYPE[t])} ${n}`).join('، ')}`
    : 'لا توجد أسئلة بعد. صدّر ملف البنك من الماك (<bdi dir="ltr">python3 -I qbank.py export ' + esc((C.course.code || '').replace(/\s/g, '')) + '</bdi>) ثم استورده هنا.';
  const row = z => `<div class="crow"><div style="flex:1;min-width:0"><b>${ltr(z.title)}</b>
     <div class="cbadges"><span class="pill">${z.kind === 'paper' ? '🖨 ورقي' : '📱 في التطبيق'}</span>${z.kind === 'app' ? (z.status === 'published' ? '<span class="pill approved">منشور</span>' : '<span class="pill pending">مسودة</span>') : ''}
      <span class="mut">${esc(qCount(z.questions))} · ${esc(deg(z.total_points))}</span>
      ${z.group_title ? `<span class="mut">· <bdi>${esc(z.group_title)}</bdi></span>` : ''}${z.chapter_title ? `<span class="mut">· ${ltr(z.chapter_title)}</span>` : ''}
      ${z.source === 'supabase' ? '<span class="pill">من التطبيق الحالي</span>' : ''}
      ${z.attempts ? `<span class="mut">· ${esc(arCount(z.attempts, 'نتيجة', 'نتيجتان', 'نتائج', 'نتيجة', true))} (المتوسط ${pct(z.avg_percent)})</span>` : ''}</div></div>
    <div class="acts" style="margin:0;flex:none"><button class="btn ghost sm" data-a="qzprint" data-v="${z.id}">طباعة</button><button class="btn ghost sm" data-a="qzprint" data-v="${z.id}|sol">الحلول</button>
     ${z.kind === 'paper' ? `<button class="btn ghost sm" data-a="qzres" data-v="${z.id}">النتائج</button>` : ''}<button class="btn ghost sm" data-a="qzedit" data-v="${z.id}">تعديل</button></div></div>`;
  return accCoursePageQ() + `<div class="card" id="qzcard"><div class="row" style="align-items:center"><b>الكويزات</b><button class="btn sm" data-a="cquiz">كويز جديد</button></div>
    ${Z.map(row).join('') || '<div class="mut">لا توجد كويزات بعد.</div>'}
    <div style="border-top:1px solid var(--line);margin-top:10px;padding-top:8px"><div class="row" style="align-items:center"><b>بنك الأسئلة</b>
     <label class="btn ghost sm" style="margin:0">استيراد ملف البنك<input type="file" id="qb_in" accept="application/json,.json" hidden></label></div><div class="mut">${bankLine}</div></div></div>`;
};

// ---------------------------------------------------------------- كويز جديد أو تعديل
function qzPool(f, keepIds = []) {
  const B = S.ccur.bank, chs = new Set(f.chs), types = f.kind === 'app' ? ['mcq', 'tf'] : f.mcq ? ['numeric', 'essay', 'mcq', 'tf'] : ['numeric', 'essay'];
  const used = new Set(f.group ? (B.used[f.group] || []).filter(id => !keepIds.includes(id)) : []);
  return B.questions.filter(q => chs.has(q.chapter_no) && types.includes(q.type) && !DEPENDENT.test(q.text) && !used.has(q.id));
}
function qzPick(f) {
  const pool = qzPool(f), by = {};
  for (const q of pool) (by[q.chapter_no] ||= []).push(q);
  for (const k in by) by[k].sort(() => Math.random() - .5);
  const out = [], keys = Object.keys(by).sort((a, b) => a - b);
  while (out.length < f.n && keys.some(k => by[k].length)) for (const k of keys) if (by[k].length && out.length < f.n) out.push(by[k].pop());
  const rank = { easy: 0, medium: 1, hard: 2 };
  return out.sort((a, b) => a.chapter_no - b.chapter_no || rank[a.difficulty] - rank[b.difficulty]);
}
const qzForm = () => { const f = $('#qzf'); return { kind: f.kind.value, group: f.group.value || null, chs: [...f.querySelectorAll('[data-qch]:checked')].map(x => +x.dataset.qch), n: +f.n.value || 0, mcq: f.mcq?.checked }; };
function qzListHtml() {
  const P = S.qzPick || [];
  const tot = P.reduce((s, q) => s + q.points, 0);
  return P.length ? `<div class="mut" style="margin:6px 0">${esc(qCount(P.length))} · ${esc(deg(tot))}</div>` + P.map((q, i) => `<div class="crow"><b style="flex:none">${i + 1}.</b>
      <div style="flex:1;min-width:0"><div dir="ltr" style="text-align:left">${esc(q.text.length > 180 ? q.text.slice(0, 180) + '…' : q.text)}</div>
       <div class="cbadges"><span class="mut">الفصل ${q.chapter_no ?? '-'} · ${esc(QTYPE[q.type])} · ${esc(QDIFF[q.difficulty] || '')} · ${esc(deg(q.points))}</span>${q.image ? '<span class="pill">صورة</span>' : ''}</div></div>
      <div class="acts" style="margin:0;flex:none">${S.qzLocked ? '' : `<button type="button" class="btn ghost sm" data-a="qzmv" data-v="${i}" ${i ? '' : 'disabled'} aria-label="أعلى">↑</button>
       <button type="button" class="btn ghost sm" data-a="qzswap" data-v="${i}" title="سؤال آخر من الفصل نفسه">↻</button><button type="button" class="btn ghost sm" data-a="qzrm" data-v="${i}">×</button>`}</div></div>`).join('')
    : '<div class="mut" style="margin:6px 0">اختر الفصول والعدد ثم «اختر الأسئلة».</div>';
}
async function quizModal(z) {
  const C = S.ccur, B = C.bank;
  let full = null;
  if (z) { full = await cRpc('quiz_get', { p_quiz: z.id }); S.qzPick = full.questions.map(q => ({ ...q, id: q.bank_id, _row: q.id })); S.qzLocked = z.attempts > 0 || z.source === 'supabase'; }
  else { S.qzPick = []; S.qzLocked = false; }
  const chs = {}; for (const q of B.questions) chs[q.chapter_no] = (chs[q.chapter_no] || 0) + 1;
  const groups = S.bGroups.filter(g => g.is_active || g.id === z?.group_id);
  const linked = groups.filter(g => g.course_id === C.course.id), other = groups.filter(g => g.course_id !== C.course.id);
  const kind = z ? z.kind : 'paper';
  openModal(`<h3 style="margin-top:0">${z ? 'تعديل الكويز' : 'كويز جديد'} <span class="mut" style="font-weight:400">· ${ltr(C.course.title)}</span></h3>
   <form id="qzf">
    ${z ? `<input type="hidden" name="kind" value="${kind}">` : `<div class="seg" style="margin-bottom:10px"><button type="button" class="on" data-a="qzkind" data-v="paper">🖨 ورقي</button><button type="button" data-a="qzkind" data-v="app">📱 في التطبيق</button></div>
     <input type="hidden" name="kind" value="paper">`}
    <label>العنوان (بالإنجليزية)</label><input name="title" dir="ltr" required value="${esc(z?.title || '')}" placeholder="Quiz 1 · Ch1–2">
    <label>المجموعة (لمنع تكرار الأسئلة ولتسجيل النتائج)</label><select name="group"><option value="">كل طلاب المادة</option>
     ${linked.map(g => `<option value="${g.id}" ${z?.group_id === g.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}
     ${other.length ? `<optgroup label="مجموعات أخرى">${other.map(g => `<option value="${g.id}" ${z?.group_id === g.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</optgroup>` : ''}</select>
    <label>يظهر تحت الفصل (اختياري)</label><select name="chapter"><option value="">بلا فصل</option>${C.chapters.map(h => `<option value="${h.id}" ${z?.chapter_id === h.id ? 'selected' : ''}>${esc(h.title)}</option>`).join('')}</select>
    <div id="qz_app" ${kind === 'app' ? '' : 'hidden'}><label>الوقت بالدقائق (اختياري)</label><div><input name="limit" type="number" min="1" max="240" value="${z?.time_limit_minutes ?? ''}" style="max-width:150px"></div>
     <label>نسبة النجاح</label><div><input name="pass" type="number" min="0" max="100" value="${z?.pass_percent ?? 50}" style="max-width:150px"></div></div>
    ${S.qzLocked ? `<div class="mut" style="margin-top:10px">${z.source === 'supabase' ? 'هذا الكويز منسوخ من التطبيق الحالي، وأسئلته كما هي.' : 'لا يمكن تغيير الأسئلة بعد تسجيل نتائج.'}</div>` : `
    <label>الفصول في بنك الأسئلة</label><div class="cbadges">${Object.keys(chs).sort((a, b) => a - b).map(k => `<label class="bchk" style="margin:0 0 0 10px;color:var(--ink)"><input type="checkbox" data-qch="${k}"> الفصل ${k} <span class="mut">(${chs[k]})</span></label>`).join('') || '<span class="mut">البنك فارغ. استورد ملف البنك أولًا.</span>'}</div>
    <div class="row" style="gap:8px;align-items:end;justify-content:flex-start"><div><label>العدد</label><input name="n" type="number" min="1" max="50" value="6" style="max-width:100px"></div>
     <label class="bchk" id="qz_mcq" style="margin:0 0 10px;color:var(--ink)" ${kind === 'app' ? 'hidden' : ''}><input type="checkbox" name="mcq"> مع الاختيار من متعدد</label>
     <button type="button" class="btn ghost sm" data-a="qzgo" style="margin-bottom:8px">اختر الأسئلة</button></div>`}
    <div id="qz_list">${qzListHtml()}</div>
    <div class="acts">${kind === 'app' ? `<button class="btn" name="pub" value="1">${z?.status === 'published' ? 'حفظ' : 'انشر'}</button><button class="btn ghost" name="pub" value="0">احفظ مسودة</button>` : '<button class="btn" name="pub" value="1">حفظ</button>'}
     ${z && !z.attempts ? `<button type="button" class="btn ghost" data-a="qzdel" data-v="${z.id}" style="color:var(--bad)">حذف</button>` : ''}<button type="button" class="btn ghost" data-a="close">إلغاء</button></div>
   </form>`);
  $('#qzf').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, k = f.kind.value;
    if (!S.qzPick.length) return toast('اختر الأسئلة أولًا.');
    try {
      const args = { p_id: z?.id, p_course: C.course.id, p_title: f.title.value, p_kind: k, p_group: f.group.value || null, p_chapter: f.chapter.value || null,
        p_published: e.submitter?.value === '1', p_time_limit_minutes: k === 'app' && f.limit.value ? +f.limit.value : null, p_pass_percent: k === 'app' ? +f.pass.value : 50 };
      if (!S.qzLocked) args.p_questions = S.qzPick.map(q => q.id);
      await cRpc('quiz_save', args);
      closeModal(); await cReload(); toast('حُفظ الكويز.');
    } catch (x) { toast(x.message); }
  };
}
const qzRedraw = () => { $('#qz_list').innerHTML = qzListHtml(); };

// ---------------------------------------------------------------- الطباعة: المسائل بمساحة حل منقطة، والحلول
const PRINT_CSS = `@page{size:A4;margin:10mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:"Helvetica Neue",Arial,sans-serif;font-size:11.5pt;color:#111;margin:0}
.page{height:276mm;display:flex;flex-direction:column;overflow:hidden;break-after:page}.page:last-child{break-after:auto}
.head{display:flex;justify-content:space-between;align-items:baseline;border-bottom:1.5px solid #222;padding-bottom:2mm;margin-bottom:3mm}.head h1{font-size:15pt;margin:0}.head .meta{font-size:9.5pt;color:#444}
.name{display:flex;gap:8mm;font-size:10pt;margin-bottom:3mm}.name span{flex:1;border-bottom:1px dotted #888;padding-bottom:1mm}
.item{flex:1;display:flex;flex-direction:column;min-height:0;margin-bottom:4px}.q{line-height:1.45}.q b{margin-right:2mm}.pts{color:#555;font-size:9.5pt}
img{display:block;max-width:60%;max-height:60mm;object-fit:contain;margin:2mm 0}.opts{margin:1mm 0 0 6mm}.opts div{margin:.6mm 0}
.space{flex:1;border:1px solid #c8c8c8;border-radius:3px;margin-top:4px;padding:2mm 3mm 0 3mm;background-image:radial-gradient(circle,#8a8a8a .65px,transparent .8px);background-size:4px 8mm;background-position:2px 4mm;background-origin:content-box}
.sol{border-top:1px solid #ddd;padding:3mm 0;break-inside:avoid}.sol .ans{font-weight:700;margin-top:1mm}.src{color:#666;font-size:9pt}`;
const ansStr = q => q.type === 'mcq' && Array.isArray(q.options) ? `(${String.fromCharCode(65 + q.answer)}) ${q.options[q.answer] ?? ''}` : q.type === 'tf' ? (q.answer ? 'True' : 'False') : `${q.answer ?? ''} ${q.unit || ''}`.trim();
function qzPrintHtml(Q, sol) {
  const z = Q.quiz, qs = Q.questions, o = location.origin;
  const title = `${esc(z.title)} · ${esc(z.course_code || z.course_title)}`, tot = qs.reduce((s, q) => s + q.points, 0);
  const meta = `${qs.length} problems · ${tot} pts${z.group_title ? ' · ' + esc(z.group_title) : ''}`;
  const img = q => q.image ? `<img src="${o}${esc(q.image)}">` : '';
  const opts = q => q.type === 'mcq' && Array.isArray(q.options) ? `<div class="opts">${q.options.map((x, i) => `<div>(${String.fromCharCode(65 + i)}) ${esc(x)}</div>`).join('')}</div>` : q.type === 'tf' ? '<div class="opts"><div>True &nbsp;/&nbsp; False</div></div>' : '';
  let body;
  if (sol) body = `<div class="head"><h1>${title} · Solutions</h1><div class="meta">${meta}</div></div>` + qs.map((q, i) => `<div class="sol"><div class="q"><b>${i + 1}.</b>${esc(q.text)}</div>${img(q)}${opts(q)}
      <div>${esc(q.explain || '')}</div><div class="ans">Answer: ${esc(ansStr(q))}</div><div class="src">${esc(q.bank_id || q.ext_id || '')} · Ch ${q.chapter_no ?? '-'} · ${esc(q.difficulty || '')}</div></div>`).join('');
  else {
    // المسائل: كل مسألة في صفحة بمساحة حل؛ الاختيار والصح والخطأ 3 في الصفحة
    const pages = []; let i = 0;
    while (i < qs.length) {
      const short = q => q.type === 'mcq' || q.type === 'tf';
      let n = 1; if (short(qs[i])) while (n < 3 && i + n < qs.length && short(qs[i + n])) n++;
      const items = qs.slice(i, i + n).map((q, k) => `<div class="item"><div class="q"><b>${i + k + 1}.</b>${esc(q.text)} <span class="pts">(${q.points} pts)</span>${img(q)}${opts(q)}</div><div class="space"></div></div>`).join('');
      pages.push(`<div class="page">${i ? '' : `<div class="head"><h1>${title}</h1><div class="meta">${meta}</div></div><div class="name"><span>Name:</span><span>Date:</span></div>`}${items}</div>`);
      i += n;
    }
    body = pages.join('');
  }
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${PRINT_CSS}</style></head><body>${body}</body></html>`;
}

// ---------------------------------------------------------------- النتائج (الورقي): درجة كل سؤال لكل طالب
function qzResHtml(R) {
  const qs = R.questions, att = Object.fromEntries(R.attempts.map(t => [t.student_id, t]));
  const cell = (s, q, i) => { const a = att[s.id]?.answers.find(x => x.question_id === q.id);
    return `<td><input type="number" min="0" max="${q.points}" step="0.25" data-r="${s.id}" data-i="${i}" value="${a ? a.points_awarded : ''}" style="width:58px;margin:0;padding:4px"></td>`; };
  return `<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>الطالب</th>${qs.map((q, i) => `<th title="${esc(q.text.slice(0, 120))}">س${i + 1}<div class="mut" style="font-weight:400">${q.points}</div></th>`).join('')}<th>المجموع</th></tr></thead>
   <tbody>${R.students.map(s => `<tr><td style="white-space:nowrap">${esc(s.full_name)}</td>${qs.map((q, i) => cell(s, q, i)).join('')}<td><b data-tot="${s.id}"></b></td></tr>`).join('')}</tbody></table></div>`;
}
function qzTotals() {
  const R = S.qzRes, tot = R.questions.reduce((s, q) => s + q.points, 0);
  for (const s of R.students) {
    const v = [...document.querySelectorAll(`[data-r="${s.id}"]`)].map(x => x.value);
    const el = document.querySelector(`[data-tot="${s.id}"]`);
    if (el) el.textContent = v.every(x => x === '') ? '' : `${v.reduce((a, x) => a + (+x || 0), 0)} / ${tot}`;
  }
}
document.addEventListener('input', e => { if (e.target.dataset?.r && S.qzRes) qzTotals(); });

// ---------------------------------------------------------------- استيراد البنك ونسخ محتوى التطبيق
document.addEventListener('change', async e => {
  if (e.target.id !== 'qb_in') return;
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const doc = JSON.parse(await file.text());
    if (doc.format !== 'madar-qbank') throw new Error('هذا ليس ملف بنك أسئلة من qbank.py.');
    const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (norm(doc.course) !== norm(S.ccur.course.code)) throw new Error(`الملف لمادة ${doc.course}، وهذه المادة رمزها ${S.ccur.course.code || 'فارغ'}.`);
    toast('جارٍ الاستيراد…');
    const r = await fetch('/api/qbank-import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(doc) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(lerr(j.error || 'internal'));
    await cReload();
    toast(`أُضيف ${j.data.added} وحُدّث ${j.data.updated}. في البنك الآن ${qCount(j.data.total)}.`);
  } catch (x) { toast(x.message); }
});
function appImportModal() {
  openModal(`<h3 style="margin-top:0">نسخ محتوى التطبيق الحالي</h3>
   <div class="mut">يُنسخ من نسخة التجربة في Supabase: المواد والفصول والمواضيع وملفات PDF والكويزات، وإعدادات الدفع والعلامة المائية، وتذاكر الدعم.
    الملف يُصدَّر من الماك بالأمر <bdi dir="ltr">node scripts/export-supabase-staging.mjs</bdi>. إعادة النسخ لا تكرر شيئًا، والمادة التي لها الرمز نفسه هنا تُكمَّل ولا تُستبدل.</div>
   <label class="cpick"><input type="file" id="ai_in" accept="application/json,.json" hidden>اختر الملف <bdi dir="ltr">app-content-staging.json</bdi></label>
   <div id="ai_out" class="mut"></div><div class="acts"><button class="btn ghost" data-a="close">إغلاق</button></div>`);
}
document.addEventListener('change', async e => {
  if (e.target.id !== 'ai_in') return;
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const out = $('#ai_out'), say = h => { out.innerHTML = h; };
  try {
    const doc = JSON.parse(await file.text());
    if (doc.format !== 'madar-app-content') throw new Error('هذا ليس ملف محتوى التطبيق.');
    say('جارٍ النسخ…');
    const r = await cRpc('app_import', { p_doc: doc });
    let ok = 0, bad = 0;
    for (const [i, j] of r.jobs.entries()) {
      say(`جارٍ نسخ الملفات: ${i + 1} من ${r.jobs.length}`);
      const x = await fetch('/api/app-import-file', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ job: j }) });
      const y = await x.json().catch(() => ({}));
      x.ok && !y.error ? ok++ : bad++;
    }
    const line = (n, a) => n ? `<div>${esc(a)}</div>` : '';
    say(`<b style="color:var(--ink)">تم النسخ.</b>${line(r.courses, arCount(r.courses, 'مادة جديدة', 'مادتان جديدتان', 'مواد جديدة', 'مادة جديدة', true))}${line(r.chapters, arCount(r.chapters, 'فصل', 'فصلان', 'فصول', 'فصلًا'))}
      ${line(r.topics, arCount(r.topics, 'موضوع', 'موضوعان', 'مواضيع', 'موضوعًا'))}${line(r.quizzes, `${arCount(r.quizzes, 'كويز', 'كويزان', 'كويزات', 'كويزًا')} (${qCount(r.questions)})`)}
      ${line(r.jobs.length, `ملفات وصور: نُسخ ${ok}${bad ? `، وتعذّر ${bad}` : ''}`)}${line(r.settings, arCount(r.settings, 'إعداد', 'إعدادان', 'إعدادات', 'إعدادًا'))}
      ${line(r.tickets + r.messages, `الدعم: ${arCount(r.tickets, 'تذكرة', 'تذكرتان', 'تذاكر', 'تذكرة', true)} و${arCount(r.messages, 'رسالة', 'رسالتان', 'رسائل', 'رسالة', true)}`)}
      ${line(r.students_created + r.students_matched, `الطلاب: ${arCount(r.students_matched || 0, 'طالب موجود', 'طالبان موجودان', 'طلاب موجودين', 'طالبًا موجودًا')} و${arCount(r.students_created || 0, 'طالب جديد', 'طالبان جديدان', 'طلاب جدد', 'طالبًا جديدًا')}`)}
      ${line(r.attempts + r.progress + r.notes + r.review, `نشاطهم: ${arCount(r.attempts || 0, 'محاولة', 'محاولتان', 'محاولات', 'محاولة', true)}، و${arCount(r.progress || 0, 'تقدّم في موضوع', 'تقدّم في موضوعين', 'تقدّم في مواضيع', 'تقدّم في موضوع')}، و${arCount(r.notes || 0, 'ملاحظة', 'ملاحظتان', 'ملاحظات', 'ملاحظة', true)}، و${arCount(r.review || 0, 'سؤال للمراجعة', 'سؤالان للمراجعة', 'أسئلة للمراجعة', 'سؤالًا للمراجعة')}`)}
      ${line(r.skipped_group_topics, `لم تُنسخ ${arCount(r.skipped_group_topics, 'تسجيل لمجموعة', 'تسجيلان لمجموعات', 'تسجيلات لمجموعات', 'تسجيلًا لمجموعات')} (المجموعات هنا مختلفة).`)}
      ${r.courses + r.chapters + r.topics + r.quizzes + r.jobs.length + r.tickets + r.messages + r.settings + (r.students_created || 0) + (r.attempts || 0) ? '' : '<div>لا جديد: كل شيء منسوخ من قبل.</div>'}`);
    S.cList = null; S.supD = null; S.setD = null;
    if (!S.ccur) cListLoad();
  } catch (x) { say(`<span style="color:var(--bad)">${esc(x.message)}</span>`); }
});
// ملف المحتوى بمعرّفات ثابتة (madar-content): الملف وملفات PDF مع بعض. اسم الـ PDF = معرّفه في الملف (ch01-t01-notes.pdf)
function contentSyncModal() {
  openModal(`<h3 style="margin-top:0">رفع المحتوى بمعرّفات ثابتة</h3>
   <div class="mut">اختر ملف المحتوى <bdi dir="ltr">content.json</bdi> ومعه ملفات PDF في المرة نفسها. اسم كل ملف PDF هو معرّفه في ملف المحتوى.
    إعادة الرفع تحدّث الفصول والمواضيع ولا تكررها، وملف PDF الذي له المعرّف نفسه يحل محل القديم في مكانه، فيبقى تقدّم الطلاب وملاحظاتهم.</div>
   <label class="cpick"><input type="file" id="cs_in" accept="application/json,.json,application/pdf,.pdf" multiple hidden>اختر الملفات</label>
   <div id="cs_out" class="mut"></div><div class="acts"><button class="btn ghost" data-a="close">إغلاق</button></div>`);
}
document.addEventListener('change', async e => {
  if (e.target.id !== 'cs_in') return;
  const files = [...e.target.files]; e.target.value = '';
  const out = $('#cs_out'), say = h => { out.innerHTML = h; };
  try {
    const jsons = files.filter(f => /\.json$/i.test(f.name));
    if (jsons.length !== 1) throw new Error('اختر ملف محتوى واحدًا بصيغة JSON مع ملفات PDF.');
    const doc = JSON.parse(await jsons[0].text());
    if (doc.format !== 'madar-content') throw new Error('هذا ليس ملف محتوى بمعرّفات ثابتة.');
    say('جارٍ تحديث الفصول والمواضيع…');
    const r = await cRpc('content_sync', { p_doc: doc });
    const pdfs = files.filter(f => /\.pdf$/i.test(f.name));
    const declared = new Set(doc.chapters.flatMap(h => [...(h.files || []), ...(h.topics || []).flatMap(t => t.files || [])]).map(f => f.id));
    const unknown = pdfs.filter(f => !declared.has(f.name.replace(/\.pdf$/i, '')));
    let added = 0, replaced = 0, bad = [];
    const todo = pdfs.filter(f => declared.has(f.name.replace(/\.pdf$/i, '')));
    for (const [i, f] of todo.entries()) {
      say(`جارٍ رفع ملفات PDF: ${i + 1} من ${todo.length}`);
      if (f.size > 95 * 1024 * 1024) { bad.push(f.name); continue; }
      const q = new URLSearchParams({ course: r.course_id, file: f.name.replace(/\.pdf$/i, '') });
      const x = await fetch('/api/content-files?' + q, { method: 'POST', headers: { 'content-type': 'application/pdf' }, body: f }).catch(() => null);
      const y = x ? await x.json().catch(() => ({})) : {};
      if (!x?.ok || y.error) bad.push(f.name); else y.data.replaced ? replaced++ : added++;
    }
    const uploaded = new Set(todo.map(f => f.name.replace(/\.pdf$/i, '')));
    const still = r.files_missing.filter(id => !uploaded.has(id));
    const line = (n, a) => n ? `<div>${a}</div>` : '';
    say(`<b style="color:var(--ink)">تم التحديث: <bdi dir="ltr">${esc(r.course_code)}</bdi></b>
      ${line(r.chapters_added + r.chapters_updated, `الفصول: ${[r.chapters_added && arCount(r.chapters_added, 'فصل جديد', 'فصلان جديدان', 'فصول جديدة', 'فصلًا جديدًا'), r.chapters_updated && 'حُدّث ' + arCount(r.chapters_updated, 'فصل', 'فصلان', 'فصول', 'فصلًا')].filter(Boolean).join('، و')}`)}
      ${line(r.topics_added + r.topics_updated, `المواضيع: ${[r.topics_added && arCount(r.topics_added, 'موضوع جديد', 'موضوعان جديدان', 'مواضيع جديدة', 'موضوعًا جديدًا'), r.topics_updated && 'حُدّث ' + arCount(r.topics_updated, 'موضوع', 'موضوعان', 'مواضيع', 'موضوعًا')].filter(Boolean).join('، و')}`)}
      ${line(added + replaced, `ملفات PDF: ${[added && 'أُضيف ' + added, replaced && 'استُبدل ' + replaced].filter(Boolean).join('، و')}`)}
      ${line(bad.length, `<span style="color:var(--bad)">تعذّر رفع: <bdi dir="ltr">${esc(bad.join('، '))}</bdi></span>`)}
      ${line(unknown.length, `ملفات غير مذكورة في ملف المحتوى ولم تُرفع: <bdi dir="ltr">${esc(unknown.map(f => f.name).join('، '))}</bdi>`)}
      ${line(still.length, `ملفات مذكورة ولم تُرفع بعد: <bdi dir="ltr">${esc(still.join('، '))}</bdi>`)}
      ${line(r.not_in_file, `${arCount(r.not_in_file, 'موضوع', 'موضوعان', 'مواضيع', 'موضوعًا')} في المادة غير مذكورة في الملف، وبقيت كما هي.`)}`);
    S.cList = null; S.ccur = null; cListLoad();
  } catch (x) { say(`<span style="color:var(--bad)">${esc(x.message)}</span>`); }
});
const accContentQ = accContent;
accContent = function () {
  return accContentQ() + (S.ccur ? '' : `<div class="acts" style="margin:4px 2px"><button class="btn ghost sm" data-a="appimport">نسخ محتوى التطبيق الحالي</button> <button class="btn ghost sm" data-a="contentsync">رفع المحتوى بمعرّفات ثابتة</button></div>`);
};

// ---------------------------------------------------------------- صفحة الطالب: الكويزات متقسمة بالمادة
const accStudentPageQ = accStudentPage;
accStudentPage = function () {
  const s = S.bstu, h = accStudentPageQ();
  if (S.sqFor !== s.id) { S.sqFor = s.id; S.sq = null; cRpc('student_quizzes', { p_student: s.id }).then(d => { if (S.sqFor === s.id) { S.sq = d; render(); } }).catch(() => {}); }
  const Q = S.sq;
  return h + `<div class="card"><b>الكويزات</b><div class="mut">كل مادة وحدها: النتائج والأخطاء حسب الفصل.</div>
   ${!Q ? '<div class="mut">جارٍ التحميل…</div>' : Q.map(c => `<div style="border-top:1px solid var(--line);padding:8px 0"><div class="row"><b>${c.code ? ltr(c.code) + ' · ' : ''}${ltr(c.title)}</b>
      <span class="mut" style="flex:none">${esc(arCount(c.attempts, 'كويز', 'كويزان', 'كويزات', 'كويزًا'))} · المتوسط ${pct(c.avg_percent)}</span></div>
     ${c.quizzes.map(z => `<div class="row mut" style="padding:2px 0"><span>${ltr(z.title)} ${z.kind === 'paper' ? '🖨' : '📱'}</span><span style="flex:none">${String(z.score).replace('.', '٫')} / ${String(z.total_points).replace('.', '٫')} (${pct(z.percent)})</span></div>`).join('')}
     ${c.mistakes.length ? `<div class="cbadges">${c.mistakes.map(m => `<span class="pill rejected">الفصل ${m.chapter_no ?? '-'}: ${esc(arCount(m.n, 'خطأ', 'خطآن', 'أخطاء', 'خطأً'))}</span>`).join('')}</div>` : ''}</div>`).join('') || '<div class="mut" style="margin-top:6px">لا توجد نتائج بعد.</div>'}</div>`;
};

Object.assign(A, {
  cquiz() { S.cMenu = false; render(); if (!S.ccur.bank?.questions.length && !confirm('بنك الأسئلة لهذه المادة فارغ. هل تريد المتابعة؟')) return; quizModal(null).catch(e => toast(e.message)); },
  qzedit(id) { quizModal(S.ccur.quizzes.find(z => z.id === id)).catch(e => toast(e.message)); },
  qzkind(v) { const f = $('#qzf'); f.kind.value = v; $('#qz_app').hidden = v !== 'app'; $('#qz_mcq').hidden = v === 'app';
    f.querySelectorAll('[data-a="qzkind"]').forEach(b => b.classList.toggle('on', b.dataset.v === v)); S.qzPick = []; qzRedraw(); },
  qzgo() { const f = qzForm(); if (!f.chs.length) return toast('اختر فصلًا واحدًا على الأقل.');
    S.qzPick = qzPick(f); qzRedraw();
    if (S.qzPick.length < f.n) toast(`المتاح ${qCount(S.qzPick.length)} فقط${f.group ? ' لم تُستخدم مع هذه المجموعة' : ''}.`); },
  qzmv(i) { i = +i; [S.qzPick[i - 1], S.qzPick[i]] = [S.qzPick[i], S.qzPick[i - 1]]; qzRedraw(); },
  qzrm(i) { S.qzPick.splice(+i, 1); qzRedraw(); },
  qzswap(i) { i = +i; const f = qzForm(), cur = S.qzPick[i], taken = new Set(S.qzPick.map(q => q.id));
    const alt = qzPool({ ...f, chs: [cur.chapter_no] }, S.qzPick.map(q => q.id)).filter(q => !taken.has(q.id));
    if (!alt.length) return toast('لا يوجد سؤال آخر متاح من هذا الفصل.');
    S.qzPick[i] = alt[Math.floor(Math.random() * alt.length)]; qzRedraw(); },
  async qzdel(id) { if (!confirm('حذف الكويز؟')) return; try { await cRpc('quiz_delete', { p_id: id }); closeModal(); await cReload(); toast('حُذف الكويز'); } catch (e) { toast(e.message); } },
  async qzprint(v) {
    const [id, sol] = v.split('|'), w = window.open('', '_blank');
    if (!w) return toast('اسمح بفتح النوافذ لهذه الصفحة للطباعة.');
    try {
      const Q = await cRpc('quiz_get', { p_quiz: id });
      Q.quiz.group_title = S.ccur.quizzes.find(z => z.id === id)?.group_title;
      w.document.write(qzPrintHtml(Q, !!sol)); w.document.close();
      const imgs = [...w.document.images];
      await Promise.all(imgs.map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
      w.focus(); w.print();
    } catch (e) { w.close(); toast(e.message); }
  },
  async qzres(id) {
    try {
      const R = S.qzRes = await cRpc('quiz_results', { p_quiz: id });
      openModal(`<h3 style="margin-top:0">النتائج · ${ltr(R.quiz.title)}</h3><div class="mut">اكتب درجة كل سؤال. السطر الفارغ لا يُحفظ، ومسح كل درجات الطالب يحذف نتيجته.</div>
        ${R.students.length ? qzResHtml(R) : '<div class="card mut">لا يوجد طلاب. اختر مجموعة للكويز أو اربط مجموعات بالمادة.</div>'}
        <div class="acts"><button class="btn" data-a="qzressave">حفظ النتائج</button><button class="btn ghost" data-a="close">إلغاء</button></div>`);
      qzTotals();
    } catch (e) { toast(e.message); }
  },
  async qzressave() {
    const R = S.qzRes, had = new Set(R.attempts.map(t => t.student_id));
    const rows = R.students.map(s => ({ student: s.id, points: R.questions.map((q, i) => { const v = document.querySelector(`[data-r="${s.id}"][data-i="${i}"]`).value; return v === '' ? null : +v; }) }))
      .filter(r => had.has(r.student) || r.points.some(p => p !== null));
    try { const r = await cRpc('quiz_results_save', { p_quiz: R.quiz.id, p_rows: rows }); closeModal(); S.qzRes = null; S.sqFor = null; await cReload();
      toast(`حُفظت ${arCount(r.saved, 'نتيجة', 'نتيجتان', 'نتائج', 'نتيجة', true)}${r.cleared ? ` وحُذفت ${r.cleared}` : ''}.`); } catch (e) { toast(e.message); }
  },
  appimport: appImportModal,
  contentsync: contentSyncModal,
});
Object.assign(LEDGER_ERR, { bad_question_type: 'كويز التطبيق للاختيار من متعدد والصح والخطأ فقط.', question_used: 'بعض الأسئلة استُخدمت مع هذه المجموعة في كويز آخر.',
  has_attempts: 'للكويز نتائج مسجلة.', bad_questions: 'اختر الأسئلة أولًا.', bad_points: 'الدرجة أكبر من درجة السؤال أو غير صحيحة.', not_paper: 'النتائج تُسجَّل هنا للكويز الورقي فقط.',
  course_not_found: 'لا توجد مادة بهذا الرمز.', question_other_course: 'سؤال في الملف موجود في مادة أخرى.', bad_question: 'سؤال غير صالح في الملف.', bad_import: 'الملف غير صالح.',
  bad_image: 'صورة غير صالحة في الملف.', missing_file: 'الملف غير موجود في تخزين التطبيق.', bad_kind: 'نوع الكويز غير صحيح.', bad_percent: 'النسبة بين 0 و100.' });
