
// ---- لوحة الحسابات بس (المرحلة 1). الدخول من Cloudflare Access، فمفيش شاشة دخول هنا.
const nm=s=>s?.full_name||s?.email||'بدون اسم';
const day=x=>new Date(x).toLocaleDateString('ar-QA',{dateStyle:'medium',timeZone:QTZ});
const crs=id=>id?'مادة':'كل المواد';
S.tab='acc';S.user={id:'access'};S.admin=true;S.ledgerOn=true;S.sessions=[];S.pendingAct={students:[],payment_requests:[]};S.rev={};S.balances=[];
function render(){
  const app=$('#app');
  if(S.bootErr){app.innerHTML=`<div class="login"><p class="err">${esc(S.bootErr)}</p><button class="btn" data-a="reload">إعادة المحاولة</button></div>`;return}
  if(!S.billingOn){app.innerHTML='<div class="login mut">جارٍ التحميل…</div>';return}
  app.innerHTML=`<div class="shell"><nav><div class="brand"><div class="logo"></div><div><b>مدار</b><span>لوحة الإدارة</span></div></div>
   ${SECS.map(([k,t])=>`<button class="t ${secOf(S.accTab)===k?'on':''}" data-a="accsec" data-v="${k}">${t}${k==='money'&&S.bStatus.due?'<span class="cnt">!</span>':''}</button>`).join('')}<div class="sp"></div></nav>
   <main>${accView()}</main></div>`;
}
const A={close:closeModal,reload(){location.reload()}};
document.addEventListener('click',e=>{const el=e.target.closest('[data-a]');if(el){e.preventDefault();A[el.dataset.a]?.(el.dataset.v)}else if(e.target.id==='modal')closeModal()});
