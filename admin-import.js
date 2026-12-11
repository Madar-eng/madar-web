// استيراد مادة (INBOX بند 6، TASK_phase1 §4.4، specs/import_format_chapters.md).
// zip فيه course.json + files/…، أو course.json لوحده (تعديل العناوين من غير ملفات).
// الخطوات: قراءة ← تحقق الـ Schema (Ajv 2020) ← sha256 لكل ملف ← «تجربة» (admin_import_course dry-run)
// ← «استيراد»: رفع الملفات الجديدة بس على R2 (file-upload-url) ← الاستيراد الحقيقي ← التقرير + تنزيل JSON.
// المكتبات في vendor/import-libs.js (Ajv 8.17.1 + JSZip 3.10.1، من نفس الموقع، من غير CDN).
// بيستخدم من admin.html: S وA وsb وesc وarCount وtoast وopenModal وcloseModal وload وrender وemsg.

const IMP_MAX_BYTES = 100 * 1024 * 1024;
const IMP_EXT_MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', mp3: 'audio/mpeg', m4a: 'audio/mp4' };
const IMP_TYPE_AR = { course: 'مادة', chapter: 'فصل', topic: 'موضوع', file: 'ملف' };
const IMP_ACTION_AR = { add: 'سيُضاف', update: 'سيُعدَّل', unchanged: 'بلا تغيير', missing_from_file: 'غير موجود في الملف' };
const IMP_ACTION_DONE_AR = { add: 'أُضيف', update: 'عُدِّل', unchanged: 'بلا تغيير', missing_from_file: 'غير موجود في الملف' };
// ملفات بيضيفها نظام التشغيل للـ zip ومش جزء من المحتوى
const impJunk = p => /(^|\/)__MACOSX\//.test(p) || /(^|\/)\.DS_Store$/.test(p) || /(^|\/)Thumbs\.db$/i.test(p);
const fmtBytes = n => { n = Number(n) || 0; return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B'; };

const IMP = { busy: false };   // الحالة: name, payload, files(path→{blob,sha256,size}), list(p_files), schemaErrs, notes, dry, final, step

let impValidator = null;
async function impGetValidator() {
  if (impValidator) return impValidator;
  if (!window.MadarImportLibs) throw new Error('تعذّر تحميل مكتبات الاستيراد (vendor/import-libs.js).');
  const r = await fetch('specs/import_chapters.schema.json', { cache: 'no-store' });
  if (!r.ok) throw new Error('تعذّر تحميل ملف الـ Schema.');
  const schema = await r.json();
  const ajv = new window.MadarImportLibs.Ajv2020({ allErrors: true, strict: false });
  impValidator = ajv.compile(schema);
  return impValidator;
}

async function impSha256(blob) {
  const h = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join('');
}

// قراءة الملف المختار: zip أو json
async function impRead(file) {
  const out = { name: file.name, payload: null, files: {}, list: [], notes: [], readErr: '' };
  let jsonText;
  if (/\.json$/i.test(file.name)) {
    jsonText = await file.text();
    out.notes.push('ملف JSON فقط: يجب أن تكون الملفات المذكورة فيه مرفوعة مسبقًا بنفس external_id.');
  } else if (/\.zip$/i.test(file.name)) {
    const zip = await window.MadarImportLibs.JSZip.loadAsync(file);
    const entries = Object.values(zip.files).filter(e => !e.dir && !impJunk(e.name));
    const cj = zip.file('course.json');
    if (!cj) { out.readErr = 'ملف course.json غير موجود في جذر الـ zip.'; return out; }
    jsonText = await cj.async('string');
    const ignored = [];
    for (const e of entries) {
      if (e.name === 'course.json') continue;
      if (!e.name.startsWith('files/')) { ignored.push(e.name); continue; }
      const blob = await e.async('blob');
      if (blob.size > IMP_MAX_BYTES) { out.readErr = `الملف ${e.name} أكبر من 100 MB.`; return out; }
      const sha256 = await impSha256(blob);
      out.files[e.name] = { blob, sha256, size: blob.size };
      out.list.push({ path: e.name, sha256, size_bytes: blob.size });
    }
    if (ignored.length) out.notes.push('تم تجاهل ملفات خارج مجلد files/: ' + ignored.join('، '));
  } else {
    out.readErr = 'يُرجى اختيار ملف zip أو course.json.';
    return out;
  }
  // BOM في أول الملف (بعض المحررات بتضيفه)
  try { out.payload = JSON.parse(jsonText.replace(/^﻿/, '')); }
  catch (x) { out.readErr = 'course.json ليس JSON صحيحًا: ' + (x.message || ''); }
  return out;
}

function impReportTable(rep, done) {
  const s = rep.summary || {};
  const lab = done ? IMP_ACTION_DONE_AR : IMP_ACTION_AR;
  const chips = [['add', s.add], ['update', s.update], ['unchanged', s.unchanged], ['missing_from_file', s.missing_from_file]]
    .map(([k, v]) => `<span class="pill" style="margin:2px">${lab[k]}: <bdi>${Number(v) || 0}</bdi></span>`).join('')
    + `<span class="pill ${s.errors ? 'err' : ''}" style="margin:2px">أخطاء: <bdi>${Number(s.errors) || 0}</bdi></span>`
    + ((rep.warnings || []).length ? `<span class="pill" style="margin:2px">تحذيرات: <bdi>${rep.warnings.length}</bdi></span>` : '')
    + (s.files_to_upload ? `<span class="pill" style="margin:2px">ملفات للرفع: <bdi>${s.files_to_upload} · ${fmtBytes(s.upload_bytes)}</bdi></span>` : '');
  // تحذيرات (011): حقول ملغية بتتجاهل، زي free_preview وaccess: public. مش بتمنع الاستيراد.
  const WARN_AR = { free_preview_ignored: 'تم تجاهل free_preview (لا يوجد محتوى مجاني).', public_ignored: 'تم تجاهل access: public؛ الملف للمشتركين فقط.' };
  const warns = (rep.warnings || []).map(w => `<div class="card" style="margin:6px 0;background:#fff8e1;border-color:#f5d76e"><b dir="ltr" style="display:block;text-align:left">${esc(w.code)} · ${esc(w.path || '')}${w.external_id ? ' · ' + esc(w.external_id) : ''}</b>${esc(WARN_AR[w.code] || w.message || '')}</div>`).join('');
  const errs = (rep.errors || []).map(e => `<div class="card err" style="margin:6px 0"><b dir="ltr" style="display:block;text-align:left">${esc(e.code)} · ${esc(e.path || '')}${e.external_id ? ' · ' + esc(e.external_id) : ''}</b>${esc(e.message || '')}</div>`).join('');
  // «بلا تغيير» كتير ومش مفيدة في الجدول: تتعد في الملخص بس
  const items = (rep.items || []).filter(it => it.action !== 'unchanged');
  const rows = items.map(it => {
    const ch = it.changes ? Object.entries(it.changes).map(([k, v]) =>
      `<div dir="ltr" style="text-align:left"><b>${esc(k)}</b>: <s class="mut">${esc(JSON.stringify(v[0]))}</s> → ${esc(JSON.stringify(v[1]))}</div>`).join('') : '';
    return `<tr><td>${lab[it.action] || esc(it.action)}</td><td>${IMP_TYPE_AR[it.type] || esc(it.type)}</td><td dir="ltr" style="text-align:left"><bdi>${esc(it.external_id || '')}</bdi>${ch}</td></tr>`;
  }).join('');
  return `<div style="margin:8px 0">${chips}</div>${errs}${warns}
    ${rows ? `<div style="overflow:auto;max-height:45vh"><table style="width:100%;border-collapse:collapse;font-size:.85rem"><thead><tr><th style="text-align:right">الإجراء</th><th style="text-align:right">النوع</th><th style="text-align:left">المعرّف والتغييرات</th></tr></thead><tbody>${rows}</tbody></table></div>`
           : (!(rep.errors || []).length ? '<div class="mut">لا توجد إضافات أو تعديلات.</div>' : '')}`;
}

function impView() {
  const st = IMP;
  let body = `<p class="mut" style="margin-top:0">ملف zip يحتوي على <bdi dir="ltr">course.json</bdi> ومجلد <bdi dir="ltr">files/</bdi>، أو ملف <bdi dir="ltr">course.json</bdi> وحده لتعديل العناوين. الاستيراد لا ينشر شيئًا ولا يحذف شيئًا.</p>
    <input type="file" id="impfile" accept=".zip,.json,application/zip,application/json" ${st.busy ? 'disabled' : ''}>`;
  if (st.step) body += `<div class="mut" style="margin:10px 0"><b>${esc(st.step)}</b></div>`;
  if (st.readErr) body += `<div class="card err">${esc(st.readErr)}</div>`;
  if (st.payload && !st.readErr) {
    const c = st.payload.course || {};
    body += `<div class="card" style="margin:10px 0"><b dir="ltr">${esc(c.code || '')} · ${esc(c.title_en || '')}</b><div class="mut">${esc(c.title_ar || '')} · ${arCount((st.payload.chapters || []).length, 'فصل', 'فصلان', 'فصول', 'فصلًا')} · ${arCount(st.list.length, 'ملف', 'ملفان', 'ملفات', 'ملفًا')}</div></div>`;
    (st.notes || []).forEach(n => body += `<div class="mut">• ${esc(n)}</div>`);
  }
  if (st.schemaErrs && st.schemaErrs.length) {
    body += `<h4 class="err">الملف لا يطابق الصيغة (${st.schemaErrs.length})</h4>` + st.schemaErrs.slice(0, 50).map(e =>
      `<div class="card err" style="margin:4px 0" dir="ltr"><b>${esc(e.instancePath || '/')}</b> ${esc(e.message || '')}${e.params && e.params.additionalProperty ? ': ' + esc(e.params.additionalProperty) : ''}${e.params && e.params.allowedValues ? ': ' + esc(e.params.allowedValues.join(', ')) : ''}</div>`).join('');
  }
  const newFiles = impNewFiles();
  if (st.final) {
    body += `<h4>تم الاستيراد</h4>` + impReportTable(st.final, true)
      + `<div class="mut">العناصر الجديدة محفوظة كمسودّة، ويمكن نشرها من «المحتوى»${newFiles.length ? '، أو نشر الملفات الجديدة من هنا مباشرة' : ''}.</div>`;
    if (st.published != null) {
      body += `<div class="card" style="margin:8px 0">تم نشر ${arCount(st.published, 'ملف', 'ملفين', 'ملفات', 'ملفًا')}.`
        + (st.hiddenParents ? ` <span class="err">${arCount(st.hiddenParents, 'ملف', 'ملفان', 'ملفات', 'ملفًا')} في موضوع أو فصل غير منشور، ولن ${st.hiddenParents === 1 ? 'يظهر' : 'تظهر'} للطلبة حتى نشره.</span>` : '')
        + `</div>`;
    }
  } else if (st.dry) {
    body += `<h4>نتيجة التجربة (لم يُحفظ شيء)</h4>` + impReportTable(st.dry, false);
  }
  const canDry = st.payload && !st.readErr && st.schemaErrs && !st.schemaErrs.length && !st.final;
  const canRun = canDry && st.dry && !(st.dry.errors || []).length;
  const rep = st.final || st.dry;
  return `<h3 style="margin-top:0">استيراد مادة</h3>${body}
    <div class="acts">
      ${canDry ? `<button class="btn ${canRun ? 'ghost' : ''}" data-a="impdry" ${st.busy ? 'disabled' : ''}>تجربة</button>` : ''}
      ${canDry ? `<button class="btn" data-a="imprun" ${canRun && !st.busy ? '' : 'disabled'}>استيراد</button>` : ''}
      ${st.final && newFiles.length ? `<button class="btn" data-a="imppub" ${st.busy || st.published != null ? 'disabled' : ''}>نشر الملفات الجديدة (<bdi>${newFiles.length}</bdi>)</button>` : ''}
      ${rep ? `<button class="btn ghost" data-a="impjson">تنزيل التقرير (JSON)</button>` : ''}
      <button class="btn ghost" data-a="impclose" ${st.busy ? 'disabled' : ''}>إغلاق</button>
    </div>`;
}

function impRender() {
  // الـ modal ممكن يكون اتقفل (ضغطة برّه)؛ من غيره مفيش حاجة نرسمها
  const sh = document.querySelector('#modal.on .sheet');
  if (!sh) return;
  sh.innerHTML = impView();
  const inp = document.getElementById('impfile');
  if (inp) inp.onchange = () => { if (inp.files && inp.files[0]) impPick(inp.files[0]); };
}

async function impPick(file) {
  Object.keys(IMP).forEach(k => delete IMP[k]);
  IMP.busy = true; IMP.step = 'جارٍ قراءة الملف وحساب البصمات…'; impRender();
  try {
    const r = await impRead(file);
    Object.assign(IMP, r);
    if (!r.readErr) {
      const v = await impGetValidator();
      IMP.schemaErrs = v(r.payload) ? [] : (v.errors || []);
    }
  } catch (x) { IMP.readErr = x.message || 'تعذّرت قراءة الملف.'; }
  IMP.busy = false; IMP.step = ''; impRender();
}

// الملفات اللي الاستيراد الحقيقي أضافها (مسودّة). التعديل على ملف موجود ما بيغيّرش حالة نشره.
function impNewFiles() {
  return ((IMP.final && IMP.final.items) || []).filter(it => it.type === 'file' && it.action === 'add' && it.external_id).map(it => it.external_id);
}

async function impCall(dry) {
  const r = await sb.rpc('admin_import_course', { p_payload: IMP.payload, p_files: IMP.list, p_dry_run: dry });
  if (r.error) throw new Error(emsg(r.error.message));
  return r.data;
}

// رفع ملف واحد على R2 (presigned PUT من file-upload-url؛ للأدمن بس)
async function impUpload(u) {
  const f = IMP.files[u.path];
  if (!f || f.sha256 !== u.sha256) throw new Error('الملف ' + u.path + ' غير موجود في الـ zip.');
  const ext = u.path.split('.').pop().toLowerCase();
  const ct = IMP_EXT_MIME[ext] || 'application/octet-stream';
  const res = await sb.functions.invoke('file-upload-url', { body: { r2_key: u.r2_key, sha256: u.sha256, size_bytes: u.size_bytes, content_type: ct } });
  if (res.error || !res.data || !res.data.url) throw new Error('تعذّر تجهيز رفع ' + u.path + (res.error ? ': ' + (res.error.message || '') : ''));
  const put = await fetch(res.data.url, { method: 'PUT', body: f.blob, headers: { 'Content-Type': ct } });
  if (!put.ok) throw new Error('فشل رفع ' + u.path + ' (' + put.status + ')');
}

Object.assign(A, {
  importcourse() {
    Object.keys(IMP).forEach(k => delete IMP[k]);
    IMP.busy = false;
    openModal(impView());
    // الشيت أعرض من المعتاد عشان جدول التقرير
    document.querySelector('#modal .sheet').style.maxWidth = '820px';
    impRender();
  },
  impclose() { if (!IMP.busy) closeModal(); },
  async impdry() {
    if (IMP.busy) return;
    IMP.busy = true; IMP.final = null; IMP.step = 'جارٍ التجربة…'; impRender();
    try { IMP.dry = await impCall(true); }
    catch (x) { toast(x.message || 'حدث خطأ'); }
    IMP.busy = false; IMP.step = ''; impRender();
  },
  async imprun() {
    if (IMP.busy || !IMP.dry || (IMP.dry.errors || []).length) return;
    IMP.busy = true; impRender();
    try {
      // تجربة تانية قبل الرفع: لو حد غيّر حاجة من ساعة التجربة الأولى، قايمة الرفع تكون حديثة
      IMP.step = 'جارٍ التحقق…'; impRender();
      const pre = await impCall(true);
      if ((pre.errors || []).length) { IMP.dry = pre; throw new Error('ظهرت أخطاء جديدة؛ راجع التقرير.'); }
      const ups = pre.uploads || [];
      for (let i = 0; i < ups.length; i++) {
        IMP.step = `جارٍ رفع الملفات ${i + 1} من ${ups.length}: ${ups[i].path}`; impRender();
        await impUpload(ups[i]);
      }
      IMP.step = 'جارٍ الاستيراد…'; impRender();
      const fin = await impCall(false);
      if ((fin.errors || []).length) { IMP.dry = fin; throw new Error('فشل الاستيراد ولم يُحفظ شيء؛ راجع الأخطاء.'); }
      IMP.final = fin;
      toast('تم الاستيراد');
      IMP.busy = false; IMP.step = ''; impRender();
      await load(); render();
      // render() بيرسم الصفحة بس؛ الـ modal فاضل مفتوح بالتقرير
      impRender();
      return;
    } catch (x) { toast(x.message || 'حدث خطأ'); }
    IMP.busy = false; IMP.step = ''; impRender();
  },
  // «نشر الملفات الجديدة»: الملفات المضافة في الاستيراد ده بس (طول السنة: موضوع اتشرح ← استيراد ← نشر من نفس الشاشة)
  async imppub() {
    const ids = impNewFiles();
    if (IMP.busy || !ids.length || IMP.published != null) return;
    IMP.busy = true; IMP.step = 'جارٍ النشر…'; impRender();
    try {
      const rows = await ok(sb.from('lesson_files').update({ is_published: true }).in('external_id', ids).eq('is_published', false)
        .select('id,lesson_id,chapter_id'));
      // الملف بيظهر للطالب بس لو موضوعه وفصله منشورين
      const lids = [...new Set(rows.map(r => r.lesson_id).filter(Boolean))];
      const cids = [...new Set(rows.map(r => r.chapter_id).filter(Boolean))];
      const ls = lids.length ? await ok(sb.from('lessons').select('id,is_published,chapter_id').in('id', lids)) : [];
      const lp = Object.fromEntries(ls.map(l => [l.id, l]));
      const allCh = [...new Set([...cids, ...ls.map(l => l.chapter_id).filter(Boolean)])];
      const chs = allCh.length ? await ok(sb.from('chapters').select('id,is_published').in('id', allCh)) : [];
      const cp = Object.fromEntries(chs.map(c => [c.id, c.is_published]));
      IMP.hiddenParents = rows.filter(r => {
        const l = r.lesson_id && lp[r.lesson_id];
        const ch = r.chapter_id || (l && l.chapter_id);
        return (r.lesson_id && !(l && l.is_published)) || (ch && cp[ch] === false);
      }).length;
      IMP.published = rows.length;
      toast('تم نشر ' + arCount(rows.length, 'ملف', 'ملفين', 'ملفات', 'ملفًا'));
      IMP.busy = false; IMP.step = ''; impRender();
      await load(); render(); impRender();
      return;
    } catch (x) { toast(x.message || 'حدث خطأ'); }
    IMP.busy = false; IMP.step = ''; impRender();
  },
  impjson() {
    const rep = IMP.final || IMP.dry; if (!rep) return;
    const code = ((IMP.payload && IMP.payload.course && IMP.payload.course.external_id) || 'course').replace(/[^a-z0-9-]/g, '');
    const blob = new Blob([JSON.stringify(rep, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `import-${code}-${IMP.final ? 'result' : 'dry-run'}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
});
