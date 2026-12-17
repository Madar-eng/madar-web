// «المزيد» ← الدعم والإعدادات على Cloudflare (src/appdata.ts).
// لحد ما دخول الطلبة ينتقل لـ Cloudflare: التذاكر نسخة من التطبيق الحالي، والرد هنا ما بيوصلش للطالب،
// والتطبيق والموقع بيقروا الإعدادات من لوحة madareng.net. ده مكتوب على الشاشتين.
SUBS.more.push(['support', 'الدعم'], ['settings', 'الإعدادات']);
const SUP_CAT = { login: 'الدخول', payment: 'الدفع', subscription: 'الاشتراك', device: 'الجهاز', video: 'الفيديو', pdf: 'الملفات', exam: 'الاختبارات', account: 'الحساب', other: 'أخرى', technical: 'مشكلة تقنية', content: 'المحتوى' };
const SUP_ST = { open: ['مفتوحة', 'pending'], in_progress: ['قيد المتابعة', ''], resolved: ['محلولة', 'approved'] };
const supPill = s => `<span class="pill ${SUP_ST[s]?.[1] || ''}">${SUP_ST[s]?.[0] || esc(s)}</span>`;
const dtAr = iso => { try { return new Date(iso).toLocaleString('ar-QA-u-nu-latn', { timeZone: 'Asia/Qatar', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }); } catch { return iso; } };
const SUP_NOTE = '<div class="mut" style="margin:0 2px 10px">التذاكر المرتبطة بطالب لديه حساب دخول هنا يصله الردّ في صفحة الطلاب. أما التذاكر المنسوخة من التطبيق الحالي فلا يصل ردّها إلى التطبيق، والردّ عليها ما زال من لوحة madareng.net.</div>';

async function supLoad() {
  if (S.supBusy) return; S.supBusy = true;
  try { const [l, c] = await Promise.all([cRpc('support_list', { p_status: S.supF || null }), cRpc('support_counts')]); S.supD = { list: l, counts: c }; S.supErr = null; }
  catch (e) { S.supErr = e.message; }
  S.supBusy = false; if (S.accTab === 'support' || S.accTab === 'more') render();
}
function accSupport() {
  if (S.supT) return supTicket();
  if (!S.supD) { if (!S.supErr) supLoad(); return `<div class="card mut">${S.supErr ? esc(S.supErr) : 'جارٍ التحميل…'}</div>`; }
  const D = S.supD, c = D.counts || {};
  const f = [[null, `الكل`], ['open', `مفتوحة ${c.open || 0}`], ['in_progress', `قيد المتابعة ${c.in_progress || 0}`], ['resolved', `محلولة ${c.resolved || 0}`]];
  return SUP_NOTE + `<div class="seg" style="margin-bottom:10px">${f.map(([k, t]) => `<button class="${(S.supF || null) === k ? 'on' : ''}" data-a="supf" data-v="${k || ''}">${t}</button>`).join('')}</div>
   ${D.list.map(t => `<div class="card row" style="cursor:pointer;align-items:center" data-a="supopen" data-v="${t.id}"><div style="min-width:0">
      <b><bdi>${esc(t.subject)}</bdi></b> ${supPill(t.status)}
      <div class="mut">${esc(t.name || 'بلا اسم')} · ${esc(SUP_CAT[t.category] || t.category)} · ${esc(dtAr(t.updated_at))}</div>
      ${t.last_body ? `<div class="mut" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${t.last_is_staff ? 'الرد: ' : ''}<bdi>${esc(t.last_body)}</bdi></div>` : ''}</div>
      <span class="mut" style="flex:none">${esc(arCount(t.messages, 'رسالة', 'رسالتان', 'رسائل', 'رسالة', true))}</span></div>`).join('') || '<div class="card mut">لا توجد تذاكر.</div>'}`;
}
function supTicket() {
  const { ticket: t, messages } = S.supT;
  return `<div class="row" style="align-items:center"><div><h3 style="margin:4px 0"><bdi>${esc(t.subject)}</bdi> ${supPill(t.status)}</h3>
     <div class="mut">${esc(t.student_name || t.name || 'بلا اسم')}${t.contact ? ` · <bdi dir="ltr">${esc(t.contact)}</bdi>` : ''} · ${esc(SUP_CAT[t.category] || t.category)} · فُتحت ${esc(dtAr(t.created_at))}</div></div>
    <button class="btn ghost sm" data-a="supback">رجوع</button></div>${SUP_NOTE}
   ${messages.map(m => `<div class="card" style="${m.is_staff ? 'margin-inline-start:12%;background:var(--soft,#f4f7fb)' : 'margin-inline-end:12%'}">
      <div class="mut">${m.is_staff ? 'الدعم' : esc(t.name || 'الطالب')} · ${esc(dtAr(m.created_at))}</div><div style="white-space:pre-wrap"><bdi>${esc(m.body)}</bdi></div></div>`).join('')}
   <div class="card"><form id="supf"><label style="display:block">الرد</label><textarea name="body" required maxlength="3000"></textarea>
     <div class="acts"><button class="btn">إرسال الرد</button>
      ${t.status !== 'resolved' ? '<button type="button" class="btn ghost" data-a="supst" data-v="resolved">تحديد كمحلولة</button>' : '<button type="button" class="btn ghost" data-a="supst" data-v="open">إعادة فتح</button>'}</div></form>
    <label>الطالب في الحسابات</label><select id="sup_stu"><option value="">غير مربوطة</option>${S.bStudents.map(s => `<option value="${s.id}" ${t.student_id === s.id ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select></div>`;
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'supf') return; e.preventDefault();
  try { S.supT = await cRpc('support_reply', { p_ticket: S.supT.ticket.id, p_body: e.target.body.value }); S.supD = null; render(); toast('حُفظ الرد.'); } catch (x) { toast(x.message); }
});
document.addEventListener('change', async e => {
  if (e.target.id !== 'sup_stu') return;
  try { await cRpc('support_link_student', { p_ticket: S.supT.ticket.id, p_student: e.target.value || null }); S.supT = await cRpc('support_ticket', { p_id: S.supT.ticket.id }); S.supD = null; render(); toast('تم الحفظ'); } catch (x) { toast(x.message); }
});

// ---------------------------------------------------------------- الإعدادات
function accSettings() {
  if (!S.setD) { if (!S.setBusy) { S.setBusy = 1; cRpc('settings_get').then(d => { S.setD = d; }).catch(e => toast(e.message)).finally(() => { S.setBusy = 0; if (S.accTab === 'settings') render(); }); } return '<div class="card mut">جارٍ التحميل…</div>'; }
  const v = S.setD, a = Math.round(+v.wm_alpha * 100);
  return `<div class="mut" style="margin:0 2px 10px">تُحفظ هنا على Cloudflare. التطبيق والموقع الحاليان يقرآن إعداداتهما من لوحة madareng.net إلى أن ينتقل الطلاب إلى هنا.</div>
  <form id="setf">
   <div class="card"><div><b>واتساب</b></div><label>رقم الواتساب للتواصل (بالرمز الدولي)</label><input name="whatsapp_number" dir="ltr" inputmode="tel" placeholder="+974 5555 1234" value="${esc(v.whatsapp_number || '')}"></div>
   <div class="card"><b>العلامة المائية</b><div class="mut">تظهر على الفيديو والملفات باسم الطالب ورقمه.</div>
    <div class="row" style="gap:12px;align-items:end;justify-content:flex-start"><div><label>اللون</label><input type="color" name="wm_color" value="${esc(v.wm_color)}" style="width:70px;height:38px;padding:2px"></div>
     <div style="flex:1;max-width:260px"><label>الوضوح: <span id="wm_av">${a}٪</span></label><input type="range" name="wm_alpha" min="0.05" max="1" step="0.05" value="${esc(v.wm_alpha)}"></div></div>
    <div id="wm_prev" style="position:relative;height:110px;border-radius:10px;background:#1d2430;overflow:hidden;margin-top:8px">${Array.from({ length: 6 }, (_, i) =>
      `<span style="position:absolute;left:${(i % 3) * 33 + 4}%;top:${Math.floor(i / 3) * 50 + 14}%;transform:rotate(-18deg);font:600 14px sans-serif;color:${esc(v.wm_color)};opacity:${esc(v.wm_alpha)}" dir="ltr">Student Name · 5555 1234</span>`).join('')}</div></div>
   <div class="card"><div><b>الدفع على الموقع</b></div><label>اسم فوري</label><input name="fawran_alias" dir="ltr" value="${esc(v.fawran_alias || '')}">
    <div class="row" style="gap:8px"><div><label>سعر الموضوع</label><input name="price_lesson" type="number" min="0" value="${esc(v.price_lesson ?? '')}"></div><div><label>الاشتراك الشهري</label><input name="price_monthly" type="number" min="0" value="${esc(v.price_monthly ?? '')}"></div><div><label>المادة كاملة</label><input name="price_course" type="number" min="0" value="${esc(v.price_course ?? '')}"></div></div>
    <label>تعليمات الدفع بالعربية</label><textarea name="instructions_ar">${esc(v.instructions_ar || '')}</textarea>
    <label>تعليمات الدفع بالإنجليزية</label><textarea name="instructions_en" dir="ltr">${esc(v.instructions_en || '')}</textarea></div>
   <div class="acts"><button class="btn">حفظ الإعدادات</button></div></form>`;
}
document.addEventListener('input', e => {
  const f = e.target.form; if (!f || f.id !== 'setf') return;
  if (e.target.name === 'wm_color' || e.target.name === 'wm_alpha') {
    $('#wm_av').textContent = Math.round(+f.wm_alpha.value * 100) + '٪';
    for (const s of $('#wm_prev').children) { s.style.color = f.wm_color.value; s.style.opacity = f.wm_alpha.value; }
  }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'setf') return; e.preventDefault();
  const vals = Object.fromEntries([...new FormData(e.target)].filter(([k, x]) => x !== '' || k === 'whatsapp_number' || k.startsWith('instructions')));
  try { S.setD = await cRpc('settings_save', { p_values: vals }); render(); toast('حُفظت الإعدادات.'); } catch (x) { toast(x.message); }
});

// ---------------------------------------------------------------- الربط بالتنقل و«المزيد»
const accViewS = accView;
accView = function () {
  if (!S.bstu && (S.accTab === 'support' || S.accTab === 'settings')) {
    return `<h2>المزيد</h2><div class="acts" style="margin:0 0 12px">${SUBS.more.map(([k, t]) => `<button class="btn ${S.accTab === k ? '' : 'ghost'} sm" data-a="acctab" data-v="${k}">${t}</button>`).join('')}</div>`
      + (S.accTab === 'support' ? accSupport() : accSettings());
  }
  return accViewS();
};
const accMoreS = accMore;
accMore = function () {
  const c = S.supD?.counts;
  if (!S.supD && !S.supBusy) supLoad();
  return accMoreS().replace(/<div class="card"><b>الدعم والأجهزة ومحتوى التطبيق الحالي<\/b>[\s\S]*?<\/div><\/div>/, `<div class="card"><b>الدعم</b><div class="mut">${c ? `${esc(arCount(c.open, 'تذكرة مفتوحة', 'تذكرتان مفتوحتان', 'تذاكر مفتوحة', 'تذكرة مفتوحة', true))}` : ''}</div>
     <div class="acts"><button class="btn ghost sm" data-a="acctab" data-v="support">فتح الدعم</button><button class="btn ghost sm" data-a="acctab" data-v="settings">الإعدادات</button></div></div>
   <div class="card"><b>الأجهزة</b><div class="mut">الأجهزة والتجميد ما زالت في لوحة madareng.net إلى أن ينتقل دخول الطلاب إلى هنا.</div>
     <div class="acts"><a class="btn ghost sm" href="https://madareng.net/admin" target="_blank" rel="noopener">فتح لوحة madareng.net</a></div></div>`);
};
Object.assign(A, {
  supf(v) { S.supF = v || null; S.supD = null; render(); },
  supopen(id) { return bTry(async () => { S.supT = await cRpc('support_ticket', { p_id: id }); render(); window.scrollTo(0, 0); }); },
  supback() { S.supT = null; render(); },
  async supst(v) { try { await cRpc('support_status', { p_ticket: S.supT.ticket.id, p_status: v }); S.supT = await cRpc('support_ticket', { p_id: S.supT.ticket.id }); S.supD = null; render(); toast(v === 'resolved' ? 'حُددت كمحلولة.' : 'أُعيد فتحها.'); } catch (e) { toast(e.message); } },
});
const acctabS = A.acctab;
A.acctab = function (v) { if (v !== 'support') S.supT = null; if (v === 'support') S.supD = null; return acctabS.call(this, v); };
Object.assign(LEDGER_ERR, { bad_phone: 'رقم الهاتف غير صحيح.', bad_color: 'اللون غير صحيح.', bad_alpha: 'الوضوح بين 5٪ و100٪.', bad_alias: 'اسم فوري غير صحيح.',
  bad_amount: 'المبلغ غير صحيح.', bad_text: 'النص طويل جدًا.', bad_settings: 'إعداد غير معروف.', bad_body: 'اكتب الرد.', bad_status: 'حالة غير صحيحة.' });
