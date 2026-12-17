// صفحة الطالب: الدخول، وتعيين كلمة المرور من رابط الأدمن، وشاشة كل مادة (الحضور والكويزات والأخطاء بالفصل).
// الواجهة إنجليزي افتراضيًا والعربي اختيار (فصحى). المحتوى (أسماء المواد والكويزات) زي ما هو.
'use strict';
const BASE = location.pathname.startsWith('/learn/') ? '/learn' : '';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function arCount(n, one, two, plural, acc, fem) { n = Number(n) || 0; if (n === 1) return one + (fem ? ' واحدة' : ' واحد'); if (n === 2) return two; const m = n % 100; if (n >= 3 && m >= 3 && m <= 10) return n + ' ' + plural; if (m >= 11) return n + ' ' + acc; if (n === 0) return n + ' ' + plural; return n + ' ' + one; }
const enCount = (n, w, ws) => `${n} ${n === 1 ? w : (ws || w + 's')}`;

let LANG = localStorage.getItem('madar_lang') === 'ar' ? 'ar' : 'en';
const T = {
  en: {
    brand: 'Madar Eng.', other: 'العربية', signin: 'Sign in', email: 'Email', password: 'Password', signout: 'Sign out',
    setTitle: 'Set your password', setHint: 'At least 8 characters.', confirm: 'Confirm password', save: 'Save and continue',
    hello: n => `Hello, ${n}`, welcome: 'Your courses, files and quizzes in one place.', signinSub: 'Sign in to continue learning.', progress: 'Your progress', noCourses: 'No courses yet. They appear here once you join a group.',
    avg: 'Quiz average', taken: 'Quizzes taken', att: 'Sessions attended', hours: 'Hours attended',
    scores: 'Quiz scores', scoresHint: 'Percent for each quiz, oldest first.', noQuizzes: 'No quiz results in this course yet.',
    mistakes: 'Mistakes by chapter', mistakesHint: 'Share of your answers in each chapter that were wrong.',
    noMistakes: 'No answers recorded yet.', chapter: n => n == null ? 'Other' : `Chapter ${n}`,
    wrongOf: (w, a) => `${w} wrong of ${a}`, quiz: 'Quiz', date: 'Date', score: 'Score', result: 'Result', pass: 'Passed', fail: 'Not passed',
    paper: 'paper', app: 'app', of: (a, b) => `${a} of ${b}`, groups: 'Groups', live: 'in class', video: 'by video', absent: 'absent',
    attLine: (l, v, a) => `${l} in class · ${v} by video · ${a} absent`,
    changePw: 'Change password', current: 'Current password', newPw: 'New password', cancel: 'Cancel', saved: 'Password changed.', delAcc: 'Delete account', delConfirm: 'Your account will be closed right away and you will not be able to sign in. Your personal data will then be deleted; payment records are kept for accounting. This cannot be undone. Delete your account?', delDone: 'Your account has been closed and your deletion request was sent.',
    noAcc: 'No account yet?', create: 'Create an account', haveAcc: 'Already have an account?', suTitle: 'Create an account', suSub: 'Your request is reviewed by Madar before you can sign in.',
    fullName: 'Full name', phoneNo: 'Phone number', uni: 'University', uniPick: 'Choose your university', uniOther: 'Other', sendReq: 'Send request',
    suDone: 'Request sent', suDoneText: 'Your request was received. You can sign in with this email and password once Madar approves it.', toLogin: 'Back to sign in',
    errors: { pending: 'Your account request is waiting for approval. You can sign in once Madar approves it.', signup_rejected: 'Your account request was not approved. Contact Madar for help.', email_taken: 'This email already has an account. Sign in instead.', already_requested: 'A request with this email is already waiting for approval.', bad_name: 'Enter your full name.', bad_phone: 'Enter a valid phone number.', bad_email: 'Enter a valid email address.', bad_login: 'Email or password is incorrect.', locked: 'Too many attempts. Try again in 15 minutes.', bad_token: 'This link is invalid or has expired. Ask for a new one.', weak_password: 'Use at least 8 characters.', mismatch: 'The passwords do not match.', network: 'Connection problem. Try again.', internal: 'Something went wrong. Try again.' },
  },
  ar: {
    brand: 'مدار', other: 'English', signin: 'تسجيل الدخول', email: 'البريد الإلكتروني', password: 'كلمة المرور', signout: 'تسجيل الخروج',
    setTitle: 'تعيين كلمة المرور', setHint: 'ثمانية أحرف على الأقل.', confirm: 'تأكيد كلمة المرور', save: 'حفظ ومتابعة',
    hello: n => `مرحبًا، ${n}`, welcome: 'موادك وملفاتك واختباراتك في مكان واحد.', signinSub: 'سجّل الدخول لمتابعة التعلّم.', progress: 'تقدّمك', noCourses: 'لا توجد مواد بعد. ستظهر هنا عند انضمامك إلى مجموعة.',
    avg: 'متوسط الاختبارات', taken: 'الاختبارات المنجزة', att: 'الحصص التي حضرتها', hours: 'ساعات الحضور',
    scores: 'نتائج الاختبارات', scoresHint: 'النسبة المئوية لكل اختبار، من الأقدم إلى الأحدث.', noQuizzes: 'لا توجد نتائج اختبارات في هذه المادة بعد.',
    mistakes: 'الأخطاء حسب الفصل', mistakesHint: 'نسبة الإجابات الخاطئة في كل فصل.',
    noMistakes: 'لا توجد إجابات مسجلة بعد.', chapter: n => n == null ? 'أخرى' : `الفصل ${n}`,
    wrongOf: (w, a) => `${arCount(w, 'خطأ', 'خطآن', 'أخطاء', 'خطأً')} من ${arCount(a, 'إجابة', 'إجابتين', 'إجابات', 'إجابة', true)}`,
    quiz: 'الاختبار', date: 'التاريخ', score: 'الدرجة', result: 'النتيجة', pass: 'ناجح', fail: 'غير ناجح',
    paper: 'ورقي', app: 'في التطبيق', of: (a, b) => `${a} من ${b}`, groups: 'المجموعات', live: 'حضوريًا', video: 'بالفيديو', absent: 'غياب',
    attLine: (l, v, a) => `${arCount(l, 'حصة', 'حصتان', 'حصص', 'حصة', true)} حضوريًا · ${arCount(v, 'حصة', 'حصتان', 'حصص', 'حصة', true)} بالفيديو · ${arCount(a, 'غياب', 'غيابان', 'غيابات', 'غيابًا')}`,
    changePw: 'تغيير كلمة المرور', current: 'كلمة المرور الحالية', newPw: 'كلمة المرور الجديدة', cancel: 'إلغاء', saved: 'تم تغيير كلمة المرور.', delAcc: 'حذف الحساب', delConfirm: 'سيُغلق حسابك فورًا ولن يمكنك تسجيل الدخول، ثم تُحذف بياناتك الشخصية، وتبقى سجلات الدفع لأغراض المحاسبة. لا يمكن التراجع عن ذلك. هل تريد حذف حسابك؟', delDone: 'أُغلق حسابك وأُرسل طلب الحذف.',
    noAcc: 'ليس لديك حساب؟', create: 'إنشاء حساب', haveAcc: 'لديك حساب؟', suTitle: 'إنشاء حساب', suSub: 'يراجع فريق مدار طلبك قبل أن تتمكن من تسجيل الدخول.',
    fullName: 'الاسم الكامل', phoneNo: 'رقم الهاتف', uni: 'الجامعة', uniPick: 'اختر جامعتك', uniOther: 'أخرى', sendReq: 'إرسال الطلب',
    suDone: 'أُرسل الطلب', suDoneText: 'استلمنا طلبك. يمكنك تسجيل الدخول بهذا البريد الإلكتروني وكلمة المرور بعد موافقة مدار.', toLogin: 'العودة إلى تسجيل الدخول',
    errors: { pending: 'طلب حسابك بانتظار الموافقة. يمكنك تسجيل الدخول بعد موافقة مدار.', signup_rejected: 'لم تتم الموافقة على طلب حسابك. يُرجى التواصل مع مدار.', email_taken: 'هذا البريد الإلكتروني له حساب بالفعل. يُرجى تسجيل الدخول.', already_requested: 'يوجد طلب بهذا البريد الإلكتروني بانتظار الموافقة.', bad_name: 'يُرجى كتابة الاسم الكامل.', bad_phone: 'يُرجى كتابة رقم هاتف صحيح.', bad_email: 'يُرجى كتابة بريد إلكتروني صحيح.', bad_login: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.', locked: 'محاولات كثيرة. يُرجى المحاولة بعد 15 دقيقة.', bad_token: 'هذا الرابط غير صالح أو انتهت صلاحيته. يُرجى طلب رابط جديد.', weak_password: 'يُرجى استخدام ثمانية أحرف على الأقل.', mismatch: 'كلمتا المرور غير متطابقتين.', network: 'تعذّر الاتصال. يُرجى المحاولة مرة أخرى.', internal: 'حدث خطأ. يُرجى المحاولة مرة أخرى.' },
  },
};
const t = () => T[LANG];
const errText = code => t().errors[code] || t().errors.internal;
const num = (x, d = 0) => Number(x ?? 0).toLocaleString(LANG === 'ar' ? 'ar-QA-u-nu-latn' : 'en-US', { maximumFractionDigits: d });
const pctText = x => x == null ? '—' : num(x, 1) + (LANG === 'ar' ? '٪' : '%');
const dateText = s => s ? new Date(s).toLocaleDateString(LANG === 'ar' ? 'ar-QA-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

const UNIS = ['Doha University', 'Qatar University', 'Lusail University', 'LJMU', 'Northumbria University', 'University of Sheffield', 'Other'];
const S = { view: 'loading', me: null, tab: 0, setup: null, token: '', err: '', pw: false, note: '' };

async function api(path, body) {
  let r;
  try {
    r = await fetch(BASE + '/api/' + path, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { return { error: 'network' }; }
  return r.json().catch(() => ({ error: 'internal' }));
}

function applyLang() {
  document.documentElement.lang = LANG;
  document.documentElement.dir = LANG === 'ar' ? 'rtl' : 'ltr';
  $('#brand').textContent = t().brand;
  $('#lang').textContent = t().other;
  document.title = t().brand;
}
$('#lang').onclick = () => { LANG = LANG === 'ar' ? 'en' : 'ar'; localStorage.setItem('madar_lang', LANG); applyLang(); render(); };

function render() {
  const app = $('#app'), x = t();
  $('#who').innerHTML = S.view === 'home' ? `<button class="link" data-a="signout">${esc(x.signout)}</button>` : '';
  if (S.view === 'loading') { app.innerHTML = '<p class="muted">…</p>'; return; }
  if (S.view === 'setup') {
    app.innerHTML = `<form class="card auth" id="f">
      <h1>${esc(x.setTitle)}</h1>
      ${S.setup ? `<p class="muted">${esc(S.setup.full_name)} · <bdi>${esc(S.setup.email)}</bdi></p>` : ''}
      <label for="p1">${esc(x.password)}</label><input id="p1" type="password" autocomplete="new-password" minlength="8" maxlength="128" required>
      <label for="p2">${esc(x.confirm)}</label><input id="p2" type="password" autocomplete="new-password" minlength="8" maxlength="128" required>
      <p class="muted">${esc(x.setHint)}</p>
      <div class="err" role="alert">${esc(S.err)}</div>
      <button class="pri" ${!S.setup ? 'disabled' : ''}>${esc(x.save)}</button></form>`;
    $('#f').onsubmit = onSetup;
    return;
  }
  if (S.view === 'login') {
    app.innerHTML = `<div class="auth"><div class="hero"><h1>${esc(x.brand)}</h1><p>${esc(x.signinSub)}</p></div><form class="card" id="f">
      <h2>${esc(x.signin)}</h2>
      <label for="em">${esc(x.email)}</label><input id="em" type="email" autocomplete="username" required dir="ltr">
      <label for="pw">${esc(x.password)}</label><input id="pw" type="password" autocomplete="current-password" required>
      <div class="err" role="alert">${esc(S.err)}</div>
      <button class="pri" style="width:100%;margin-top:6px">${esc(x.signin)}</button>
      <p class="muted" style="text-align:center;margin:14px 0 0">${esc(x.noAcc)} <button type="button" class="link" data-a="signup">${esc(x.create)}</button></p></form></div>`;
    $('#f').onsubmit = onLogin;
    return;
  }
  if (S.view === 'signupDone') {
    app.innerHTML = `<div class="auth"><div class="card"><h2>${esc(x.suDone)}</h2><p>${esc(x.suDoneText)}</p>
      <button class="pri" data-a="tologin" style="width:100%">${esc(x.toLogin)}</button></div></div>`;
    return;
  }
  if (S.view === 'signup') {
    app.innerHTML = `<div class="auth"><div class="hero"><h1>${esc(x.suTitle)}</h1><p>${esc(x.suSub)}</p></div><form class="card" id="f">
      <label for="fn">${esc(x.fullName)}</label><input id="fn" autocomplete="name" maxlength="120" required>
      <label for="ph">${esc(x.phoneNo)}</label><input id="ph" type="tel" autocomplete="tel" dir="ltr" maxlength="20" placeholder="+974 5555 1234" required>
      <label for="un">${esc(x.uni)}</label><select id="un" required><option value="">${esc(x.uniPick)}</option>${UNIS.map(u => `<option value="${esc(u)}">${esc(u === 'Other' ? x.uniOther : u)}</option>`).join('')}</select>
      <label for="em">${esc(x.email)}</label><input id="em" type="email" autocomplete="email" dir="ltr" required>
      <label for="p1">${esc(x.password)}</label><input id="p1" type="password" autocomplete="new-password" minlength="8" maxlength="128" required>
      <label for="p2">${esc(x.confirm)}</label><input id="p2" type="password" autocomplete="new-password" minlength="8" maxlength="128" required>
      <p class="muted">${esc(x.setHint)}</p>
      <div class="err" role="alert">${esc(S.err)}</div>
      <button class="pri" style="width:100%;margin-top:6px">${esc(x.sendReq)}</button>
      <p class="muted" style="text-align:center;margin:14px 0 0">${esc(x.haveAcc)} <button type="button" class="link" data-a="tologin">${esc(x.signin)}</button></p></form></div>`;
    $('#f').onsubmit = onSignup;
    return;
  }
  app.innerHTML = home();
  const f = $('#pwf');
  if (f) f.onsubmit = onChangePw;
  document.querySelectorAll('.chart').forEach(bindTips);
}

function home() {
  const x = t(), me = S.me, cs = me.courses;
  let h = `<section class="hero"><h1>${esc(x.hello('\u2068' + me.student.full_name + '\u2069'))}</h1><p>${esc(x.welcome)}</p></section>`;
  if (S.note) h += `<p class="ok" role="status">${esc(S.note)}</p>`;
  if (!cs.length) return h + `<div class="card empty">${esc(x.noCourses)}</div>` + pwCard();
  if (S.tab >= cs.length) S.tab = 0;
  // كارت لكل مادة: الكود والاسم ودائرة متوسط الاختبارات
  if (cs.length > 1) h += `<div class="ccards" role="tablist">${cs.map((c, i) => `<button class="ccard" role="tab" aria-selected="${i === S.tab}" data-a="tab" data-i="${i}">
    ${ring(c.avg_percent)}<span style="min-width:0"><span class="code"><bdi>${esc(c.code || '')}</bdi></span><span class="ttl" dir="ltr" style="text-align:start"><bdi>${esc(c.title)}</bdi></span></span></button>`).join('')}</div>`;
  return h + course(cs[S.tab]) + pwCard();
}

function course(c) {
  return courseHead(c) + courseStats(c);
}
// دائرة النسبة (متوسط الاختبارات)
function ring(p, size = 46) {
  const r = size / 2 - 4, C = 2 * Math.PI * r, v = p == null ? 0 : Math.max(0, Math.min(100, p));
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--grid)" stroke-width="5"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${(C * v / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle">${p == null ? '—' : Math.round(p) + '%'}</text></svg>`;
}
// رأس المادة: الاسم والمجموعات والأرقام
function courseHead(c) {
  const x = t(), a = c.attendance;
  const attended = (a.live || 0) + (a.video || 0);
  let h = `<div class="chead">${c.code ? `<span class="chip"><bdi>${esc(c.code)}</bdi></span>` : ''}<h2 dir="ltr"><bdi>${esc(c.title)}</bdi></h2>
    ${c.groups.length ? `<span class="muted">${esc(x.groups)}: ${c.groups.map(g => `<bdi>${esc(g.title)}</bdi>`).join('، ')}</span>` : ''}</div>`;
  h += `<div class="tiles">
    <div class="tile"><span class="ic">🎯</span><div><div class="v">${pctText(c.avg_percent)}</div><div class="k">${esc(x.avg)}</div></div></div>
    <div class="tile"><span class="ic">📝</span><div><div class="v">${num(c.quizzes.length)}</div><div class="k">${esc(x.taken)}</div></div></div>
    <div class="tile"><span class="ic">📅</span><div><div class="v">${a.total ? esc(x.of(num(attended), num(a.total))) : '—'}</div><div class="k">${esc(x.att)}</div></div></div>
    <div class="tile"><span class="ic">⏱️</span><div><div class="v">${num(a.hours, 1)}</div><div class="k">${esc(x.hours)}</div></div></div></div>`;
  if (a.total) h += `<p class="muted" style="margin:-6px 0 14px">${esc(x.attLine(a.live || 0, a.video || 0, a.absent || 0))}</p>`;
  return h;
}
// التقدّم: نتايج الاختبارات والأخطاء بالفصل
function courseStats(c) {
  const x = t();
  let h = `<div class="sec"><h2>${esc(x.progress)}</h2></div>`;
  // نتايج الكويزات: عمود لكل كويز (سلسلة واحدة = لون واحد ومن غير legend)، والجدول تحت هو نفس البيانات
  h += `<div class="card"><h2>${esc(x.scores)}</h2>`;
  if (!c.quizzes.length) h += `<div class="empty">${esc(x.noQuizzes)}</div>`;
  else {
    h += `<p class="muted">${esc(x.scoresHint)}</p>${scoreChart(c.quizzes)}
      <table><thead><tr><th>${esc(x.quiz)}</th><th>${esc(x.score)}</th><th>${esc(x.result)}</th></tr></thead><tbody>
      ${c.quizzes.slice().reverse().map(q => `<tr><td><bdi>${esc(q.title)}</bdi><div class="muted">${esc(dateText(q.at))} · ${esc(x[q.kind] || q.kind)}</div></td>
        <td class="n">${esc(x.of(num(q.score, 2), num(q.total, 2)))}<div class="muted">${pctText(q.percent)}</div></td><td class="${q.passed ? 'ok' : 'no'}">${esc(q.passed ? x.pass : x.fail)}</td></tr>`).join('')}
      </tbody></table>`;
  }
  h += '</div>';
  // الأخطاء بالفصل: شريط لكل فصل بنسبة الإجابات الغلط، والرقم جنبه
  h += `<div class="card"><h2>${esc(x.mistakes)}</h2>`;
  const chs = c.chapters.filter(r => r.answered > 0);
  if (!chs.length) h += `<div class="empty">${esc(x.noMistakes)}</div>`;
  else h += `<p class="muted">${esc(x.mistakesHint)}</p><div class="rows">${chs.map(r => {
    const p = r.answered ? r.wrong / r.answered * 100 : 0;
    return `<div class="row"><div class="top"><span>${esc(x.chapter(r.chapter_no))}</span><span class="muted">${esc(x.wrongOf(r.wrong, r.answered))} · ${pctText(p)}</span></div>
      <div class="track" role="img" aria-label="${esc(x.chapter(r.chapter_no))}: ${esc(pctText(p))}"><div class="fill" style="width:${Math.max(p, p ? 1.5 : 0).toFixed(1)}%"></div></div></div>`;
  }).join('')}</div>`;
  return h + '</div>';
}

function scoreChart(qs) {
  // عرض الرسم على قد الشاشة، عشان الكتابة ما تصغرش على الموبايل
  const W = Math.round(Math.max(300, Math.min(640, (document.querySelector('main')?.clientWidth || 640) - 34))), H = 220, L = 36, R = 8, Tp = 12, B = 26, pw = W - L - R, ph = H - Tp - B;
  const n = qs.length, slot = pw / n, bw = Math.min(28, Math.max(6, slot * 0.5));
  const y = v => Tp + ph - (Math.max(0, Math.min(100, v)) / 100) * ph;
  let s = `<div class="chart" dir="ltr"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t().scores)}">`;
  for (const v of [0, 50, 100]) s += `<line class="${v ? 'gl' : 'base'}" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`;
  const every = Math.ceil(n / 10);
  qs.forEach((q, i) => {
    const cx = L + slot * i + slot / 2, top = y(q.percent), hgt = Tp + ph - top;
    const r = Math.min(4, bw / 2, hgt);
    // عمود بطرف مدوّر من فوق ومربوط بالخط الأساسي
    const d = hgt <= 0 ? '' : `M${cx - bw / 2},${Tp + ph} V${top + r} Q${cx - bw / 2},${top} ${cx - bw / 2 + r},${top} H${cx + bw / 2 - r} Q${cx + bw / 2},${top} ${cx + bw / 2},${top + r} V${Tp + ph} Z`;
    const tip = `${q.title} · ${dateText(q.at)} · ${pctText(q.percent)}`;
    s += `<g><rect class="hit" x="${L + slot * i}" y="${Tp}" width="${slot}" height="${ph}" data-tip="${esc(tip)}" data-x="${cx}" data-y="${top}"/>${d ? `<path class="bar" d="${d}" pointer-events="none"/>` : ''}</g>`;
    if (i % every === 0) s += `<text class="ax" x="${cx}" y="${H - 8}" text-anchor="middle">${i + 1}</text>`;
  });
  // آخر كويز بس عليه رقمه
  const last = qs[n - 1], lx = L + slot * (n - 1) + slot / 2;
  s += `<text class="ax" x="${lx}" y="${y(last.percent) - 6}" text-anchor="middle" style="fill:var(--text);font-weight:600">${Math.round(last.percent)}%</text>`;
  return s + '</svg></div>';
}
function bindTips(el) {
  const tip = $('#tip'), svg = el.querySelector('svg');
  el.querySelectorAll('.hit').forEach(r => {
    const show = () => {
      const box = svg.getBoundingClientRect(), k = box.width / svg.viewBox.baseVal.width;
      tip.textContent = r.dataset.tip; tip.style.display = 'block';
      tip.style.left = (box.left + window.scrollX + Number(r.dataset.x) * k) + 'px';
      tip.style.top = (box.top + window.scrollY + Number(r.dataset.y) * k - 26) + 'px';
    };
    r.addEventListener('mouseenter', show); r.addEventListener('touchstart', show, { passive: true });
    r.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
  });
}

function pwCard() {
  const x = t();
  if (!S.pw) return `<p><button class="link" data-a="pw">${esc(x.changePw)}</button> · <button class="link" data-a="delacc" style="color:var(--bad,#c62828)">${esc(x.delAcc)}</button></p>`;
  return `<form class="card" id="pwf" style="max-width:400px"><h2>${esc(x.changePw)}</h2>
    <label for="o">${esc(x.current)}</label><input id="o" type="password" autocomplete="current-password" required>
    <label for="n1">${esc(x.newPw)}</label><input id="n1" type="password" autocomplete="new-password" minlength="8" maxlength="128" required>
    <label for="n2">${esc(x.confirm)}</label><input id="n2" type="password" autocomplete="new-password" minlength="8" maxlength="128" required>
    <div class="err" role="alert">${esc(S.err)}</div>
    <button class="pri" >${esc(x.save)}</button> <button type="button" data-a="pwcancel">${esc(x.cancel)}</button></form>`;
}

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const a = b.dataset.a;
  if (a === 'tab') { S.tab = Number(b.dataset.i); S.note = ''; render(); }
  if (a === 'pw') { S.pw = true; S.err = ''; S.note = ''; render(); }
  if (a === 'pwcancel') { S.pw = false; S.err = ''; render(); }
  if (a === 'delacc') {
    if (!confirm(t().delConfirm)) return;
    const r = await api('account/delete', {});
    if (r.error) { alert(errText(r.error)); return; }
    alert(t().delDone); S.me = null; S.view = 'login'; S.err = ''; render();
  }
  if (a === 'signup') { S.view = 'signup'; S.err = ''; render(); window.scrollTo(0, 0); }
  if (a === 'tologin') { S.view = 'login'; S.err = ''; render(); }
  if (a === 'signout') { await api('logout', {}); S.me = null; S.view = 'login'; S.err = ''; render(); }
});

// وقت الإرسال: الزرار بيتقفل من غير ما الفورم يترسم تاني، عشان اللي اتكتب ما يضيعش
function showErr(form, code) { form.querySelector('.err').textContent = errText(code); form.querySelector('button.pri').disabled = false; }
async function onLogin(e) {
  e.preventDefault();
  const f = e.target; f.querySelector('button.pri').disabled = true; f.querySelector('.err').textContent = '';
  const r = await api('login', { email: f.querySelector('#em').value, password: f.querySelector('#pw').value });
  if (r.error) return showErr(f, r.error);
  await loadMe();
}
async function onSignup(e) {
  e.preventDefault();
  const f = e.target, v = id => f.querySelector(id).value, p1 = v('#p1');
  if (p1.length < 8) return showErr(f, 'weak_password');
  if (p1 !== v('#p2')) return showErr(f, 'mismatch');
  f.querySelector('button.pri').disabled = true; f.querySelector('.err').textContent = '';
  const r = await api('signup', { full_name: v('#fn'), phone: v('#ph'), university: v('#un'), email: v('#em'), password: p1 });
  if (r.error) return showErr(f, r.error);
  S.view = 'signupDone'; S.err = ''; render(); window.scrollTo(0, 0);
}
async function onSetup(e) {
  e.preventDefault();
  const f = e.target, p1 = $('#p1').value, p2 = $('#p2').value;
  if (p1.length < 8) return showErr(f, 'weak_password');
  if (p1 !== p2) return showErr(f, 'mismatch');
  f.querySelector('button.pri').disabled = true;
  const r = await api('setup', { token: S.token, password: p1 });
  if (r.error) return showErr(f, r.error);
  history.replaceState(null, '', location.pathname);
  await loadMe();
}
async function onChangePw(e) {
  e.preventDefault();
  const f = e.target, o = $('#o').value, n1 = $('#n1').value, n2 = $('#n2').value;
  if (n1.length < 8) return showErr(f, 'weak_password');
  if (n1 !== n2) return showErr(f, 'mismatch');
  f.querySelector('button.pri').disabled = true;
  const r = await api('password', { password: o, new_password: n1 });
  if (r.error) return showErr(f, r.error);
  S.pw = false; S.note = t().saved; render();
}
async function loadMe() {
  const r = await api('me');
  if (r.data) { S.me = r.data; S.view = 'home'; } else S.view = 'login';
  S.err = ''; render();
}

(async function boot() {
  applyLang();
  const m = /#setup=([0-9a-f]{64})$/.exec(location.hash);
  if (m) {
    S.token = m[1]; S.view = 'setup'; render();
    const r = await api('setup-info', { token: m[1] });
    if (r.data) S.setup = r.data; else S.err = errText('bad_token');
    return render();
  }
  await loadMe();
})();
