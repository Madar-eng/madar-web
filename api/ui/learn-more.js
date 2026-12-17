// صفحة الطالب (الجزء التاني): المحتوى والملفات والفيديو جوه كل مادة، وكويزات التطبيق، والدعم (رد الأدمن بيوصل هنا).
// بيتحمّل بعد learn.js وبيلفّ home وcourse. الواجهة إنجليزي والعربي فصحى، والمحتوى (العناوين) إنجليزي دايمًا (قرار 10 ديسمبر).
'use strict';
Object.assign(T.en, {
  navCourses: 'My courses', navSupport: 'Support', minShort: 'min', videoW: 'Video', filesN: n => enCount(n, 'file'), topicsN: n => enCount(n, 'topic'), best: 'Best', notTaken: 'Not taken yet', content: 'Content', loading: 'Loading…', noContent: 'No content in this course yet.',
  files: 'Files', recordings: 'Your group recordings', watch: 'Watch', pdf: 'PDF', close: 'Close', videoNA: 'This video is not available yet.',
  quizzes: 'Quizzes', start: 'Start', retake: 'Try again', bestOf: (b, n) => `Best ${b} · ${n} attempt${n === 1 ? '' : 's'}`, questionsN: n => enCount(n, 'question'),
  minutes: n => `${n} min`, submit: 'Submit answers', back: 'Back', unanswered: n => `${enCount(n, 'question')} not answered. Submit anyway?`,
  yourScore: 'Your score', correctAns: 'Correct answer', yourAns: 'Your answer', none: 'No answer', trueW: 'True', falseW: 'False', why: 'Explanation', numHint: 'Your answer (number)', within: p => `Accepted within ±${p}%`, textHint: 'Write your answer', model: 'Model answer', selfQ: 'Compare with the model answer. Was yours correct?', selfYes: 'Yes, correct', selfNo: 'No', selfDone: v => v ? 'You marked it correct.' : 'You marked it incorrect.',
  support: 'Support', newTicket: 'New request', category: 'Topic', subject: 'Subject', message: 'Message', send: 'Send', reply: 'Reply',
  noTickets: 'No requests yet. Write to us if something is not working.', staff: 'Madar support', you: 'You', newReply: 'New reply',
  status: { open: 'Open', in_progress: 'In progress', resolved: 'Resolved' },
  cats: { login: 'Sign-in', subscription: 'Subscription', device: 'Device', video: 'Video', pdf: 'Files', exam: 'Quizzes', account: 'Account', other: 'Other' },
  catsApp: { technical: 'Technical issue', content: 'Content' },
});
Object.assign(T.en.errors, { bad_subject: 'The subject should be 3 to 120 characters.', bad_body: 'Write a message (up to 3000 characters).', too_many_open: 'You have 3 open requests. Wait for a reply first.', too_many: 'Too many messages today. Try again tomorrow.', not_found: 'Not available.', video_unavailable: 'This video is not available yet.',
  device_limit: 'Your account has reached its device limit. Contact support to remove an old device.', device_not_allowed: 'This device is not registered. Reload the page and try again.',
  device_restricted: 'Videos cannot play on this device for security reasons. Contact support.', concurrent_session: 'A video is playing on another device. Stop it there, then try again.',
  view_limit: 'You have used all the views for this topic. You can ask to reopen it.', expired: 'This video is no longer available to you. You can ask to reopen it.',
  update_required: 'Please update the app to the latest version.', account_frozen: 'This course is paused on your account.', bad_device: 'This device could not be registered.' });
Object.assign(T.en, { reopen: 'Ask to reopen', reopenSent: 'Request sent. You can watch again once it is approved.', stopped: 'Playback stopped.',
  stop: { device_revoked: 'This device was removed from your account.', expired_session: 'The session timed out. Open the video again.', no_access: 'This video is no longer available.',
    account_frozen: 'This course is paused on your account.', device_restricted: 'Videos cannot play on this device for security reasons.', ended: 'The video was stopped, possibly because it was opened on another device.' } });
Object.assign(T.ar, {
  navCourses: 'موادي', navSupport: 'الدعم', minShort: 'دقيقة', videoW: 'فيديو', filesN: n => arCount(n, 'ملف', 'ملفان', 'ملفات', 'ملفًا'), topicsN: n => arCount(n, 'موضوع', 'موضوعان', 'مواضيع', 'موضوعًا'), best: 'الأفضل', notTaken: 'لم يُحَلّ بعد', content: 'المحتوى', loading: 'جارٍ التحميل…', noContent: 'لا يوجد محتوى في هذه المادة بعد.',
  files: 'الملفات', recordings: 'تسجيلات مجموعتك', watch: 'مشاهدة', pdf: 'PDF', close: 'إغلاق', videoNA: 'هذا الفيديو غير متاح بعد.',
  quizzes: 'الاختبارات', start: 'ابدأ', retake: 'أعد المحاولة', bestOf: (b, n) => `الأفضل ${b} · ${arCount(n, 'محاولة', 'محاولتان', 'محاولات', 'محاولة', true)}`,
  questionsN: n => arCount(n, 'سؤال', 'سؤالان', 'أسئلة', 'سؤالًا'), minutes: n => arCount(n, 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة', true),
  submit: 'إرسال الإجابات', back: 'رجوع', unanswered: n => `${arCount(n, 'سؤال', 'سؤالان', 'أسئلة', 'سؤالًا')} بلا إجابة. هل تريد الإرسال؟`,
  yourScore: 'نتيجتك', correctAns: 'الإجابة الصحيحة', yourAns: 'إجابتك', none: 'بلا إجابة', trueW: 'صح', falseW: 'خطأ', why: 'الشرح', numHint: 'إجابتك (رقم)', within: p => `تُقبل الإجابة في حدود ±${p}٪`, textHint: 'اكتب إجابتك', model: 'الإجابة النموذجية', selfQ: 'قارن إجابتك بالإجابة النموذجية. هل كانت صحيحة؟', selfYes: 'نعم، صحيحة', selfNo: 'لا', selfDone: v => v ? 'قيّمت إجابتك بأنها صحيحة.' : 'قيّمت إجابتك بأنها غير صحيحة.',
  support: 'الدعم', newTicket: 'طلب جديد', category: 'الموضوع', subject: 'العنوان', message: 'الرسالة', send: 'إرسال', reply: 'رد',
  noTickets: 'لا توجد طلبات بعد. راسلنا إذا واجهتك مشكلة.', staff: 'دعم مدار', you: 'أنت', newReply: 'رد جديد',
  status: { open: 'مفتوح', in_progress: 'قيد المتابعة', resolved: 'محلول' },
  cats: { login: 'تسجيل الدخول', subscription: 'الاشتراك', device: 'الجهاز', video: 'الفيديو', pdf: 'الملفات', exam: 'الاختبارات', account: 'الحساب', other: 'أخرى' },
  catsApp: { technical: 'مشكلة تقنية', content: 'المحتوى' },
});
Object.assign(T.ar.errors, { bad_subject: 'يجب أن يكون العنوان بين 3 و120 حرفًا.', bad_body: 'يُرجى كتابة الرسالة (حتى 3000 حرف).', too_many_open: 'لديك ثلاثة طلبات مفتوحة. يُرجى انتظار الرد أولًا.', too_many: 'رسائل كثيرة اليوم. يُرجى المحاولة غدًا.', not_found: 'غير متاح.', video_unavailable: 'هذا الفيديو غير متاح بعد.',
  device_limit: 'بلغ حسابك الحد الأقصى من الأجهزة. يُرجى التواصل مع الدعم لإيقاف جهاز قديم.', device_not_allowed: 'هذا الجهاز غير مسجّل. يُرجى إعادة تحميل الصفحة والمحاولة مجددًا.',
  device_restricted: 'لا يمكن تشغيل الفيديو على هذا الجهاز لأسباب أمنية. يُرجى التواصل مع الدعم.', concurrent_session: 'يوجد فيديو قيد التشغيل على جهاز آخر. يُرجى إيقافه هناك ثم المحاولة مجددًا.',
  view_limit: 'استُنفدت مرات المشاهدة المتاحة لهذا الموضوع. يمكنك طلب إعادة فتحه.', expired: 'انتهت مدة إتاحة هذا الفيديو. يمكنك طلب إعادة فتحه.',
  update_required: 'يُرجى تحديث التطبيق إلى أحدث إصدار.', account_frozen: 'هذه المادة موقوفة مؤقتًا في حسابك.', bad_device: 'تعذّر تسجيل هذا الجهاز.' });
Object.assign(T.ar, { reopen: 'طلب إعادة الفتح', reopenSent: 'أُرسل الطلب. يمكنك المشاهدة مجددًا بعد الموافقة عليه.', stopped: 'توقّف التشغيل.',
  stop: { device_revoked: 'أُزيل هذا الجهاز من حسابك.', expired_session: 'انتهت الجلسة. يُرجى فتح الفيديو مجددًا.', no_access: 'هذا الفيديو لم يعد متاحًا.',
    account_frozen: 'هذه المادة موقوفة مؤقتًا في حسابك.', device_restricted: 'لا يمكن تشغيل الفيديو على هذا الجهاز لأسباب أمنية.', ended: 'توقّف الفيديو، وربما فُتح على جهاز آخر.' } });
Object.assign(S, { page: 'courses', cc: {}, quiz: null, tickets: null, ticket: null, newT: false, video: null });
const getJ = p => api(p);
const sizeText = b => b ? (b > 1048576 ? num(b / 1048576, 1) + ' MB' : num(Math.max(1, b / 1024)) + ' KB') : '';
const fileLink = f => `<button class="btn" data-a="pdf" data-v="${esc(f.id)}" data-t="${esc(f.title)}">📄 <bdi>${esc(f.title)}</bdi> <span class="muted" dir="ltr">${esc(sizeText(f.size))}</span></button>`;
// الـ PDF بيتفتح هنا (pdf.js) والعلامة المائية (الاسم والرقم) بتترسم على كل صفحة نفسها، ومفيش رابط تنزيل
let pdfLib = null;
async function openPdf(id, title) {
  const x = t(), box = document.createElement('div');
  document.querySelectorAll('.modal').forEach(m => m.remove());
  box.className = 'modal pdfm';
  box.innerHTML = `<div class="mbox pdfbox"><div class="pdfbar"><b><bdi>${esc(title)}</bdi></b><button data-a="vclose">${esc(x.close)}</button></div><div class="pdfpages"><p class="muted">${esc(x.loading)}</p></div></div>`;
  document.body.appendChild(box);
  const pages = box.querySelector('.pdfpages');
  const fail = code => { pages.innerHTML = `<p>${esc(errText(code))}</p>`; };
  try {
    if (!bound) { const b = await api('device', { device_id: deviceId(), name: devName() }); if (b.error) return fail(b.error); bound = true; }
    const r = await fetch(`${BASE}/api/files/${encodeURIComponent(id)}`, { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) { const e = await r.json().catch(() => ({})); if (e.error === 'device_not_allowed') bound = false; return fail(e.error || 'generic'); }
    const wm = decodeURIComponent(r.headers.get('x-madar-wm') || '');
    const data = new Uint8Array(await r.arrayBuffer());
    if (!pdfLib) { pdfLib = await import(`${BASE}/pdf.min.mjs`); pdfLib.GlobalWorkerOptions.workerSrc = `${BASE}/pdf.worker.min.mjs`; }
    const doc = await pdfLib.getDocument({ data, isEvalSupported: false, disableFontFace: false }).promise;
    pages.innerHTML = '';
    for (let n = 1; n <= doc.numPages; n++) {
      if (!box.isConnected) return;
      const page = await doc.getPage(n);
      const w = Math.min(pages.clientWidth - 4 || 800, 1000), v1 = page.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 2), vp = page.getViewport({ scale: (w / v1.width) * dpr });
      const c = document.createElement('canvas');
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); c.style.width = w + 'px';
      c.addEventListener('contextmenu', e => e.preventDefault());
      pages.appendChild(c);
      const ctx = c.getContext('2d');
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      stampWm(ctx, c.width, c.height, wm, dpr);
    }
  } catch (e) { console.error(e); fail('generic'); }
}
const ltrNum = s => String(s || '').replace(/\+?\d[\d ]{5,}/g, m => '\u2066' + m + '\u2069');
function stampWm(ctx, W, H, text, dpr) {
  if (!text) return;
  text = ltrNum(text);
  // زي التطبيق: سطر فوق وسطر تحت في كل صفحة
  ctx.save();
  ctx.font = `600 ${Math.round(12 * dpr)}px system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const m = 16 * dpr, tw = ctx.measureText(text).width + 16 * dpr, th = 20 * dpr;
  for (const y of [m, H - m]) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2, y - th / 2, tw, th, th / 2); ctx.fill();
    ctx.fillStyle = 'rgba(190, 20, 20, 0.9)';
    ctx.fillText(text, W / 2, y);
  }
  ctx.restore();
}


// ---------------------------------------------------------------- التنقل: موادي / الدعم
const homeBase = home;
home = function () {
  const x = t();
  if (S.quiz) return quizView();
  const unread = (S.tickets || []).reduce((n, k) => n + (k.unread || 0), 0);
  const nav = `<div class="tabs" role="tablist" style="margin-top:0">
    <button role="tab" aria-selected="${S.page === 'courses'}" data-a="page" data-v="courses">${esc(x.navCourses)}</button>
    <button role="tab" aria-selected="${S.page === 'support'}" data-a="page" data-v="support">${esc(x.navSupport)}${unread ? ` <span class="badge">${num(unread)}</span>` : ''}</button></div>`;
  if (S.page === 'support') { if (!S.tickets) loadTickets(); return nav + supportView(); }
  if (!S.tickets) loadTickets();
  // المتصفح جهاز: بيتسجّل أول ما الطالب يدخل، والمحتوى ما بيظهرش من غيره (الدعم شغال)
  const who = S.me?.student?.email;
  if (S.devFor !== who) { S.devFor = who; S.dev = null; bindDevice(); }
  if (S.dev === null) return nav + `<div class="card muted">${esc(x.loading)}</div>`;
  if (S.dev !== 'ok') return nav + `<div class="card"><p class="err" role="alert">${esc(errText(S.dev))}</p><button data-a="page" data-v="support">${esc(x.navSupport)}</button></div>`;
  return nav + homeBase();
};

// ---------------------------------------------------------------- المحتوى جوه كل مادة
// الترتيب: رأس المادة ← المحتوى ← الاختبارات ← التقدّم (اللي الطالب بيستخدمه أكتر فوق)
course = function (c) {
  const x = t();
  let h = courseHead(c);
  const d = S.cc[c.id];
  if (d === undefined) { S.cc[c.id] = null; getJ('courses/' + c.id).then(r => { S.cc[c.id] = r.data || { missing: true, frozen: r.error === 'account_frozen', err: r.error }; render(); }); }
  if (!d) return h + `<div class="card muted">${esc(x.loading)}</div>` + courseStats(c);
  if (d.missing) return h + (d.frozen ? `<div class="card muted">${esc(errText('account_frozen'))}</div>`
    : /^device_/.test(d.err || '') ? `<div class="card"><p class="err" role="alert">${esc(errText(d.err))}</p></div>` : '') + courseStats(c);
  // الفصول والمواضيع والملفات
  const mins = s => s ? ` · ${num(Math.round(s / 60))} ${esc(x.minShort)}` : '';
  const topic = tp => `<div class="topic"><span class="ti${tp.video ? '' : ' doc'}" aria-hidden="true">${tp.video ? '▶' : '📄'}</span>
    <div class="tt"><b dir="ltr" style="text-align:start"><bdi>${esc(tp.title)}</bdi></b><span class="muted">${tp.video ? esc(x.videoW) : ''}${tp.video && tp.files.length ? ' · ' : ''}${tp.files.length ? esc(x.filesN(tp.files.length)) : ''}${mins(tp.duration_seconds)}</span></div>
    <div class="acts">${tp.video ? `<button class="pri sm" data-a="watch" data-v="${esc(tp.id)}">▶ ${esc(x.watch)}</button>` : ''}${tp.files.map(fileLink).join('')}</div></div>`;
  const chs = d.chapters.filter(h2 => h2.topics.length || h2.files.length);
  h += `<div class="sec"><h2>${esc(x.content)}</h2></div>`;
  if (!chs.length && !d.course_files.length && !d.recordings.length) h += `<div class="card empty">${esc(x.noContent)}</div>`;
  else {
    if (d.course_files.length) h += `<div class="acts" style="margin-bottom:10px">${d.course_files.map(fileLink).join('')}</div>`;
    h += chs.map((ch, i) => `<details class="ch" ${i === 0 ? 'open' : ''}><summary><span class="num" aria-hidden="true">📘</span><span style="min-width:0;flex:1"><span dir="ltr" style="display:block;text-align:start"><bdi>${esc(ch.title)}</bdi></span>
      <span class="meta">${esc(x.topicsN(ch.topics.length))}</span></span></summary>
      ${ch.files.length ? `<div class="acts chfiles">${ch.files.map(fileLink).join('')}</div>` : ''}${ch.topics.map(topic).join('')}</details>`).join('');
    if (d.recordings.length) h += `<details class="ch"><summary><span class="num">🎥</span>${esc(x.recordings)}</summary>${d.recordings.map(topic).join('')}</details>`;
  }
  // اختبارات التطبيق
  if (d.quizzes.length) {
    const tone = p => p == null ? '' : p >= 75 ? 'good' : p >= 50 ? 'warn' : 'bad';
    h += `<div class="sec"><h2>${esc(x.quizzes)}</h2></div><div class="qgrid">${d.quizzes.map(z => `<div class="qcard">
      <b dir="ltr" style="text-align:start"><bdi>${esc(z.title)}</bdi></b>
      <span class="muted">${esc(x.questionsN(z.questions))}${z.time_limit_minutes ? ' · ' + esc(x.minutes(z.time_limit_minutes)) : ''}</span>
      <div class="foot">${z.attempts ? `<span class="pill ${tone(z.best_percent)}">${esc(x.best)} ${pctText(z.best_percent)}</span>` : `<span class="pill">${esc(x.notTaken)}</span>`}
      <button class="${z.attempts ? '' : 'pri'} sm" data-a="qstart" data-v="${esc(z.id)}">${esc(z.attempts ? x.retake : x.start)}</button></div></div>`).join('')}</div>`;
  }
  return h + courseStats(c);
};

// ---------------------------------------------------------------- الفيديو: نافذة فوق الصفحة، والعلامة المائية فوق المشغّل
// المتصفح جهاز زي التطبيق: معرّف ثابت في localStorage، وبيتسجّل قبل أول فيديو (جهازين بس لكل طالب)
function deviceId() {
  let d = localStorage.getItem('madar_dev');
  if (!/^web-[0-9a-f]{24}$/.test(d || '')) { d = 'web-' + [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('madar_dev', d); }
  return d;
}
const devName = () => { const u = navigator.userAgent; const b = /Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Browser';
  const o = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac OS X/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : ''; return (b + (o ? ' · ' + o : '')).slice(0, 80); };
let bound = false;
async function bindDevice() {
  const b = await api('device', { device_id: deviceId(), name: devName() });
  S.dev = b.error || 'ok'; bound = !b.error; S.cc = {};
  if (S.view === 'home') render();
}
// جلسة التشغيل: نبض كل 30 ثانية، ولو السيرفر قال وقف (جهاز اتوقف، تجميد، جهاز تاني) الفيديو بيتشال
const PB = { log: null, timer: null };
function stopPlayback(send) {
  if (PB.timer) clearInterval(PB.timer);
  if (send && PB.log) fetch(BASE + '/api/playback/end', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ log_id: PB.log }) }).catch(() => {});
  PB.log = null; PB.timer = null;
}
window.addEventListener('pagehide', () => stopPlayback(true));
const YT = { f: null, t: 0, d: 0, playing: false };
const ytCmd = (func, args = []) => YT.f?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
const clock = n => { n = Math.max(0, Math.floor(n || 0)); const h = Math.floor(n / 3600), mm = Math.floor(n % 3600 / 60), ss = String(n % 60).padStart(2, '0'); return h ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`; };
window.addEventListener('message', e => {
  if (!YT.f || e.source !== YT.f.contentWindow || e.origin !== 'https://www.youtube-nocookie.com') return;
  let d; try { d = JSON.parse(e.data); } catch { return; }
  const i = d.info || {};
  if (typeof i.currentTime === 'number') YT.t = i.currentTime;
  if (typeof i.duration === 'number' && i.duration > 0) YT.d = i.duration;
  if (typeof i.playerState === 'number') YT.playing = i.playerState === 1;
  const w = document.querySelector('.vbox.yt'); if (!w) return;
  w.querySelector('.vctl [data-a="ytplay"]').textContent = YT.playing ? '❚❚' : '▶';
  const sk = w.querySelector('.ytseek'); if (document.activeElement !== sk) sk.value = YT.d ? Math.round(YT.t / YT.d * 1000) : 0;
  w.querySelector('.yttime').textContent = clock(YT.t) + ' / ' + clock(YT.d);
});
document.addEventListener('input', e => { if (e.target.matches('.ytseek') && YT.d) { YT.t = e.target.value / 1000 * YT.d; ytCmd('seekTo', [YT.t, true]); } });
document.addEventListener('change', e => { if (e.target.matches('.ytrate')) ytCmd('setPlaybackRate', [Number(e.target.value)]); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) document.querySelector('.vbox.vfull')?.classList.remove('vfull'); });
async function openVideo(topic) {
  const x = t(), box = document.createElement('div');
  stopPlayback(true); document.querySelectorAll('.modal').forEach(m => m.remove());
  box.className = 'modal'; box.innerHTML = `<div class="mbox"><div class="muted">${esc(x.loading)}</div><button data-a="vclose">${esc(x.close)}</button></div>`;
  document.body.appendChild(box);
  const m = box.querySelector('.mbox');
  const fail = (code, reopen) => { m.innerHTML = `<p>${esc(errText(code))}</p><div class="acts">${reopen ? `<button data-a="reopen" data-v="${esc(topic)}">${esc(x.reopen)}</button>` : ''}<button class="ghost" data-a="vclose">${esc(x.close)}</button></div>`; };
  if (!bound) {
    const b = await api('device', { device_id: deviceId(), name: devName() });
    if (b.error) return fail(b.error);
    bound = true;
  }
  const r = await api('video', { topic, device_id: deviceId() });
  if (r.error) { if (r.error === 'device_not_allowed') bound = false; return fail(r.error, r.error === 'view_limit' || r.error === 'expired'); }
  const v = r.data, w = v.watermark || {};
  // يوتيوب: من غير أزرار يوتيوب ولا لينكاته (طبقة شفافة فوقه)، وأزرارنا إحنا. ملء الشاشة بيكبّر الإطار كله فالعلامة المائية بتفضل ظاهرة
  const yt = v.provider === 'youtube';
  const src = yt ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.youtube_id)}?controls=0&disablekb=1&fs=0&iv_load_policy=3&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`
    : `https://player.vdocipher.com/v2/?otp=${encodeURIComponent(v.otp)}&playbackInfo=${encodeURIComponent(v.playbackInfo)}`;
  m.innerHTML = `<div class="vbox${yt ? ' yt' : ''}"><div class="vwrap"><iframe src="${esc(src)}" allow="encrypted-media; autoplay" referrerpolicy="strict-origin"></iframe>
    ${yt ? '<div class="vshield" data-a="ytplay"></div>' : ''}
    <div class="wm" style="color:${esc(w.color || '#FF0000')};opacity:${Number(w.alpha) || 0.3}"><bdi>${esc(ltrNum(w.text))}</bdi></div></div>
    <div class="vctl" dir="ltr">${yt ? `<button data-a="ytplay" aria-label="Play">▶</button><button data-a="ytskip" data-v="-10">−10</button><button data-a="ytskip" data-v="10">+10</button>
      <input class="ytseek" type="range" min="0" max="1000" value="0" aria-label="Seek"><span class="yttime">0:00 / 0:00</span>
      <select class="ytrate" aria-label="Speed">${[0.75, 1, 1.25, 1.5, 2].map(r => `<option value="${r}"${r === 1 ? ' selected' : ''}>${r}×</option>`).join('')}</select>` : '<span style="flex:1"></span>'}
      <button data-a="vfull" aria-label="Full screen">⛶</button></div></div>
    <button data-a="vclose" style="margin-top:10px">${esc(x.close)}</button>`;
  if (yt) {
    YT.f = m.querySelector('iframe'); YT.t = 0; YT.d = 0; YT.playing = false;
    YT.f.addEventListener('load', () => { const hi = () => YT.f?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); hi(); setTimeout(hi, 800); });
  }
  PB.log = v.log_id;
  PB.timer = setInterval(async () => {
    if (!PB.log) return;
    const h = await api('playback/heartbeat', { log_id: PB.log, seconds: 30 });
    if (h.data && !h.data.active) { stopPlayback(false); m.innerHTML = `<p><b>${esc(t().stopped)}</b> ${esc(t().stop[h.data.reason] || '')}</p><button data-a="vclose">${esc(t().close)}</button>`; }
  }, 30000);
}

// ---------------------------------------------------------------- الكويز
async function startQuiz(id) {
  const r = await getJ('quizzes/' + id);
  if (r.error) { S.note = errText(r.error); return render(); }
  S.quiz = { ...r.data, answers: {}, result: null }; render(); window.scrollTo(0, 0);
}
function quizView() {
  const x = t(), Z = S.quiz, R = Z.result;
  const optText = (q, v) => v === null || v === undefined ? x.none : q.type === 'tf' ? (v ? x.trueW : x.falseW) : (q.options?.[v] ?? '');
  let h = `<button class="link" data-a="qback">← ${esc(x.back)}</button><h1><bdi>${esc(Z.quiz.title)}</bdi></h1>`;
  if (R) h += `<div class="card"><div class="tile" style="border:0;padding:0"><div class="v">${pctText(R.percent)}</div>
    <div class="k">${esc(x.yourScore)}: ${esc(x.of(num(R.score, 2), num(R.total, 2)))} · <span class="${R.passed ? 'ok' : 'no'}">${esc(R.passed ? x.pass : x.fail)}</span></div></div></div>`;
  h += Z.questions.map((q, i) => {
    const rv = R?.review.find(v => v.id === q.id);
    const opts = q.type === 'tf' ? [[true, x.trueW], [false, x.falseW]] : q.type === 'mcq' ? (q.options || []).map((o, k) => [k, o]) : [];
    const oimg = k => q.option_images?.[k] ? `<img src="${BASE}${esc(q.option_images[k])}" alt="" style="display:block;max-width:100%;max-height:220px;border-radius:6px;margin:4px 0">` : '';
    const own = Z.answers[q.id] ?? '';
    // الرقمي والمكتوب: خانة إدخال، وبعد التسليم الإجابة النموذجية (والمكتوب: الطالب بيقيّم نفسه)
    const input = q.type === 'numeric'
      ? `<input inputmode="decimal" data-qt="${esc(q.id)}" value="${esc(own)}" placeholder="${esc(x.numHint)}" ${R ? 'disabled' : ''} style="max-width:220px"> ${q.unit ? `<span>${esc(q.unit)}</span>` : ''}`
      : q.type === 'essay' ? `<textarea data-qt="${esc(q.id)}" rows="${q.length === 'long' ? 8 : 3}" maxlength="8000" placeholder="${esc(x.textHint)}" ${R ? 'disabled' : ''} style="width:100%">${esc(own)}</textarea>` : '';
    const after = !rv ? '' : q.type === 'numeric'
      ? `<p class="muted" dir="auto">${rv.ok ? '' : `${esc(x.yourAns)}: ${esc(rv.given ?? x.none)} · `}${esc(x.correctAns)}: ${esc(rv.correct)} ${esc(rv.unit || '')} · ${esc(x.within(rv.tolerance))}</p>`
      : q.type === 'essay' ? `<p class="muted" dir="auto" style="white-space:pre-wrap"><b>${esc(x.model)}:</b> ${esc(rv.correct ?? '')}</p>${rv.pending
        ? `<div class="mbox"><p>${esc(x.selfQ)}</p><button data-a="selfm" data-v="${esc(q.id)}|1">${esc(x.selfYes)}</button> <button data-a="selfm" data-v="${esc(q.id)}|0">${esc(x.selfNo)}</button></div>`
        : rv.given ? `<p class="muted">${esc(x.selfDone(rv.ok))}</p>` : ''}` : '';
    return `<div class="card" dir="ltr" style="text-align:left"><div class="qnum">${i + 1} / ${Z.questions.length}</div><p style="white-space:pre-wrap;margin:6px 0 10px">${esc(q.text)}</p>
      ${q.image ? `<img src="${BASE}${esc(q.image)}" alt="" style="max-width:100%;border-radius:8px;margin-bottom:8px">` : ''}
      ${opts.map(([v, label]) => `<label class="opt${rv ? (v === rv.correct ? ' right' : v === rv.given ? ' wrong' : '') : ''}"><input type="radio" name="q${i}" data-q="${esc(q.id)}" data-v="${esc(JSON.stringify(v))}" ${Z.answers[q.id] === v ? 'checked' : ''} ${R ? 'disabled' : ''}> <span>${esc(label)}</span>${typeof v === 'number' ? oimg(v) : ''}</label>`).join('')}
      ${input}${after}
      ${rv && !rv.ok && (q.type === 'mcq' || q.type === 'tf') ? `<p class="muted" dir="auto">${esc(x.yourAns)}: ${esc(optText(q, rv.given))} · ${esc(x.correctAns)}: ${esc(optText(q, rv.correct))}</p>` : ''}
      ${rv && rv.explain ? `<p class="muted" dir="auto"><b>${esc(x.why)}:</b> ${esc(rv.explain)}</p>` : ''}
      ${rv && rv.explain_image ? `<img src="${BASE}${esc(rv.explain_image)}" alt="" style="max-width:100%;border-radius:8px">` : ''}</div>`;
  }).join('');
  return h + (R ? `<button data-a="qback">${esc(x.back)}</button>` : `<div class="err" role="alert"></div><button class="pri" data-a="qsubmit">${esc(x.submit)}</button>`);
}
document.addEventListener('change', e => {
  const i = e.target.closest('input[data-q]');
  if (i && S.quiz && !S.quiz.result) S.quiz.answers[i.dataset.q] = JSON.parse(i.dataset.v);
});
document.addEventListener('input', e => {
  const i = e.target.closest('[data-qt]');
  if (!i || !S.quiz || S.quiz.result) return;
  const q = S.quiz.questions.find(z => z.id === i.dataset.qt), v = i.value.trim();
  if (!v) delete S.quiz.answers[q.id];
  else S.quiz.answers[q.id] = q.type === 'numeric' ? (Number.isFinite(Number(v.replace(',', '.'))) ? Number(v.replace(',', '.')) : v) : i.value;
});

// ---------------------------------------------------------------- الدعم
async function loadTickets() {
  if (S.tLoading) return; S.tLoading = true;
  const r = await getJ('support'); S.tLoading = false;
  S.tickets = r.data || []; if (S.view === 'home') render();
}
function supportView() {
  const x = t();
  if (S.ticket) {
    const { ticket: k, messages } = S.ticket;
    return `<button class="link" data-a="tback">← ${esc(x.back)}</button><div class="card"><h2><bdi>${esc(k.subject)}</bdi></h2>
      <p class="muted">${esc(x.cats[k.category] || x.catsApp[k.category] || k.category)} · ${esc(x.status[k.status] || k.status)}</p>
      <div class="rows">${messages.map(m => `<div class="msg ${m.from_staff ? 'staff' : ''}"><div class="muted">${esc(m.from_staff ? x.staff : x.you)} · ${esc(dateText(m.created_at))}</div><div dir="auto" style="white-space:pre-wrap">${esc(m.body)}</div></div>`).join('')}</div>
      <form id="trf" style="margin-top:12px"><label for="rb">${esc(x.reply)}</label><textarea id="rb" rows="3" maxlength="3000" required dir="auto"></textarea>
      <div class="err" role="alert"></div><button class="pri">${esc(x.send)}</button></form></div>`;
  }
  let h = '';
  if (S.newT) h += `<form class="card" id="tnf"><h2>${esc(x.newTicket)}</h2>
      <label for="tc">${esc(x.category)}</label><select id="tc">${Object.entries(x.cats).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
      <label for="ts">${esc(x.subject)}</label><input id="ts" maxlength="120" required dir="auto">
      <label for="tb">${esc(x.message)}</label><textarea id="tb" rows="4" maxlength="3000" required dir="auto"></textarea>
      <div class="err" role="alert"></div><button class="pri">${esc(x.send)}</button> <button type="button" data-a="tnew">${esc(x.cancel)}</button></form>`;
  else h += `<p><button class="pri" data-a="tnew">${esc(x.newTicket)}</button></p>`;
  if (!S.tickets) return h + `<div class="card muted">${esc(x.loading)}</div>`;
  if (!S.tickets.length) return h + `<div class="card empty">${esc(x.noTickets)}</div>`;
  return h + S.tickets.map(k => `<div class="card" style="cursor:pointer" data-a="topen" data-v="${esc(k.id)}"><div class="top" style="display:flex;justify-content:space-between;gap:8px">
    <b><bdi>${esc(k.subject)}</bdi></b><span class="muted">${esc(x.status[k.status] || k.status)}</span></div>
    <div class="muted">${esc(x.cats[k.category] || x.catsApp[k.category] || k.category)} · ${esc(dateText(k.updated_at))}${k.unread ? ` · <span class="badge">${esc(x.newReply)}</span>` : ''}</div></div>`).join('');
}
async function openTicket(id) {
  const r = await getJ('support/' + id);
  if (r.error) return;
  const k = S.tickets?.find(z => z.id === id); if (k) k.unread = 0;
  S.ticket = r.data; render(); window.scrollTo(0, 0);
}
document.addEventListener('submit', async e => {
  const f = e.target;
  if (f.id !== 'tnf' && f.id !== 'trf') return;
  e.preventDefault();
  const btn = f.querySelector('button.pri'); btn.disabled = true; f.querySelector('.err').textContent = '';
  const r = f.id === 'tnf' ? await api('support', { category: $('#tc').value, subject: $('#ts').value, body: $('#tb').value })
    : await api(`support/${S.ticket.ticket.id}/reply`, { body: $('#rb').value });
  if (r.error) { btn.disabled = false; f.querySelector('.err').textContent = errText(r.error); return; }
  S.ticket = r.data; S.newT = false; S.tickets = null; render(); loadTickets();
});

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const a = b.dataset.a, v = b.dataset.v;
  if (a === 'page') { S.page = v; S.ticket = null; S.newT = false; render(); }
  if (a === 'watch') openVideo(v);
  if (a === 'pdf') openPdf(v, b.dataset.t || '');
  if (a === 'vclose') { stopPlayback(true); YT.f = null; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); b.closest('.modal')?.remove(); }
  if (a === 'ytplay') ytCmd(YT.playing ? 'pauseVideo' : 'playVideo');
  if (a === 'ytskip') ytCmd('seekTo', [Math.max(0, YT.t + Number(v)), true]);
  if (a === 'vfull') {
    const box = b.closest('.vbox'), on = !box.classList.contains('vfull');
    box.classList.toggle('vfull', on);
    if (on) box.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  if (a === 'reopen') {
    b.disabled = true;
    const r = await api('reopen', { topic: v });
    b.closest('.mbox').querySelector('p').textContent = r.error ? errText(r.error) : t().reopenSent;
    b.remove();
  }
  if (a === 'qstart') startQuiz(v);
  if (a === 'qback') { S.quiz = null; render(); }
  if (a === 'qsubmit') {
    const Z = S.quiz, missing = Z.questions.filter(q => Z.answers[q.id] === undefined).length;
    if (missing && !confirm(t().unanswered(missing))) return;
    b.disabled = true;
    const r = await api(`quizzes/${Z.quiz.id}/submit`, { answers: Z.answers });
    if (r.error) { b.disabled = false; document.querySelector('.err').textContent = errText(r.error); return; }
    Z.result = r.data; delete S.cc[Object.keys(S.cc).find(k => S.cc[k]?.quizzes?.some(z => z.id === Z.quiz.id))];
    render(); window.scrollTo(0, 0);
    api('me').then(m => { if (m.data) S.me = m.data; });
  }
  if (a === 'selfm') {
    const [qid, yes] = v.split('|'), R = S.quiz.result;
    b.disabled = true;
    const r = await api('self-mark', { attempt: R.attempt_id, question: qid, ok: yes === '1' });
    if (r.error) { b.disabled = false; return; }
    Object.assign(R, { score: r.data.score, percent: r.data.percent, passed: r.data.passed });
    Object.assign(R.review.find(z => z.id === qid), { pending: false, ok: yes === '1' });
    render();
  }
  if (a === 'tnew') { S.newT = !S.newT; render(); }
  if (a === 'topen') openTicket(v);
  if (a === 'tback') { S.ticket = null; render(); }
});

// الصفحة ممكن تكون اترسمت من learn.js قبل ما الملف ده يخلص تحميل (الدخول بيرجع أسرع): نرسمها تاني بالشاشات الكاملة
if (S.view === 'home') render();
