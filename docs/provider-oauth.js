(async ()=>{
  'use strict';
  const status=document.getElementById('provider-result');
  const params=new URL(location.href).searchParams;
  // The short-lived authorization code must not stick around in browser history.
  history.replaceState(null,'',location.pathname);
  if(!params.get('code')||!params.get('state')){
    status.textContent='الربط لم يكتمل. ارجع إلى GO~FREE وابدأ المحاولة من زر ربط OpenRouter.';
    return;
  }
  try{
    const result=await fetch('https://dtdxwznechiffhkerufr.supabase.co/functions/v1/office-run',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'provider-oauth-return',state:params.get('state'),code:params.get('code')}),
      redirect:'error',signal:AbortSignal.timeout(25000),
    });
    if(!result.ok)throw Error('OAuth failed');
    status.textContent='تم ربط OpenRouter. ارجع إلى التبويب أو التطبيق الذي بدأت منه.';
  }catch{
    status.textContent='تعذّر إتمام الربط. ارجع إلى GO~FREE وجرّب ربط الحساب مرة أخرى.';
  }
})();
