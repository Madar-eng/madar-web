// كل عناوين مدار في مكان واحد (index.html و admin.html و reset.html بيقروا منه).
// اتنقل لـ madareng.net يوم 3 ديسمبر (الجزء D). صفحات github.io القديمة بتحوّل هنا.
//
// staging (TASK_phase1 القسم 3): نسخ المعاينة بتاعة Cloudflare Pages لكل branch (*.pages.dev)
// بتتوصّل بـ madar-staging وبيظهر فوقها شريط «نسخة تجريبية». غير كده = الإنتاج.
(function () {
  var STAGING = /\.pages\.dev$/.test(location.hostname);
  var SITE = STAGING ? location.origin + '/' : 'https://madareng.net/';
  window.MADAR = Object.freeze({
    STAGING: STAGING,
    SITE_URL: SITE,
    PRIVACY_URL: 'https://madareng.net/privacy/',
    SUPPORT_URL: 'https://madareng.net/support/',
    RESET_URL: SITE + 'reset',
    // Email Routing على Cloudflare بيحوّله لـ Gmail (اتأكد 3 ديسمبر)
    SUPPORT_EMAIL: 'support@madareng.net',
    // publishable keys: آمنة في المتصفح
    SUPABASE_URL: STAGING ? 'https://dpbakjkchjwqtehekuci.supabase.co' : 'https://dkuxxestxjmlplhodayi.supabase.co',
    // Turnstile (§11): site key مش سر. على *.pages.dev المفتاح التجريبي الرسمي من Cloudflare (بيعدّي دايمًا)
    TURNSTILE_SITE_KEY: STAGING ? '1x00000000000000000000AA' : '0x4AAAAAAGoNp8GeQP6-6_0K',
    SUPABASE_KEY: STAGING ? 'sb_publishable_QJnD8mVmPhtafquym10-gg_zqCMblw0' : 'sb_publishable_V06uZdHHbVbRrRei6jJ9XA_G-c7Eabm',
  });
  if (STAGING) {
    document.addEventListener('DOMContentLoaded', function () {
      var b = document.createElement('div');
      b.textContent = (document.documentElement.lang || 'ar').indexOf('en') === 0 ? 'Test build' : 'نسخة تجريبية';
      b.setAttribute('style', 'position:sticky;top:0;z-index:9999;background:#FFB300;color:#000;' +
        'text-align:center;font:600 12px/22px system-ui,sans-serif');
      document.body.insertBefore(b, document.body.firstChild);
    });
  }
})();
