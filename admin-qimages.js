// استيراد أسئلة بالصور (INBOX بند 15، TASK_question_images.md، migration 013).
// zip فيه questions.json + images/…، أو ملف JSON، أو لصق JSON (زي الأول، من غير صور).
// السؤال: "image": {"path": "images/ch1-q3.png", "alt": "…"} و"explain_image" بنفس الشكل.
// الصورة: png/jpg/jpeg/webp، حدها 2 MB، والمفتاح files/<sha256>.<ext> على R2 (file-upload-url). بيترفع الجديد بس.
// بيستخدم من admin.html: S وA وsb وformModal وload وrender وtoast وarCount، ومن admin-import.js: impSha256 وimpJunk وIMP_EXT_MIME.

const QI_MAX = 2 * 1024 * 1024;
const QI_EXT = ['png', 'jpg', 'jpeg', 'webp'];

// قراءة المصدر: {qs, images: path → blob}
async function qiRead(file, text) {
  const images = {};
  let src = (text || '').trim();
  if (file && file.size) {
    if (/\.zip$/i.test(file.name)) {
      if (!window.MadarImportLibs) throw new Error('تعذّر تحميل مكتبات الاستيراد (vendor/import-libs.js).');
      const zip = await window.MadarImportLibs.JSZip.loadAsync(file);
      const qj = zip.file('questions.json');
      if (!qj) throw new Error('ملف questions.json غير موجود في جذر الـ zip.');
      src = await qj.async('string');
      for (const e of Object.values(zip.files)) {
        if (!e.dir && !impJunk(e.name) && e.name.startsWith('images/')) images[e.name] = await e.async('blob');
      }
    } else if (/\.json$/i.test(file.name)) {
      src = await file.text();
    } else {
      throw new Error('يُرجى اختيار ملف zip أو JSON.');
    }
  }
  if (!src) throw new Error('يُرجى اختيار ملف أو لصق JSON الأسئلة.');
  let d; try { d = JSON.parse(src); } catch (e) { throw new Error('JSON غير صحيح'); }
  const qs = Array.isArray(d) ? d : d.questions;
  if (!Array.isArray(qs) || !qs.length) throw new Error('لا توجد أسئلة');
  return { qs, images };
}

// صورة واحدة من السؤال ← {key, alt, blob, sha, ext} أو null؛ أي مشكلة = خطأ برقم السؤال
async function qiImage(img, images, n, what) {
  if (img == null) return null;
  const path = typeof img === 'string' ? img : img.path;
  const alt = typeof img === 'object' && img.alt != null ? String(img.alt).trim().slice(0, 500) : null;
  if (typeof path !== 'string' || !path) throw new Error(`${what} غير صحيحة في السؤال رقم ${n}`);
  const blob = images[path];
  if (!blob) throw new Error(`${what} في السؤال رقم ${n} غير موجودة في الـ zip: ${path}`);
  const ext = path.split('.').pop().toLowerCase();
  if (!QI_EXT.includes(ext)) throw new Error(`${what} في السؤال رقم ${n} يجب أن تكون PNG أو JPG أو WebP`);
  if (blob.size > QI_MAX) throw new Error(`${what} في السؤال رقم ${n} أكبر من 2 MB`);
  const sha = await impSha256(blob);
  return { key: `files/${sha}.${ext}`, alt: alt || null, blob, sha, ext };
}

// المفاتيح اللي مستخدمة قبل كده (يعني مرفوعة على R2) ← مش محتاجة رفع
async function qiKnown(keys) {
  if (!keys.length) return new Set();
  const [a, b, c] = await Promise.all([
    sb.from('quiz_questions').select('image_key').in('image_key', keys),
    sb.from('quiz_questions').select('explain_image_key').in('explain_image_key', keys),
    sb.from('lesson_files').select('r2_key').in('r2_key', keys)]);
  for (const r of [a, b, c]) if (r.error) throw new Error(r.error.message);
  return new Set([...a.data.map(x => x.image_key), ...b.data.map(x => x.explain_image_key), ...c.data.map(x => x.r2_key)]);
}

async function qiUpload(im) {
  const ct = IMP_EXT_MIME[im.ext];
  const res = await sb.functions.invoke('file-upload-url', { body: { r2_key: im.key, sha256: im.sha, size_bytes: im.blob.size, content_type: ct } });
  if (res.error || !res.data || !res.data.url) throw new Error('تعذّر تجهيز رفع الصورة' + (res.error ? ': ' + (res.error.message || '') : ''));
  const put = await fetch(res.data.url, { method: 'PUT', body: im.blob, headers: { 'Content-Type': ct } });
  if (!put.ok) throw new Error('فشل رفع الصورة (' + put.status + ')');
}

Object.assign(A, {
  importquiz(id) {
    formModal('استيراد أسئلة', [
      { k: 'file', l: 'ملف zip (questions.json + images/) أو JSON', t: 'file', a: '.zip,.json,application/zip,application/json' },
      { k: 'json', l: 'أو لصق JSON الأسئلة (من غير صور)', ta: 1,
        p: '{"questions":[{"q":"Question (English)","options":["A","B","C","D"],"answer":1,"explain":"Explanation","explain_ar":"الشرح بالعربية","image":{"path":"images/q1.png","alt":"Figure"}}]}' }],
    'استيراد', async v => {
      const { qs, images } = await qiRead(v.file, v.json);
      const base = (await ok(sb.from('quiz_questions').select('id').eq('quiz_id', id))).length;
      const ups = {};
      const rows = [];
      for (let i = 0; i < qs.length; i++) {
        const x = qs[i];
        const body = String(x.q || x.question || x.question_text || '').trim(); let opts = x.options, ans = x.answer;
        // المحتوى إنجليزي (مراجعة 4): صح وغلط = True/False
        if (x.type === 'tf' || typeof ans === 'boolean' || ans === 'true' || ans === 'false') { opts = ['True', 'False']; ans = (ans === true || ans === 'true') ? 0 : 1; }
        if (!body || !Array.isArray(opts) || opts.length < 2 || opts.length > 6 || !Number.isInteger(ans) || ans < 0 || ans >= opts.length) throw new Error('سؤال غير صحيح رقم ' + (i + 1));
        const qi = await qiImage(x.image, images, i + 1, 'صورة السؤال');
        const ei = await qiImage(x.explain_image, images, i + 1, 'صورة الشرح');
        for (const im of [qi, ei]) if (im) ups[im.key] = im;
        rows.push({ quiz_id: id, question_order: base + i, question_text: body, options: opts.map(String), correct_option: ans, explanation: x.explain || x.explanation || null,
          // الأعمدة الجديدة (008 و013) بتتبعت بس لو موجودة، عشان الإنتاج قبلها ما يرفضش العمود
          ...((x.explain_ar || x.explanation_ar) ? { explanation_ar: x.explain_ar || x.explanation_ar } : {}),
          ...(qi ? { image_key: qi.key, image_alt: qi.alt } : {}),
          ...(ei ? { explain_image_key: ei.key, explain_image_alt: ei.alt } : {}),
          points: (Number.isInteger(x.points) && x.points > 0) ? x.points : 1 });
      }
      const known = await qiKnown(Object.keys(ups));
      const todo = Object.values(ups).filter(im => !known.has(im.key));
      for (let i = 0; i < todo.length; i++) {
        toast(`جارٍ رفع الصور (${i + 1}/${todo.length})…`);
        await qiUpload(todo[i]);
      }
      // كل الصفوف بنفس المفاتيح (PostgREST بيطلب نفس الأعمدة في الإدخال الجماعي)
      const cols = ['image_key', 'image_alt', 'explain_image_key', 'explain_image_alt'].filter(c => rows.some(r => c in r));
      for (const r of rows) for (const c of cols) if (!(c in r)) r[c] = null;
      await ok(sb.from('quiz_questions').insert(rows)); await load(); render();
      const nImg = Object.keys(ups).length;
      toast('تم استيراد ' + arCount(rows.length, 'سؤال', 'سؤالين', 'أسئلة', 'سؤالًا') +
        (nImg ? ' و' + arCount(nImg, 'صورة', 'صورتين', 'صور', 'صورة') + ' (رُفع منها ' + todo.length + ')' : ''));
    });
  },
});
