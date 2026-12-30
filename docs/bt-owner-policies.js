'use strict';
const by=id=>document.getElementById(id);
let en=false,token='',data=null,working=false;
const t=(ar,eng)=>en?eng:ar;
function add(tag,text,host=by('docs')){
 const el=document.createElement(tag);el.textContent=text;host.append(el);return el;
}
function paint(){
 const lang=en?'en':'ar';
 document.documentElement.lang=lang;document.documentElement.dir=en?'ltr':'rtl';
 by('switch').textContent=t('English','العربية');
 by('title').textContent=t('سياسات حسابي','My account policies');
 by('mail').textContent=t('البريد الإلكتروني','Email');
 by('pwd').textContent=t('كلمة المرور','Password');
 by('login').textContent=t('تسجيل الدخول','Sign in');
 by('refresh').textContent=t('تحديث','Refresh');
 by('logout').textContent=t('تسجيل الخروج','Sign out');
 by('auth').hidden=!!token;by('actions').hidden=!token;
 by('docs').replaceChildren();
 if(!data)return;
 if(data.rev){
  add('h2',t('نسخة ','Revision ')+'#'+data.rev);
  for(const [k,a,b] of [['Terms','شروط الاستخدام','Terms of use'],['Privacy','سياسة الخصوصية','Privacy policy'],['Deletion','حذف البيانات','Data deletion']]){
   const d=add('details','');add('summary',t(a,b),d);add('div',data.body[lang+k],d).className='policy-text';
  }
  if(data.accepted)add('p',t('وافقت على هذه النسخة • ','Accepted this revision • ')+new Date(data.accepted).toLocaleString(lang));
  else add('button',t('قرأت النصوص وأوافق عليها','I have read and accept these policies')).onclick=()=>run('accept');
 }else add('p',t('لا توجد نسخة منشورة','No published revision'));
 const r=data.request;
 add('h3',t('متابعة طلب الحذف','Deletion request'));
 if(r)add('p','#'+r.id+' · '+({pending:t('تم الاستلام','Received'),reviewing:t('قيد المراجعة','In review'),closed:t('مغلق','Closed')})[r.state]);
 add('p',t('يُراجع المسؤول الطلب أولًا. لا تُحذف بياناتك تلقائيًا.','An administrator reviews your request first. Your data is not erased automatically.'));
 if(!r||r.state==='closed')add('button',t('طلب حذف بياناتي','Request deletion of my data')).onclick=()=>{
  if(confirm(t('إرسال الطلب للمراجعة؟','Submit for review?')))run('request');
 };
}
async function post(path,body){
 const response=await fetch('https://ofepjpwnmporspavxmtm.supabase.co'+path,{method:'POST',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(20000),
 headers:{apikey:'sb_publishable_RUlSSCOG1iFxFx8Ik5dKJA_pqc4GAEC','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 if(response.status===401){token='';data=null;paint()}
 if(!response.ok)throw Error();
 return response.status===204?null:response.json();
}
async function run(action,login){
 if(working)return;
 working=true;document.body.inert=true;by('notice').textContent='';
 try{
  if(login){
   const auth=await post('/auth/v1/token?grant_type=password',login);
   if(!auth.access_token)throw Error();
   token=auth.access_token;by('auth').reset();paint();
  }
  data=await post('/rest/v1/rpc/bt_policy_customer',{p_action:action,p_rev:data?.rev,p_locale:en?'en':'ar'});
  paint();
 }catch{data=null;paint();by('notice').textContent=t('تعذر التأكيد. حدّث البيانات أو سجّل الدخول مجددًا.','Unable to confirm. Refresh or sign in again.')}
 finally{document.body.inert=false;working=false}
}
by('auth').onsubmit=e=>{e.preventDefault();run('read',Object.fromEntries(new FormData(e.target)))};
by('switch').onclick=()=>{en=!en;paint()};
by('refresh').onclick=()=>run('read');
by('logout').onclick=async()=>{
 if(working)return;
 working=true;document.body.inert=true;
 try{await post('/auth/v1/logout?scope=local',{});by('notice').textContent=''}catch{by('notice').textContent=t('تعذّر تأكيد الخروج على الخادم','Server sign-out unconfirmed')}finally{
  token='';data=null;paint();working=false;document.body.inert=false;
 }
};
paint();
