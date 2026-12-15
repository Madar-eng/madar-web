// قسم «المحتوى» على Cloudflare: المواد ككروت، وصفحة المادة بفصول تتفتح وتتقفل، والموضوع سطر واحد بعلاماته،
// وزرار «إضافة» بقايمة، وإضافة موضوع (العنوان والفيديو والـ PDF والنشر) في شاشة واحدة، والترتيب بالسحب.
// المحتوى إنجليزي، والواجهة عربي فصحى.
const ltr = s => `<bdi dir="ltr">${esc(s)}</bdi>`;
const fSize = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' كيلوبايت' : (n / 1048576).toFixed(1) + ' ميجابايت';
const cRpc = async (n, a) => { const r = await sb.rpc(n, a); if (r.error) throw new Error(lerr(r.error.message)); return r.data; };
async function cListLoad() { try { S.cList = await cRpc('content_courses'); S.cErr = null; } catch (e) { S.cErr = e.message; } if (S.accTab === 'content') render(); }
async function cLoad(id) { S.ccur = await cRpc('content_course', { p_course: id }); }
const cReload = async () => { if (S.ccur) await cLoad(S.ccur.course.id); S.cList = null; render(); };

function accContent() {
  if (S.ccur) return accCoursePage();
  if (!S.cList) { if (!S.cErr) cListLoad(); return `<div class="card mut">${S.cErr ? esc(S.cErr) : 'جارٍ التحميل…'}</div>`; }
  const cnt = c => [arCount(c.chapters, 'فصل', 'فصلان', 'فصول', 'فصلًا'), `${arCount(c.topics, 'موضوع', 'موضوعان', 'مواضيع', 'موضوعًا')}${c.topics ? ` (${c.published_topics} منشور)` : ''}`,
    c.videos ? arCount(c.videos, 'فيديو', 'فيديوهان', 'فيديوهات', 'فيديو') : '', c.files ? `${c.files} PDF` : ''].filter(Boolean).join(' · ');
  return `<div class="acts" style="margin:0 0 12px"><button class="btn sm" data-a="cnew">مادة جديدة</button></div>
  ${S.cList.length ? `<div class="bgrid">${S.cList.map(c => `<button class="btn bgrp" data-a="copen" data-v="${c.id}">
     <span class="mut">${c.code ? ltr(c.code) : 'بلا رمز'} ${c.published ? '' : ' · <span class="pending">مخفية</span>'}</span>
     <b style="margin:2px 0 4px">${ltr(c.title)}</b><span class="mut">${esc(cnt(c))}</span>
     ${c.recordings || c.groups ? `<span class="mut">${c.groups ? esc(arCount(c.groups, 'مجموعة', 'مجموعتان', 'مجموعات', 'مجموعة', true)) : ''}${c.recordings ? ` · ${esc(arCount(c.recordings, 'تسجيل', 'تسجيلان', 'تسجيلات', 'تسجيلًا'))}` : ''}</span>` : ''}</button>`).join('')}</div>`
    : '<div class="card mut">لا توجد مواد بعد. ابدأ بـ«مادة جديدة».</div>'}
  <div class="mut" style="margin:10px 2px">المحتوى هنا على نسخة Cloudflare الجديدة، ولا يظهر للطلاب بعد. محتوى التطبيق الحالي ما زال في لوحة madareng.net.</div>`;
}

// ---------------------------------------------------------------- صفحة المادة
const vidBadge = t => t.video_provider === 'vdocipher' ? '<span class="pill" title="VdoCipher">🎥 فيديو</span>' : t.video_provider === 'youtube' ? '<span class="pill" title="YouTube">▶ يوتيوب</span>' : '';
function topicRow(t) {
  return `<div class="crow" draggable="true" data-drag="topic" data-id="${t.id}">
    <span class="grip" aria-hidden="true">⋮⋮</span>
    <div style="flex:1;min-width:0"><b>${ltr(t.title)}</b>${t.title_ar ? ` <span class="mut">${esc(t.title_ar)}</span>` : ''}
     <div class="cbadges">${vidBadge(t)}${t.files.length ? `<span class="pill">PDF ${t.files.length}</span>` : ''}${t.duration_seconds ? `<span class="mut">${Math.round(t.duration_seconds / 60)} د</span>` : ''}
      ${t.published ? '<span class="pill approved">منشور</span>' : '<span class="pill pending">مخفي</span>'}</div></div>
    <div class="acts" style="margin:0;flex:none"><button class="btn ghost sm mvb" data-a="cmove" data-v="${t.id}|-1" aria-label="أعلى">↑</button><button class="btn ghost sm mvb" data-a="cmove" data-v="${t.id}|1" aria-label="أسفل">↓</button>
     <button class="btn ghost sm" data-a="ctedit" data-v="${t.id}">تعديل</button><button class="btn ghost sm" data-a="ctpub" data-v="${t.id}">${t.published ? 'إخفاء' : 'نشر'}</button></div></div>`;
}
const fileRow = (f, kind) => `<div class="crow" ${kind ? `draggable="true" data-drag="file" data-id="${f.id}"` : ''}>${kind ? '<span class="grip" aria-hidden="true">⋮⋮</span>' : ''}
   <div style="flex:1;min-width:0">📄 <a href="${esc(f.url)}" target="_blank" rel="noopener">${ltr(f.title)}</a> <span class="mut">${fSize(f.size)}</span></div>
   <div class="acts" style="margin:0;flex:none"><button class="btn ghost sm" data-a="cfren" data-v="${f.id}">تغيير الاسم</button><button class="btn ghost sm" data-a="cfdel" data-v="${f.id}">حذف</button></div></div>`;
function accCoursePage() {
  const C = S.ccur, c = C.course, open = S.cOpen || (S.cOpen = {});
  const addMenu = S.cMenu ? `<div class="card cmenu">
     <button class="btn ghost" data-a="ctnew">موضوع<span class="mut">عنوان وفيديو وملفات PDF في شاشة واحدة</span></button>
     <button class="btn ghost" data-a="ctnew" data-v="video">فيديو<span class="mut">موضوع جديد بفيديو</span></button>
     <button class="btn ghost" data-a="cpdf">PDF<span class="mut">للمادة كلها أو لفصل أو لموضوع</span></button>
     <button class="btn ghost" data-a="ctnew" data-v="group">تسجيل مجموعة<span class="mut">يظهر لأعضاء المجموعة فقط</span></button>
     <button class="btn ghost" data-a="chnew">فصل<span class="mut">فصل جديد في آخر المادة</span></button>
     <button class="btn ghost" data-a="cquiz">كويز<span class="mut">من بنك الأسئلة</span></button></div>` : '';
  const ch = h => `<details class="card cch" ${open[h.id] !== false ? 'open' : ''} data-ch="${h.id}">
     <summary class="crow" draggable="true" data-drag="chapter" data-id="${h.id}"><span class="grip" aria-hidden="true">⋮⋮</span>
      <div style="flex:1;min-width:0"><b>${ltr(h.title)}</b>${h.title_ar ? ` <span class="mut">${esc(h.title_ar)}</span>` : ''}
       <div class="mut">${esc(arCount(h.topics.length, 'موضوع', 'موضوعان', 'مواضيع', 'موضوعًا'))}${h.files.length ? ` · ${h.files.length} PDF للفصل` : ''}</div></div>
      <div class="acts" style="margin:0;flex:none"><button class="btn ghost sm" data-a="ctnew" data-v="ch:${h.id}">+ موضوع</button><button class="btn ghost sm" data-a="chedit" data-v="${h.id}">تعديل</button></div></summary>
     <div class="cdrop" data-drop="${h.id}">${h.files.map(f => fileRow(f, true)).join('')}${h.topics.map(topicRow).join('') || '<div class="mut cempty">لا توجد مواضيع. اسحب موضوعًا إلى هنا أو أضف واحدًا.</div>'}</div></details>`;
  const byGroup = {};
  for (const t of C.recordings) (byGroup[t.group_title] ||= []).push(t);
  return `<div class="row" style="align-items:center"><div><div class="mut">${c.code ? ltr(c.code) : ''}${c.instructor ? ' · ' + esc(c.instructor) : ''}</div>
     <h3 style="margin:2px 0 6px">${ltr(c.title)} ${c.published ? '' : '<span class="pill pending">مخفية</span>'}</h3></div><button class="btn ghost sm" data-a="cback">رجوع</button></div>
   <div class="acts" style="margin:0 0 10px"><button class="btn sm" data-a="cmenu" aria-expanded="${S.cMenu ? 'true' : 'false'}">إضافة ▾</button><button class="btn ghost sm" data-a="cedit">تعديل المادة</button></div>
   ${addMenu}
   ${C.course_files.length ? `<div class="card"><b>ملفات المادة كلها</b><div class="cdrop">${C.course_files.map(f => fileRow(f, true)).join('')}</div></div>` : ''}
   <div id="chlist">${C.chapters.map(ch).join('') || '<div class="card mut">لا توجد فصول بعد. ابدأ بـ«إضافة» ثم «موضوع»، ويمكن إنشاء الفصل من الشاشة نفسها.</div>'}</div>
   ${C.loose.length ? `<div class="card"><b>بلا فصل</b>${C.loose.map(topicRow).join('')}</div>` : ''}
   <div class="card"><div class="row" style="align-items:center"><b>تسجيلات المجموعات</b><button class="btn ghost sm" data-a="cgroups">المجموعات المرتبطة</button></div>
    <div class="mut">${C.groups.length ? 'المجموعات: ' + C.groups.map(g => `<bdi>${esc(g.title)}</bdi>`).join('، ') : 'لا توجد مجموعات مرتبطة بهذه المادة.'}</div>
    ${Object.entries(byGroup).map(([g, ts]) => `<div style="margin-top:8px"><b><bdi>${esc(g)}</bdi></b>${ts.map(topicRow).join('')}</div>`).join('') || '<div class="mut">لا توجد تسجيلات بعد.</div>'}</div>
   <div class="mut" style="margin:6px 2px">اسحب ⋮⋮ لترتيب الفصول والمواضيع، أو انقل موضوعًا إلى فصل آخر بسحبه. على الهاتف استخدم ↑ و↓.</div>`;
}

// ---------------------------------------------------------------- إضافة موضوع في شاشة واحدة
function topicModal(t, preset) {
  const C = S.ccur, groups = S.bGroups.filter(g => g.is_active || (t && t.group_id === g.id));
  const grp = t ? !!t.group_id : preset === 'group';
  const chSel = preset && preset.startsWith('ch:') ? preset.slice(3) : t ? t.chapter_id : (C.chapters[C.chapters.length - 1] || {}).id;
  S.tmFiles = [];
  openModal(`<h3 style="margin-top:0">${t ? 'تعديل الموضوع' : grp ? 'تسجيل مجموعة' : 'موضوع جديد'} <span class="mut" style="font-weight:400">· ${ltr(C.course.title)}</span></h3>
   <form id="tmf">
    <div class="seg" style="margin-bottom:10px"><button type="button" class="${grp ? '' : 'on'}" data-a="tmmode" data-v="course">للمادة كلها</button><button type="button" class="${grp ? 'on' : ''}" data-a="tmmode" data-v="group">لمجموعة</button></div>
    <input type="hidden" name="mode" value="${grp ? 'group' : 'course'}">
    <div id="tm_course" ${grp ? 'hidden' : ''}><label>الفصل</label><select name="chapter">${C.chapters.map(h => `<option value="${h.id}" ${h.id === chSel ? 'selected' : ''}>${esc(h.title)}</option>`).join('')}
      <option value="__new" ${C.chapters.length ? '' : 'selected'}>+ فصل جديد…</option></select>
     <div id="tm_newch" ${C.chapters.length ? 'hidden' : ''}><label>اسم الفصل الجديد (بالإنجليزية)</label><input name="new_chapter" dir="ltr" placeholder="Ch1 · Fluid Properties"></div></div>
    <div id="tm_group" ${grp ? '' : 'hidden'}><label>المجموعة</label><select name="group">${groups.map(g => `<option value="${g.id}" ${t && t.group_id === g.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select></div>
    <label>العنوان (بالإنجليزية)</label><input name="title" dir="ltr" required value="${esc(t ? t.title : '')}" placeholder="${grp ? 'Session 3 · Bernoulli' : 'Density and Specific Weight'}">
    <label>العنوان بالعربية (اختياري)</label><input name="title_ar" value="${esc(t?.title_ar || '')}">
    <label>الفيديو (اختياري)</label>
    <div class="row" style="gap:8px"><select name="vp" style="max-width:150px"><option value="">بدون</option><option value="vdocipher" ${t?.video_provider === 'vdocipher' || (!t && preset === 'video') ? 'selected' : ''}>VdoCipher</option><option value="youtube" ${t?.video_provider === 'youtube' ? 'selected' : ''}>YouTube</option></select>
     <input name="video" dir="ltr" value="${esc(t?.video_id || '')}" placeholder="كود VdoCipher أو رابط YouTube"></div>
    <label>المدة بالدقائق (اختياري)</label><div><input name="mins" type="number" min="0" max="600" step="1" value="${t?.duration_seconds ? Math.round(t.duration_seconds / 60) : ''}" style="max-width:150px"></div>
    <label>ملفات PDF</label>
    ${t && t.files.length ? `<div class="cdrop">${t.files.map(f => fileRow(f, true)).join('')}</div>` : ''}
    <label class="cpick" id="tm_drop"><input type="file" id="tm_in" accept="application/pdf,.pdf" multiple hidden>اسحب ملفات PDF إلى هنا أو اضغط للاختيار (حتى 95 ميجابايت للملف)</label>
    <div id="tm_list"></div>
    <div class="acts"><button class="btn" name="pub" value="1">${t && t.published ? 'حفظ' : 'انشر الآن'}</button><button class="btn ghost" name="pub" value="0">${t && t.published ? 'حفظ وإخفاء' : 'احفظ مخفيًا'}</button>
     ${t ? `<button type="button" class="btn ghost" data-a="ctdel" data-v="${t.id}" style="color:var(--bad)">حذف</button>` : ''}<button type="button" class="btn ghost" data-a="close">إلغاء</button></div>
    <div id="tm_prog" class="pending"></div>
   </form>`);
  const f = $('#tmf');
  f.chapter.onchange = () => { $('#tm_newch').hidden = f.chapter.value !== '__new'; };
  f.onsubmit = async e => {
    e.preventDefault(); const pub = e.submitter?.value === '1', v = Object.fromEntries(new FormData(f));
    f.querySelectorAll('button').forEach(b => b.disabled = true);
    try {
      const isG = v.mode === 'group';
      const r = await cRpc('topic_save', { p_id: t?.id, p_course: C.course.id, p_group: isG ? v.group || null : null,
        p_chapter: isG || v.chapter === '__new' ? null : v.chapter, p_new_chapter: !isG && v.chapter === '__new' ? v.new_chapter : null,
        p_title: v.title, p_title_ar: v.title_ar, p_video_provider: v.vp || null, p_video: v.vp ? v.video : '', p_duration_minutes: v.mins === '' ? null : Number(v.mins), p_published: pub });
      let ok = 0;
      for (const [i, x] of S.tmFiles.entries()) {
        $('#tm_prog').textContent = `جارٍ رفع ${i + 1} من ${S.tmFiles.length}: ${x.title}`;
        if (await cUpload(x.file, { topic: r.id, title: x.title })) ok++;
      }
      closeModal(); await cReload();
      toast(S.tmFiles.length ? `حُفظ الموضوع ورُفع ${ok} من ${S.tmFiles.length} ملفات.` : 'حُفظ الموضوع.');
    } catch (x) { toast(x.message); f.querySelectorAll('button').forEach(b => b.disabled = false); $('#tm_prog').textContent = ''; }
  };
}
function tmList() {
  $('#tm_list').innerHTML = S.tmFiles.map((x, i) => `<div class="crow"><span>📄</span><input data-tmi="${i}" value="${esc(x.title)}" dir="ltr" style="margin:0;flex:1">
    <span class="mut" style="flex:none">${fSize(x.file.size)}</span><button type="button" class="btn ghost sm" data-a="tmup" data-v="${i}" ${i ? '' : 'disabled'}>↑</button><button type="button" class="btn ghost sm" data-a="tmrm" data-v="${i}">×</button></div>`).join('');
}
function tmAdd(files) {
  for (const f of files) {
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { toast(`«${f.name}» ليس PDF.`); continue; }
    if (f.size > 95 * 1048576) { toast(`«${f.name}» أكبر من 95 ميجابايت.`); continue; }
    S.tmFiles.push({ file: f, title: f.name.replace(/\.pdf$/i, '') });
  }
  tmList();
}
async function cUpload(file, where) {
  const q = new URLSearchParams({ course: S.ccur.course.id, title: where.title || file.name });
  if (where.topic) q.set('topic', where.topic); if (where.chapter) q.set('chapter', where.chapter);
  try {
    const r = await fetch('/api/content-files?' + q, { method: 'POST', headers: { 'content-type': 'application/pdf' }, body: file });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error();
    return true;
  } catch { toast(`تعذّر رفع «${file.name}».`); return false; }
}
document.addEventListener('change', e => { if (e.target.id === 'tm_in') { tmAdd([...e.target.files]); e.target.value = ''; } });
document.addEventListener('input', e => { const i = e.target.dataset?.tmi; if (i != null && S.tmFiles[i]) S.tmFiles[i].title = e.target.value; });

// ---------------------------------------------------------------- السحب: الفصول، والمواضيع (ولفصل تاني)، والملفات
let cDrag = null;
document.addEventListener('dragstart', e => { const el = e.target.closest?.('[data-drag]'); if (!el) return; cDrag = el; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', el.dataset.id); });
document.addEventListener('dragover', e => {
  if (!cDrag) return;
  const kind = cDrag.dataset.drag;
  let over = e.target.closest?.(`[data-drag="${kind}"]`);
  if (kind === 'chapter') over = e.target.closest?.('details.cch');
  const box = kind === 'topic' ? e.target.closest?.('.cdrop[data-drop]') : null;
  if (!over && !box) return;
  e.preventDefault();
  const me = kind === 'chapter' ? cDrag.closest('details') : cDrag;
  if (over && over !== me && over.parentNode === (kind === 'topic' ? over.parentNode : me.parentNode)) {
    const r = over.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
    over.parentNode.insertBefore(me, after ? over.nextSibling : over);
  } else if (box && !over) box.appendChild(me);
});
document.addEventListener('dragend', async () => {
  if (!cDrag) return; const el = cDrag; cDrag = null; el.classList.remove('dragging');
  const kind = el.dataset.drag;
  try {
    if (kind === 'chapter') await cRpc('content_reorder', { p_kind: 'chapter', p_ids: [...document.querySelectorAll('#chlist > details.cch')].map(d => d.dataset.ch) });
    else if (kind === 'topic') { const box = el.closest('.cdrop[data-drop]');
      if (box) await cRpc('content_reorder', { p_kind: 'topic', p_chapter: box.dataset.drop, p_ids: [...box.querySelectorAll(':scope > [data-drag="topic"]')].map(x => x.dataset.id) });
      else await cRpc('content_reorder', { p_kind: 'topic', p_ids: [...el.parentNode.querySelectorAll(':scope > [data-drag="topic"]')].map(x => x.dataset.id) }); }
    else await cRpc('content_reorder', { p_kind: 'file', p_ids: [...el.parentNode.querySelectorAll(':scope > [data-drag="file"]')].map(x => x.dataset.id) });
    if (!$('#modal').classList.contains('on')) await cReload(); else await cLoad(S.ccur.course.id);
  } catch (x) { toast(x.message); await cReload(); }
});
document.addEventListener('toggle', e => { const d = e.target; if (d.matches?.('details.cch')) (S.cOpen ||= {})[d.dataset.ch] = d.open; }, true);

const allTopics = () => { const C = S.ccur; return [...C.chapters.flatMap(h => h.topics), ...C.loose, ...C.recordings]; };
const allFiles = () => { const C = S.ccur; return [...C.course_files, ...C.chapters.flatMap(h => [...h.files, ...h.topics.flatMap(t => t.files)]), ...C.loose.flatMap(t => t.files), ...C.recordings.flatMap(t => t.files)]; };
Object.assign(A, {
  copen(id) { return bTry(async () => { await cLoad(id); S.cMenu = false; render(); window.scrollTo(0, 0); }); },
  cback() { S.ccur = null; S.cList = null; render(); window.scrollTo(0, 0); },
  cmenu() { S.cMenu = !S.cMenu; render(); },
  cnew() { formModal('مادة جديدة', [{ k: 'code', l: 'الرمز (اختياري)', p: 'AECH 2142' }, { k: 'title', l: 'الاسم بالإنجليزية', r: 1 }, { k: 'title_ar', l: 'الاسم بالعربية (اختياري)' }, { k: 'instructor', l: 'المحاضر (اختياري)' }],
    'إنشاء', async v => { const r = await cRpc('course_save', { p_code: v.code, p_title: v.title, p_title_ar: v.title_ar, p_instructor: v.instructor }); await cLoad(r.id); S.cList = null; render(); toast('أُنشئت المادة. أضف الفصل الأول من «إضافة».'); }); },
  cedit() { const c = S.ccur.course; formModal('تعديل المادة', [{ k: 'code', l: 'الرمز', d: c.code || '' }, { k: 'title', l: 'الاسم بالإنجليزية', r: 1, d: c.title }, { k: 'title_ar', l: 'الاسم بالعربية', d: c.title_ar || '' },
      { k: 'instructor', l: 'المحاضر', d: c.instructor || '' }, { k: 'description', l: 'الوصف', ta: 1, d: c.description || '' }, { k: 'published', l: 'الحالة', o: [['1', 'منشورة'], ['0', 'مخفية']], d: c.published ? '1' : '0' }],
    'حفظ', async v => { await cRpc('course_save', { p_id: c.id, p_code: v.code, p_title: v.title, p_title_ar: v.title_ar, p_instructor: v.instructor, p_description: v.description, p_published: v.published === '1' }); await cReload(); toast('تم الحفظ'); },
    `<button type="button" class="btn ghost" data-a="cdel" style="color:var(--bad)">حذف المادة</button>`); },
  async cdel() { if (!confirm('حذف المادة؟ يجب أن تكون بلا مواضيع أو ملفات.')) return; try { await cRpc('course_delete', { p_id: S.ccur.course.id }); closeModal(); A.cback(); toast('حُذفت المادة'); } catch (e) { toast(e.message); } },
  chnew() { S.cMenu = false; formModal('فصل جديد', [{ k: 't', l: 'الاسم بالإنجليزية', r: 1 }, { k: 'ar', l: 'الاسم بالعربية (اختياري)' }], 'إضافة', async v => { await cRpc('chapter_save', { p_course: S.ccur.course.id, p_title: v.t, p_title_ar: v.ar }); await cReload(); }); },
  chedit(id) { const h = S.ccur.chapters.find(x => x.id === id); formModal('تعديل الفصل', [{ k: 't', l: 'الاسم بالإنجليزية', r: 1, d: h.title }, { k: 'ar', l: 'الاسم بالعربية', d: h.title_ar || '' }], 'حفظ',
    async v => { await cRpc('chapter_save', { p_id: id, p_title: v.t, p_title_ar: v.ar }); await cReload(); },
    `<button type="button" class="btn ghost sm" data-a="chpdf" data-v="${id}">رفع PDF للفصل</button><button type="button" class="btn ghost" data-a="chdel" data-v="${id}" style="color:var(--bad)">حذف</button>`); },
  async chdel(id) { if (!confirm('حذف الفصل؟')) return; try { await cRpc('chapter_delete', { p_id: id }); closeModal(); await cReload(); toast('حُذف الفصل'); } catch (e) { toast(e.message); } },
  ctnew(v) { S.cMenu = false; render(); topicModal(null, v); },
  ctedit(id) { topicModal(allTopics().find(t => t.id === id)); },
  async ctpub(id) { const t = allTopics().find(x => x.id === id); try { await cRpc('topic_publish', { p_id: id, p_published: !t.published }); await cReload(); toast(t.published ? 'أُخفي الموضوع' : 'نُشر الموضوع'); } catch (e) { toast(e.message); } },
  async ctdel(id) { if (!confirm('حذف الموضوع وملفاته؟')) return; try { await cRpc('topic_delete', { p_id: id }); closeModal(); await cReload(); toast('حُذف الموضوع'); } catch (e) { toast(e.message); } },
  tmmode(v) { const f = $('#tmf'); f.mode.value = v; $('#tm_course').hidden = v === 'group'; $('#tm_group').hidden = v !== 'group';
    f.querySelectorAll('[data-a="tmmode"]').forEach(b => b.classList.toggle('on', b.dataset.v === v)); },
  tmup(i) { i = +i; [S.tmFiles[i - 1], S.tmFiles[i]] = [S.tmFiles[i], S.tmFiles[i - 1]]; tmList(); },
  tmrm(i) { S.tmFiles.splice(+i, 1); tmList(); },
  async cmove(v) {
    const [id, d] = v.split('|'), t = allTopics().find(x => x.id === id), C = S.ccur;
    const list = t.group_id ? C.recordings.filter(x => x.group_id === t.group_id) : t.chapter_id ? C.chapters.find(h => h.id === t.chapter_id).topics : C.loose;
    const i = list.findIndex(x => x.id === id), j = i + Number(d);
    if (j < 0 || j >= list.length) return;
    const ids = list.map(x => x.id); [ids[i], ids[j]] = [ids[j], ids[i]];
    try { await cRpc('content_reorder', { p_kind: 'topic', p_ids: ids }); await cReload(); } catch (e) { toast(e.message); }
  },
  cpdf() { S.cMenu = false; render(); const C = S.ccur;
    const opts = [['course', 'المادة كلها'], ...C.chapters.flatMap(h => [['ch:' + h.id, 'الفصل: ' + h.title], ...h.topics.map(t => ['tp:' + t.id, '— ' + t.title])])];
    openModal(`<h3 style="margin-top:0">رفع PDF</h3><form id="pdff"><label>إلى</label><select name="to">${opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select>
      <label class="cpick"><input type="file" id="tm_in" accept="application/pdf,.pdf" multiple hidden>اسحب ملفات PDF إلى هنا أو اضغط للاختيار</label><div id="tm_list"></div>
      <div class="acts"><button class="btn">رفع</button><button type="button" class="btn ghost" data-a="close">إلغاء</button></div><div id="tm_prog" class="pending"></div></form>`);
    S.tmFiles = [];
    $('#pdff').onsubmit = async e => { e.preventDefault(); if (!S.tmFiles.length) return toast('اختر ملفًا واحدًا على الأقل.');
      const to = e.target.to.value, where = to.startsWith('ch:') ? { chapter: to.slice(3) } : to.startsWith('tp:') ? { topic: to.slice(3) } : {};
      e.submitter.disabled = true; let ok = 0;
      for (const [i, x] of S.tmFiles.entries()) { $('#tm_prog').textContent = `جارٍ رفع ${i + 1} من ${S.tmFiles.length}`; if (await cUpload(x.file, { ...where, title: x.title })) ok++; }
      closeModal(); await cReload(); toast(`رُفع ${ok} من ${S.tmFiles.length}.`); };
  },
  chpdf(id) { closeModal(); A.cpdf(); setTimeout(() => { const s = $('#pdff')?.to; if (s) s.value = 'ch:' + id; }); },
  cfren(id) { const f = allFiles().find(x => x.id === id); const back = $('#tmf') ? allTopics().find(t => t.files.some(x => x.id === id)) : null;
    formModal('تغيير اسم الملف', [{ k: 't', l: 'الاسم', r: 1, d: f.title }], 'حفظ', async v => { await cRpc('content_file_update', { p_id: id, p_title: v.t }); await cReload(); toast('تم الحفظ'); if (back) setTimeout(() => A.ctedit(back.id)); }); },
  async cfdel(id) { const f = allFiles().find(x => x.id === id); if (!confirm(`حذف «${f.title}»؟`)) return; const inModal = !!$('#tmf'), back = inModal && allTopics().find(t => t.files.some(x => x.id === id));
    try { await cRpc('content_file_update', { p_id: id, p_delete: true }); await cReload(); toast('حُذف الملف'); if (back) A.ctedit(back.id); } catch (e) { toast(e.message); } },
  cquiz() { S.cMenu = false; render(); toast('الكويزات من بنك الأسئلة ستُضاف هنا لاحقًا. الكويز الورقي يُطبع الآن من بنك الأسئلة على الماك.'); },
  cgroups() { const C = S.ccur, linked = new Set(C.groups.map(g => g.id));
    openModal(`<h3 style="margin-top:0">المجموعات المرتبطة بـ ${ltr(C.course.title)}</h3><div class="mut">تظهر تسجيلات المجموعة داخل المادة، وتُقسَّم صفحة الطالب لاحقًا حسب المادة.</div>
      ${S.bGroups.filter(g => g.is_active || linked.has(g.id)).map(g => `<label class="bchk" style="margin:8px 0;color:var(--ink)"><input type="checkbox" data-cg="${g.id}" ${linked.has(g.id) ? 'checked' : ''}>
        <bdi>${esc(g.title)}</bdi>${g.course_id && g.course_id !== C.course.id && !linked.has(g.id) ? ' <span class="mut">(مرتبطة بمادة أخرى)</span>' : ''}</label>`).join('')}
      <div class="acts"><button class="btn" data-a="cgsave">حفظ</button><button class="btn ghost" data-a="close">إلغاء</button></div>`); },
  async cgsave() { const C = S.ccur, linked = new Set(C.groups.map(g => g.id));
    try { for (const el of document.querySelectorAll('[data-cg]')) { const g = el.dataset.cg;
        if (el.checked !== linked.has(g)) await cRpc('group_set_course', { p_group: g, p_course: el.checked ? C.course.id : null }); }
      closeModal(); await loadBilling(); await cReload(); toast('تم الحفظ'); } catch (e) { toast(e.message); } },
});
// سحب ملفات من الجهاز على خانة الرفع
document.addEventListener('dragover', e => { if (!cDrag && e.target.closest?.('.cpick')) { e.preventDefault(); e.target.closest('.cpick').classList.add('over'); } });
document.addEventListener('dragleave', e => { e.target.closest?.('.cpick')?.classList.remove('over'); });
document.addEventListener('drop', e => { const p = e.target.closest?.('.cpick'); if (!p || cDrag) return; e.preventDefault(); p.classList.remove('over'); tmAdd([...e.dataTransfer.files]); });
Object.assign(LEDGER_ERR, { chapter_required: 'اختر فصلًا أو أنشئ فصلًا جديدًا.', bad_video: 'كود الفيديو غير صحيح: كود VdoCipher من 32 حرفًا أو رابط YouTube.',
  not_empty: 'يجب حذف المواضيع والملفات أولًا.', bad_order: 'تعذّر الترتيب.', bad_duration: 'المدة غير صحيحة.', bad_code: 'الرمز طويل جدًا.' });

// صفحة الطالب: جزء «المحتوى» (المواد المفتوحة له من مجموعاته) وجزء «الأجهزة والأمان»
const accStudentPageContent = accStudentPage;
accStudentPage = function () {
  const s = S.bstu, h = accStudentPageContent();
  if (!S.cList && !S.cLoading) { S.cLoading = 1; cRpc('content_courses').then(l => { S.cList = l; }).catch(() => {}).finally(() => { S.cLoading = 0; if (S.bstu) render(); }); }
  const gids = new Set((s.groups || []).filter(g => !g.left_on).map(g => g.group_id));
  const cids = [...new Set(S.bGroups.filter(g => gids.has(g.id) && g.course_id).map(g => g.course_id))];
  const courses = (S.cList || []).filter(c => cids.includes(c.id));
  return h + `<div class="card"><b>المحتوى</b><div class="mut">المواد المفتوحة له من خلال مجموعاته.</div>
    ${courses.map(c => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0"><div>${c.code ? ltr(c.code) + ' · ' : ''}<a href="#" data-a="stcourse" data-v="${c.id}">${ltr(c.title)}</a>
      <div class="mut">${esc(arCount(c.published_topics, 'موضوع منشور', 'موضوعان منشوران', 'مواضيع منشورة', 'موضوعًا منشورًا'))}${c.recordings ? ` · ${esc(arCount(c.recordings, 'تسجيل', 'تسجيلان', 'تسجيلات', 'تسجيلًا'))}` : ''}</div></div></div>`).join('')
      || `<div class="mut" style="margin-top:6px">${S.cList ? 'لا توجد مواد مرتبطة بمجموعاته. اربط المجموعة بمادتها من «المحتوى» ← المادة ← «المجموعات المرتبطة».' : 'جارٍ التحميل…'}</div>`}</div>
   <div class="card"><b>الأجهزة والأمان</b><div class="mut">الأجهزة والتجميد وطلبات إعادة الفتح ما زالت في لوحة الإدارة الحالية إلى أن ينتقل دخول الطلاب إلى هنا.</div>
    <div class="acts"><a class="btn ghost sm" href="https://madareng.net/admin" target="_blank" rel="noopener">فتح لوحة madareng.net</a></div></div>`;
};
A.stcourse = id => bTry(async () => { S.bstu = null; S.bgp = null; S.accTab = 'content'; await cLoad(id); render(); window.scrollTo(0, 0); });
