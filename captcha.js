// Cloudflare Turnstile (TASK_phase1 §11). بيستخدمه index.html (الدخول والتسجيل ونسيت كلمة المرور)
// وturnstile.html (صفحة التطبيق). المفتاح من config.js: الإنتاج على madareng.net، والمفتاح التجريبي
// الرسمي (بيعدّي دايمًا) على *.pages.dev.
//
// MadarCaptcha.token() بيرجّع Promise بـ token جديد لكل طلب (الـ token بيتستخدم مرة واحدة).
// الـ widget بيظهر بس لو Cloudflare محتاج تفاعل من المستخدم (appearance: interaction-only).
// لو سكريبت Turnstile ما اتحمّلش خالص بيرجّع undefined: Supabase بيتجاهل الـ token طول ما الـ CAPTCHA
// مقفول عنده، ولو اتفعّل السيرفر هو اللي هيرفض الطلب برسالة واضحة.
(function () {
  var SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  var loading = null, widgetId = null, box = null, pending = null;

  function load() {
    if (window.turnstile) return Promise.resolve(true);
    if (loading) return loading;
    loading = new Promise(function (res) {
      var s = document.createElement('script');
      s.src = SRC; s.async = true; s.defer = true;
      s.onload = function () { res(!!window.turnstile); };
      s.onerror = function () { loading = null; res(false); };
      document.head.appendChild(s);
    });
    return loading;
  }

  function settle(ok, val) {
    var p = pending; pending = null;
    if (box) box.style.display = 'none';
    if (p) { clearTimeout(p.timer); ok ? p.res(val) : p.rej(val); }
  }

  function ensureWidget() {
    if (widgetId !== null) return;
    box = document.createElement('div');
    box.id = 'madar-captcha';
    box.setAttribute('style', 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:10000;display:none');
    document.body.appendChild(box);
    widgetId = window.turnstile.render(box, {
      sitekey: window.MADAR.TURNSTILE_SITE_KEY,
      execution: 'execute',
      appearance: 'interaction-only',
      language: (document.documentElement.lang || 'auto'),
      callback: function (t) { settle(true, t); },
      'error-callback': function (code) { settle(false, new Error('captcha_failed:' + code)); return true; },
      'expired-callback': function () { /* token جديد في الطلب الجاي */ },
      'timeout-callback': function () { settle(false, new Error('captcha_timeout')); },
      'before-interactive-callback': function () { box.style.display = 'block'; },
      'after-interactive-callback': function () { box.style.display = 'none'; },
    });
  }

  function token() {
    return load().then(function (ok) {
      if (!ok || !window.MADAR || !window.MADAR.TURNSTILE_SITE_KEY) return undefined;
      ensureWidget();
      if (pending) settle(false, new Error('captcha_superseded'));
      return new Promise(function (res, rej) {
        pending = { res: res, rej: rej, timer: setTimeout(function () { settle(false, new Error('captcha_timeout')); }, 60000) };
        window.turnstile.reset(widgetId);
        window.turnstile.execute(widgetId);
      });
    });
  }

  window.MadarCaptcha = Object.freeze({ token: token, load: load });
})();
