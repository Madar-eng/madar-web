// تسجيلات المجموعات (Migration 015): الفيديو لمجموعته بس، مربوط بحصة أو متسجّل لوحده.
// جزء من «المجموعات» و«آخر الحصص» (admin-billing.js). من غير 015 الأزرار دي مش بتظهر.
// الفيديو نفسه بيترفع على VdoCipher (أو YouTube في التجربة)، وهنا بيتحط الكود بس. الحفظ ما بيغيّرش أي حساب.

Object.assign(LEDGER_ERR, {
  group_needs_course: 'يُرجى اختيار مادة المجموعة أولًا من «تعديل المجموعة».', bad_video: 'كود الفيديو أو الرابط غير صحيح.',
  session_has_video: 'لهذه الحصة تسجيل بالفعل.', session_group_mismatch: 'الحصة ليست لهذه المجموعة.',
  group_fixed: 'لا يمكن نقل التسجيل إلى مجموعة أخرى.', group_not_found: 'المجموعة غير موجودة.', bad_duration: 'مدة الفيديو غير صحيحة.',
});

// عمود group_id مش موجود قبل 015 = الميزة مقفولة
async function loadGroupVideos() {
  const r = await sb.from('lessons').select('id,group_id').not('group_id', 'is', null);
  S.gvOn = !r.error; S.gvIds = new Set((r.data || []).map(x => x.id));
}
const isGroupVideo = id => !!S.gvIds?.has(id);
const gvBtn = gid => S.gvOn ? `<button class="btn ghost sm" data-a="gvlist" data-v="${gid}">التسجيلات</button>` : '';
const gvSessionBtn = x => S.gvOn ? `<button class="btn ghost sm" data-a="gvsession" data-v="${x.id}">${x.lesson_id ? 'الفيديو ✓' : 'إضافة الفيديو'}</button>` : '';

async function gvOpen(gid) {
  S.gv = await ok(sb.rpc('admin_group_videos', { p_group: gid }));
  const g = S.gv, u = g.unlinked;
  openModal(`<h3 style="margin-top:0">تسجيلات <bdi>${esc(g.title)}</bdi></h3>
   <div class="mut">يشاهدها أعضاء المجموعة الحاليون فقط (${studAr(g.members)}).${g.is_active ? '' : ' <span class="pending">المجموعة متوقفة، والتسجيلات مقفلة.</span>'}</div>
   ${!g.course ? '<div class="pending" style="margin-top:8px">لم تُحدَّد مادة لهذه المجموعة. يُرجى اختيارها من «تعديل المجموعة» قبل إضافة تسجيل.</div>'
    : !g.course.is_published ? `<div class="pending" style="margin-top:8px">المادة <bdi>${esc(g.course.title_en)}</bdi> مخفية، ولن يظهر التسجيل في التطبيق قبل نشرها.</div>` : ''}
   ${u.length ? `<div class="pending" style="margin-top:8px">بلا حساب مرتبط في التطبيق، ولن يشاهدوا التسجيلات: ${u.map(n => `<bdi>${esc(n)}</bdi>`).join('، ')}</div>` : ''}
   ${g.videos.map(v => `<div class="row" style="border-bottom:1px solid var(--line);padding:8px 0;align-items:center"><div><b><bdi>${esc(v.title)}</bdi></b>
     <div class="mut">${dayOf(v.recorded_on)} · ${v.session_id ? 'مرتبط بحصة' : 'بلا حصة'}${v.session_cancelled ? ' <span class="pending">(أُلغيت الحصة)</span>' : ''}${v.is_published ? '' : ' · <span class="pending">مخفي</span>'}</div></div>
     <button class="btn ghost sm" data-a="gvedit" data-v="${v.id}">تعديل</button></div>`).join('') || '<div class="mut" style="margin-top:12px">لا توجد تسجيلات بعد.</div>'}
   <div class="acts">${g.course ? '<button class="btn" data-a="gvadd">إضافة تسجيل</button>' : ''}<button class="btn ghost" data-a="close">تم</button></div>`);
}

function gvForm(v, sid) {
  const g = S.gv, id = v?.id || crypto.randomUUID();   // ثابت طول ما النموذج مفتوح: إعادة المحاولة = نفس التسجيل
  const ses = [['', 'بلا حصة (فيديو مسجَّل منفردًا)'], ...(v?.session_id ? [[v.session_id, dayOf(v.recorded_on) + ' (الحالية)']] : []),
    ...g.sessions.map(s => [s.id, `${dayOf(s.date)} · ${hoursAr(Number(s.hours))}${s.recorded_only ? ' · فيديو فقط' : ''}`])];
  formModal(`${v ? 'تعديل تسجيل' : 'إضافة تسجيل'} · <bdi>${esc(g.title)}</bdi>`, [
    { k: 'session', l: 'الحصة', o: ses, d: sid || v?.session_id || '' },
    { k: 'date', l: 'تاريخ التسجيل (إذا كان بلا حصة)', t: 'date', d: v?.recorded_on || bToday() },
    { k: 'src', l: 'مصدر الفيديو', o: SRC, d: v?.source || 'vdocipher' },
    { k: 'vid', l: v ? 'كود الفيديو أو الرابط (اتركه فارغًا للإبقاء على الفيديو الحالي)' : 'كود VdoCipher أو رابط YouTube', r: !v },
    { k: 'title', l: 'العنوان بالإنجليزية (اختياري)', d: v?.title || '' },
    { k: 'pub', l: 'الحالة', o: [['1', 'منشور لأعضاء المجموعة'], ['0', 'مخفي']], d: v && !v.is_published ? '0' : '1' }],
  'حفظ', async f => {
    const raw = f.vid.trim();
    if (!raw && v && f.src !== v.source) throw new Error('يُرجى إدخال كود الفيديو من المصدر الجديد.');
    const vid = !raw ? null : f.src === 'youtube' ? ytId(raw) : raw;
    if (raw && !vid) throw new Error('رابط يوتيوب غير صحيح');
    if (vid && !ytPaidOk(f)) throw new Error('لم يُحفظ التسجيل.');
    const r = await sb.rpc('admin_save_group_video', { p_id: id, p_group: g.group_id, p_source: vid ? f.src : null, p_video: vid,
      p_session: f.session || null, p_recorded_on: f.session ? null : f.date || null, p_title: f.title.trim() || null, p_seconds: null, p_published: f.pub === '1' });
    if (r.error) throw new Error(/fetch|network|load failed/i.test(r.error.message || '') ? 'لم يتأكد الحفظ. اضغط «حفظ» مرة أخرى، ولن يتكرر.' : lerr(r.error.message));
    toast(f.pub === '1' ? 'حُفظ التسجيل، وهو متاح لأعضاء المجموعة.' : 'حُفظ التسجيل مخفيًا.');
    setTimeout(async () => { try { await load(); render(); await gvOpen(g.group_id); } catch (e) { toast(lerr(e.message)); } });   // بعد ما النموذج يقفل
  });
}
const gvTry = async f => { try { await f(); } catch (e) { toast(lerr(e.message)); } };

Object.assign(A, {
  gvlist(gid) { return gvTry(() => gvOpen(gid)); },
  gvadd() { gvForm(); },
  gvedit(id) { gvForm(S.gv.videos.find(v => v.id === id)); },
  // من «آخر الحصص»: الحصة متحددة جاهزة
  gvsession(sid) {
    return gvTry(async () => {
      const x = S.bSessions.find(s => s.id === sid);
      await gvOpen(x.group_id);
      const v = S.gv.videos.find(y => y.session_id === sid);
      if (v) gvForm(v); else if (S.gv.course) gvForm(null, sid);
    });
  },
});
