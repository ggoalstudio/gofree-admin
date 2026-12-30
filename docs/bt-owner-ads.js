window.BTAdsAdmin=async function(host,call){
 const en=document.documentElement.lang==='en',t=(a,b)=>en?b:a;
 const add=(p,k,s)=>{const n=document.createElement(k);n.textContent=s??'';p.append(n);return n};
 const status=add(host,'p',t('جارٍ قراءة الإعدادات…','Loading…'));status.setAttribute('role','status');
 const area=add(host,'div');let index=0,busy=false;
 function button(p,s,fn){const b=add(p,'button',s);b.type='button';b.onclick=fn;return b}
 async function sync(change){
  if(busy)return;
  busy=true;area.inert=true;
  try{const data=await call(change?{p_change:change}:{});render(data);status.textContent=change?t('تم حفظ التغيير','Saved'):''}
  catch{status.textContent=t('تعذّر تحديث الإعدادات. راجع اتصال الخادم وصلاحية المالك والتحقق بخطوتين ثم أعد القراءة.','Update failed. Check server access, primary owner and MFA, then refresh.')}
  finally{busy=false;area.inert=false}
 }
 function render({rules,exempt}){
  area.replaceChildren();
  add(area,'p',t('رسائل رعاة مباشرة. تمديد الاستخدام متاح بعد انتهاء الرخصة عند إتمام المشاهدة. لا يلزم الضغط على الإعلان.','Direct sponsors. After expiry, complete a viewing to extend access. No ad click required.'));
  const picker=add(area,'select');picker.setAttribute('aria-label',t('النسخة والتوزيع','Edition and channel'));
  rules.forEach((r,i)=>add(picker,'option',(r.channel==='play'?'Google Play':t('الموقع','Website'))+' · '+(en?r.edition:({trial:'تجريبي',professional:'احترافي',business:'أعمال'})[r.edition])).value=i);
  picker.selectedIndex=index;picker.onchange=()=>{index=picker.selectedIndex;render({rules,exempt})};
  const r=rules[index],f=add(area,'form');f.className='cc-card';
  for(const [key,a,b,min,max] of [
   ['enabled','تشغيل الإعلانات','Enable ads'],['rewards','السماح بتمديد متكرر بالمشاهدة','Allow repeat rewards'],
   ['quiet_days','الأيام الأولى بلا إعلان','Ad-free days',0,3650],['daily_cards','مرات الظهور اليومية في الرئيسية','Home impressions per day',0,100],
   ['views','المشاهدات لكل تمديد','Views per extension',1,20],['seconds','مدة المشاهدة بالثواني','Seconds per view',5,180],['hours','ساعات التمديد','Extension hours',1,8760],
   ['ar','نص الراعي بالعربية','Arabic sponsor message'],['en','نص الراعي بالإنجليزية','English sponsor message']]){
   const l=add(f,'label',t(a,b)),n=add(l,['ar','en'].includes(key)?'textarea':'input');n.name=key;
   if(typeof r[key]==='boolean'){n.type='checkbox';n.checked=r[key]}
   else{if(min!=null){n.type='number';n.min=min;n.max=max;n.required=true}else{n.maxLength=300;n.dir=key==='ar'?'rtl':'ltr'}n.value=r[key]}
  }
  add(f,'button',t('حفظ لهذه النسخة','Save this edition')).type='submit';
  f.onsubmit=e=>{e.preventDefault();const v={channel:r.channel,edition:r.edition,rev:r.rev};
   for(const n of f.elements)if(n.name)v[n.name]=n.type==='checkbox'?n.checked:n.type==='number'?n.valueAsNumber:n.value.trim();
   if(v.enabled&&(!v.ar||!v.en)){status.textContent=t('أدخل نص الراعي باللغتين قبل التشغيل','Both messages are required');return}
   sync(v)};
  add(area,'p',t('ظهور · مشاهدة · تمديد','Impressions · Views · Extensions')+' — '+[r.stats.cards,r.stats.views,r.stats.extensions].join(' / '));
  const mail=add(add(area,'label',t('إعفاء حساب في كل النسخ','Exempt an account across editions')),'input');mail.type='email';mail.required=true;
  button(area,t('إضافة إعفاء','Exempt'),()=>mail.reportValidity()&&sync({email:mail.value,exempt:true}));
  for(const email of exempt)button(add(area,'p',email+' '),t('إلغاء الإعفاء','Remove exemption'),()=>sync({email,exempt:false}));
  const stop=t('إيقاف الإعلانات في كل النسخ','Stop ads in all editions');
  button(area,stop,()=>confirm(stop+'?')&&sync({action:'stop'}))
 }
 button(host,t('إعادة القراءة','Refresh'),()=>sync());await sync()
}
