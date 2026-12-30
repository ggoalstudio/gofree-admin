/* GO~FREE Control Center. All changes are checked again by the server. */
(()=>{
'use strict';
const root=$('center'),nav=document.querySelector('#dashboard nav');
const items=[
 ['overview','◈','نظرة عامة'],['requests','●','الطلبات'],['invite','✉','الدعوات'],['members','♙','المستخدمون'],
 ['operators','♟','المتحكمون'],['operator-profile','♙','بيانات المتحكم'],['telegram','✉','إشعارات تليجرام'],['operation-quotas','▤','حدود العمليات'],['devices','▣','الأجهزة'],['vip','★','اشتراكات VIP'],['trials','◈','التجارب والمجموعات'],['models','✦','النماذج'],['bt-licenses','▣','تراخيص BT-System'],['bridge-accounts','◈','حسابات الربط السحابي'],['provider-keys','🔑','مفاتيح المزوّدين'],['social','↗','النشر والمتابعة'],
 ['releases','⬇','الإصدارات'],['downloads','◎','موقع التنزيلات'],['backups','▤','النسخ الاحتياطية'],
 ['library','▧','المستودع'],['settings','⚙','إعدادات التطبيق'],['reports','▥','التقارير'],['support','✆','الدعم'],['audit','▩','سجل الأمان']
];
const oldIds=['requests','invite','members'];
const node=(tag,text='',cls='')=>{const x=document.createElement(tag);if(text!==undefined&&text!==null)x.textContent=String(text);if(cls)x.className=cls;return x;};
const date=v=>v?new Date(v).toLocaleString('ar-EG'):'—';
const read=section=>request('/rest/v1/rpc/go_control_read',{token:session?.access_token,body:{p_section:section}});
const mutate=(action,data)=>request('/rest/v1/rpc/go_control_change',{token:session?.access_token,body:{p_action:action,p_data:data}});
const safeUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
let sync,route='',loadSeq=0,loadingView=false,lastDirty=false,busyAction=false,queuedView=false;
let legacyOwnerSession=false;
let selectedCredentialProvider='openrouter';
const catalogViews=new Map();
function btn(label,fn,cls='secondary'){const b=node('button',label,cls);b.type='button';b.onclick=async()=>{
 if(b.disabled)return;b.disabled=true;
 try{await fn(b);}catch(e){message(e.message||'تعذر تنفيذ الطلب',true);}finally{b.disabled=false;}
};return b;}
function field(label,type='text',value='',options=[]){
 const wrap=node('label',label);let input;
 if(type==='select'){input=node('select');for(const [v,t] of options){const o=node('option',t);o.value=v;input.append(o);}}
 else if(type==='textarea'){input=node('textarea');}
 else{input=node('input');input.type=type;}
 if(type==='checkbox'){input.checked=Boolean(value);wrap.className='cc-toggle';}else if(type!=='file')input.value=value??'';
 input.setAttribute("aria-label",label);wrap.append(input);return [wrap,input];
}
function form(panel,fields,action,label='حفظ'){
 const f=node('form','','cc-form'), controls={};
 for(const spec of fields){const [key,title,type,value,opts]=spec;const [wrap,input]=field(title,type,value,opts);controls[key]=input;f.append(wrap);}
 const b=node('button',label);b.type='submit';f.append(b);
 f.onsubmit=async e=>{e.preventDefault();if(b.disabled)return;b.disabled=true;busyAction=true;
 try {const values=Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.type==='checkbox'?v.checked:v.type==='file'?v.files[0]:v.value]));
 await action(values,controls);lastDirty=false;message('تم الحفظ بنجاح.');await show(true);}
 catch(e){message(e.message||'تعذر الحفظ',true);}
 finally{b.disabled=false;busyAction=false;}
 };f.oninput=()=>lastDirty=true;panel.append(f);return controls;
}
function panel(title){const p=node('section','','cc-panel');p.append(node('h3',title));root.append(p);return p;}
function pill(v){const x=String(v??'—');return node('span',x,'cc-pill '+(/^(approved|نشط|مفعّل|published|healthy|true)$/i.test(x)?'ok':/^(failed|rejected|موقوف|ملغى|false)$/i.test(x)?'bad':'wait'));}
function rowActions(...buttons){const d=node('div','','cc-actions');d.append(...buttons);return d;}
async function confirmAction(prompt,action,data){if(!await confirmChange(prompt))return;busyAction=true;try{await mutate(action,data);message('تم تنفيذ التغيير.');lastDirty=false;await show(true);}finally{busyAction=false;}}
function grid(rows,columns,actions,host=root,view=null){
 const wrap=node('div','','cc-table-wrap'),filter=node('input');filter.type='search';filter.placeholder='بحث في النتائج…';
 const info=node('span','','cc-muted'),bar=node('div','','cc-filter');bar.append(filter,info);host.append(bar,wrap);
 const table=node('table','','cc-table'),head=node('thead'),tr=node('tr');for(const [title] of columns)tr.append(node('th',title));if(actions)tr.append(node('th','الإجراءات'));
 head.append(tr);table.append(head);const body=node('tbody');table.append(body);wrap.append(table);
 let limit=view?.limit||80;if(view)filter.value=view.filter;
 function paint(){const q=filter.value.toLowerCase();const found=rows.filter(r=>Object.values(r).some(v=>String(v??'').toLowerCase().includes(q)));body.replaceChildren();
 for(const row of found.slice(0,limit)){const line=node('tr');for(const [,fn] of columns){const value=fn(row);const td=node('td');td.append(value instanceof Node?value:node('span',value??'—'));line.append(td);}if(actions){const td=node('td');td.append(actions(row));line.append(td);}body.append(line);}
 info.textContent=found.length+' نتيجة';if(!found.length){const td=node('td','لا توجد نتائج','cc-empty');td.colSpan=columns.length+(actions?1:0);const r=node('tr');r.append(td);body.append(r);}
 more.hidden=found.length<=limit;}
 const more=btn('عرض المزيد',()=>{limit+=80;if(view)view.limit=limit;paint();});host.append(more);filter.oninput=()=>{limit=80;if(view){view.limit=limit;view.filter=filter.value;}paint();};paint();
}
function mountModelCatalog(host,owner,action,caption,requestCatalog,columns,actions){
 const storageKey='gofree-model-catalog-v1:'+owner+':'+action;
 let view=catalogViews.get(storageKey);
 if(!view){
   let saved;
   try{saved=JSON.parse(localStorage.getItem(storageKey));}catch{}
   view={rows:Array.isArray(saved?.rows)?saved.rows:[],savedAt:Number(saved?.savedAt)||0,liveAt:0,filter:'',limit:80,pending:null};
   catalogViews.set(storageKey,view);
 }
 const status=node('p','','cc-muted'),results=node('div');
 status.setAttribute('role','status');
 const current=()=>host.isConnected&&session?.user?.id===owner;
 const setStatus=text=>{if(current())status.textContent=text;};
 function paint(fresh,notice=''){
   if(!current())return;
   const detail=view.rows.length
     ?view.rows.length+' نموذج'+(action==='freellm-catalog'?' • '+view.rows.filter(row=>row.status==='ready').length+' جاهز':'')
     :'لا توجد نماذج';
   setStatus(detail+(fresh?'':' • آخر قائمة محفوظة '+date(view.savedAt||null))+(notice?' • '+notice:''));
   results.replaceChildren();
   grid(view.rows,columns,row=>actions(row,fresh,setStatus),results,view);
 }
 async function refresh(){
   setStatus(view.rows.length?'جاري التحديث، والقائمة الحالية تظل ظاهرة…':'جاري الاتصال بالبوابة…');
   if(!view.pending){
     view.pending=requestCatalog({action}).then(result=>{
       if(session?.user?.id!==owner)return;
       if(!Array.isArray(result.data))throw Error('استجابة الكتالوج غير صالحة.');
       const rows=result.data.filter(r=>typeof r?.id==='string'&&typeof r?.name==='string').map(r=>action==='freellm-catalog'
         ?{id:r.id,name:r.name,platforms:r.platforms,upstream:r.upstream,category:r.category,status:r.status,approved:r.approved===true}
         :{id:r.id,name:r.name,output:r.architecture?.output_modalities?.join(', ')||'text'});
       if(!rows.length&&view.rows.length)throw Error('وصلت قائمة فارغة من المزوّد.');
       view.rows=rows;view.savedAt=view.liveAt=Date.now();
       try{localStorage.setItem(storageKey,JSON.stringify({rows,savedAt:view.savedAt}));}catch{}
     }).finally(()=>{view.pending=null;});
   }
   try{await view.pending;paint(true);}
   catch(e){view.liveAt=0;paint(false,'تعذر التحديث: '+e.message);}
 }
 host.append(status,btn(caption,refresh),results);
 if(view.savedAt)paint(Date.now()-view.liveAt<60000);
 if(Date.now()-view.liveAt>=60000&&(action==='freellm-catalog'||view.savedAt))void refresh();
}
function mountModelRoutine(callGateway,owner){
 const box=panel('استيراد وفحص الكتالوج');
 const cacheKey='gofree-model-routine-v1:'+owner;
 const runningKey=cacheKey+':run';
 let state={rows:[],savedAt:0};
 try{
   const saved=JSON.parse(localStorage.getItem(cacheKey));
   if(Array.isArray(saved?.rows))state=saved;
 }catch{}
 const textStatus=node('p','','cc-muted'),summary=node('p','','cc-muted');
 textStatus.setAttribute('role','status');summary.setAttribute('aria-live','polite');
 const results=node('div');
 const [confirmField,confirmFree]=field('مشاريع Groq المربوطة على الخطة المجانية','checkbox');
 const [recheckField,recheck]=field('إعادة فحص النماذج المتاحة','checkbox');
 const view={filter:'',limit:80};
 let busy=false, testing=false, paused=false, storageOK=true;
 const live=()=>box.isConnected&&session?.user?.id===owner;
 const pending=row=>row.eligible&&['pending','retry'].includes(row.result);
 const shouldTest=row=>pending(row)||(recheck.checked&&row.eligible&&row.result==='published');
 function save(){
   try{localStorage.setItem(cacheKey,JSON.stringify(state));}
   catch{storageOK=false;}
 }
 function render(){
   if(!live())return;
   const rows=state.rows;
   const count=condition=>rows.filter(condition).length;
   summary.textContent=rows.length
      ?rows.length+' في الكتالوج • '+count(r=>r.result==='published')+' متاح • '+count(pending)+' للفحص • '+count(r=>r.result==='failed')+' فشل • '+count(r=>!r.eligible&&r.result!=='published')+' يحتاج إعدادًا'
      :'استورد القائمة لعرض حالة كل نموذج.';
   confirmField.hidden=!rows.some(row=>shouldTest(row)&&row.provider==='groq');
   recheckField.hidden=!rows.some(row=>row.eligible&&row.result==='published');
   recheck.disabled=busy;
   run.disabled=busy||!rows.some(shouldTest);
   retry.disabled=busy||!rows.some(row=>row.eligible&&row.result==='failed');
   stop.hidden=!testing;
   importAll.disabled=busy;
   results.replaceChildren();
   if(rows.length)grid(rows,[
     ['النموذج',row=>row.name],['المزوّدون',row=>row.upstream],['التصنيف',row=>row.category],
     ['الحالة',row=>({pending:'جاهز للفحص',retry:'بانتظار الاستكمال',published:'متاح',failed:'فشل الفحص',blocked:'يحتاج إعدادًا'})[row.result]],
     ['التفاصيل',row=>row.detail||'']
   ],null,results,view);
 }
 async function withLock(work){
   if(busy||busyAction)return;
   const runLocked=async lock=>{
     if(!lock){textStatus.textContent='فيه عملية مفتوحة في تبويب تاني.';return;}
     if(!live())return;
     busy=true;paused=false;lastDirty=true;busyAction=true;render();
     try{await work();}
     finally{busy=false;testing=false;busyAction=false;render();}
   };
   if(navigator.locks)return navigator.locks.request(runningKey,{ifAvailable:true},runLocked);
   return runLocked(true);
 }
 const importAll=btn('استيراد الكتالوج كله',()=>withLock(async()=>{
   textStatus.textContent='جاري جلب الكتالوج والاتصالات…';
   const [catalog,keyList,registry]=await Promise.allSettled([
     callGateway({action:'freellm-catalog'}),callGateway({action:'provider-keys-list'}),read('models')
   ]);
   if(!live())return;
   const previous=new Map(state.rows.map(row=>[row.key,row]));
   const imported=new Map();
   const failures=[];
   const published=registry.status==='fulfilled'&&Array.isArray(registry.value)
     ?new Set(registry.value.filter(row=>row.provider==='FreeLLMAPI'&&row.enabled&&row.control_published&&!row.retired_at&&row.healthy===true&&
         (row.id.startsWith('managed/')||Date.parse(row.checked_at)>Date.now()-48*60*60*1000)).map(row=>row.id))
     :null;
   if(!published)failures.push('تعذر تحديث سجل الإتاحة');
   const write=(key,next)=>{
     const before=previous.get(key);
     const enabled=published?published.has(next.id):before?.result==='published';
     const result=enabled?'published':next.eligible
       ?(['failed','retry'].includes(before?.result)?before.result:'pending'):'blocked';
     imported.set(key,{...next,key,result,detail:enabled?'مفعّل وسليم في سجل الإتاحة':
       result==='failed'||result==='retry'?before.detail:next.detail});
   };
   if(catalog.status==='fulfilled'&&Array.isArray(catalog.value?.data)&&catalog.value.data.length){
     for(const model of catalog.value.data){
       if(typeof model?.id!=='string'||typeof model.name!=='string'||model.id.startsWith('managed/'))continue;
       const eligible=model.approved===true&&model.status==='ready'&&['text','image','audio','video'].includes(model.category);
       const upstream=model.platforms?.join('، ')||model.upstream||'FreeLLMAPI';
       const detail=eligible?'مسار مجاني معتمد':model.status==='needsKey'?'يحتاج مفتاح مزوّد أو تفعيل الاتصال':
         model.status==='exhausted'?'حصة المزوّد مستنفدة':model.approved?'المسار غير جاهز حاليًا':'التشغيل المجاني يحتاج اعتمادًا';
       write('legacy/'+model.id,{id:model.id,name:model.name,upstream,category:model.category,eligible,detail});
     }
   }else{
     failures.push('تعذر تحديث FreeLLMAPI');
     for(const row of previous.values())if(!row.connection)imported.set(row.key,{...row,eligible:false,
       result:row.result==='published'?'published':'blocked',detail:'القائمة محفوظة، حدّث المصدر للفحص'});
   }
   if(keyList.status==='fulfilled'&&Array.isArray(keyList.value?.mine)){
     const keys=keyList.value.mine.filter(key=>key.render_enabled&&['groq','openrouter'].includes(key.provider));
     const seen=new Set();
     for(const key of keys){
       if(!live())return;
       textStatus.textContent='جاري فحص اتصال '+key.label+'…';
       try{
         const response=await callGateway({action:'gateway-managed-models',credentialId:key.id});
         if(!Array.isArray(response.models))throw Error('قائمة غير صالحة');
         if(!live())return;
         for(const model of response.models){
           if(typeof model?.id!=='string'||typeof model.name!=='string')continue;
           const id='managed/'+key.provider+'/'+model.id;
           if(seen.has(id))continue;
           seen.add(id);
           write('managed/'+id,{id,model:model.id,name:model.name,connection:key.id,provider:key.provider,
              upstream:key.label,category:'text',eligible:true,detail:'نموذج نصي متاح لهذا الاتصال'});
         }
       }catch{
         failures.push('تعذر تحديث '+key.label);
         for(const row of previous.values())if(row.connection===key.id&&!imported.has(row.key))imported.set(row.key,
            {...row,eligible:false,result:row.result==='published'?'published':'blocked',detail:'الاتصال تعذر تحديثه'});
       }
     }
   }else{
     failures.push('تعذر تحديث مفاتيح المزوّدين');
     for(const row of previous.values())if(row.connection)imported.set(row.key,{...row,eligible:false,
       result:row.result==='published'?'published':'blocked',detail:'حدّث الاتصالات قبل الفحص'});
   }
   state={rows:[...imported.values()],savedAt:Date.now()};
   save();
   textStatus.textContent=(failures.length?failures.join(' • '):'تم استيراد الكتالوج وتحديث حالة النماذج.')+
      (storageOK?'':' • المتصفح تعذّر عليه حفظ التقدّم.');
 }));
 const run=btn('اختبار وإتاحة كل المؤهل',()=>withLock(async()=>{
   const queue=state.rows.filter(shouldTest);
   for(const row of queue)if(row.result==='published'){row.result='retry';row.detail='مجدول لإعادة الفحص';}
   save();
   testing=true;render();
   let completed=0;
   for(const row of queue){
     if(paused||!live())break;
     if(row.provider==='groq'&&!confirmFree.checked)continue;
     textStatus.textContent='فحص '+row.name+' • '+completed+' من '+queue.length;
     try{
       const outcome=await callGateway(row.connection
         ?{action:'gateway-managed-publish',model:row.model,credentialId:row.connection,freePlan:confirmFree.checked}
         :{action:'freellm-test',model:row.id,publish:true});
       if(outcome.retryable)throw Object.assign(Error(outcome.message||'توقف مؤقت'),{status:503});
       row.result=(row.connection?outcome.id===row.id:outcome.published===true)?'published':'failed';
       row.detail=row.result==='published'?'نجح الفحص وتمت الإتاحة':'لم ينجح اختبار التوليد';
     }catch(err){
       if(!live())break;
       const transient=[401,429,502,503,504].includes(err.status)||err.name==='TimeoutError'||err.name==='TypeError';
       row.result=transient?'retry':'failed';
       row.detail=err.message||'تعذر الفحص';
       if(transient){
         save();
         textStatus.textContent=row.detail+' • تقدر تستكمل الفحص بعد رجوع الاتصال أو تجدد الحصة.';
         return;
       }
     }
     completed++;
     save();
   }
   recheck.checked=false;
   textStatus.textContent=(paused?'تم الإيقاف بعد آخر طلب.':pendingGroq()?'أكد الخطة المجانية لاستكمال نماذج Groq.':'تمت معالجة الدفعة.')+
     (storageOK?'':' • المتصفح تعذّر عليه حفظ التقدّم.');
 }));
 const pendingGroq=()=>state.rows.some(row=>pending(row)&&row.provider==='groq'&&!confirmFree.checked);
 const retry=btn('إعادة جدولة الفاشل',()=>{
   for(const row of state.rows)if(row.eligible&&row.result==='failed'){row.result='retry';}
   save();render();textStatus.textContent='تمت إعادة النماذج الفاشلة إلى قائمة الفحص.';
 });
 const stop=btn('إيقاف بعد الطلب الحالي',()=>{paused=true;stop.hidden=true;});
 box.append(node('p','استورد القائمة كاملة. اختبر كل النماذج المؤهلة دفعة واحدة. التقدّم محفوظ في هذا المتصفح، واللوحة تنشر النماذج التي تجتاز الفحص فقط.','cc-muted'),
   rowActions(importAll,run,retry,stop),recheckField,confirmField,summary,textStatus,results);
 recheck.onchange=render;
 if(state.savedAt)textStatus.textContent='آخر استيراد '+date(state.savedAt);
 render();
}

function mountManagedModels(callGateway,owner){
 const box=panel('تفعيل نماذج من اتصال محفوظ');
 box.append(node('p','اختر اتصالًا مربوطًا بالبوابة، ثم حدّد النماذج. كل نموذج ينجح في الفحص يتاح في التطبيق لحساب المالك.','cc-muted'));
 const controls=node('div','','cc-form');
 const [connections,select]=field('الاتصال','select','',[]);
 const [plan,freePlan]=field('مشروع Groq على الخطة المجانية','checkbox');
 const status=node('p','جاري تحميل الاتصالات…','cc-muted');
 status.setAttribute('role','status');
 const results=node('div');
 let keys=[],rows=[],selected=[],active=new Set(),busy=false;
 const current=()=>keys.find(key=>key.id===select.value);
 function clear(){
   rows=[];selected=[];results.replaceChildren();
   plan.hidden=current()?.provider!=='groq';
   freePlan.checked=false;
   publish.disabled=true;
 }
 const load=btn('جلب النماذج المتاحة',async()=>{
   if(busy||!current())return;
   clear();
   busy=true;select.disabled=true;
   status.textContent='جاري جلب النماذج من المزوّد…';
   try{
     const data=await callGateway({action:'gateway-managed-models',credentialId:select.value});
     if(session?.user?.id!==owner)return;
     if(!Array.isArray(data.models))throw Error('تعذر قراءة قائمة المزوّد.');
     rows=data.models;
     lastDirty=true;
     const registry=await read('models').catch(()=>null);
     const published=Array.isArray(registry)?new Set(registry.filter(row=>row.control_published&&row.enabled&&!row.retired_at).map(row=>row.id)):null;
     active=new Set((data.active||[]).filter(id=>!published||published.has(id)));
     const fragment=document.createDocumentFragment();
     selected=rows.map(model=>{
       const id='managed/'+current().provider+'/'+model.id;
       const [wrapper,checkbox]=field(model.name===model.id?model.id:model.name+' • '+model.id,'checkbox');
       const row=node('div','','cc-panel');
       row.append(wrapper,node('small',active.has(id)?'متاح في التطبيق':'','cc-muted'));
       checkbox.onchange=()=>{publish.disabled=!selected.some(item=>item.checkbox.checked);};
       fragment.append(row);
       return {model,checkbox,row,id};
     });
     results.replaceChildren(fragment);
     status.textContent=rows.length?rows.length+' نموذج متاح للفحص':'الاتصال لا يعرض نماذج نصية مدعومة حاليًا.';
   }catch(error){status.textContent=error.message||'تعذر جلب النماذج.';}
   finally{busy=false;select.disabled=false;}
 });
 const publish=btn('اختبار وإتاحة المحدد',async()=>{
   if(busy||!current())return;
   if(current().provider==='groq'&&!freePlan.checked){
     status.textContent='أكد أن مشروع Groq على الخطة المجانية قبل الاختبار.';
     freePlan.focus();
     return;
   }
   const batch=selected.filter(item=>item.checkbox.checked);
   if(!batch.length)return;
   lastDirty=true;busyAction=true;busy=true;select.disabled=true;load.disabled=true;freePlan.disabled=true;
   for(const item of selected)item.checkbox.disabled=true;
   let succeeded=0,failed=0,remaining=0;
   try{
     for(const [index,item] of batch.entries()){
       if(session?.user?.id!==owner)break;
       status.textContent='جاري فحص '+(index+1)+' من '+batch.length+' • '+item.model.name;
       const label=item.row.querySelector('small');
       try{
         await callGateway({action:'gateway-managed-publish',credentialId:select.value,freePlan:freePlan.checked,model:item.model.id});
         item.checkbox.checked=false;
         label.textContent='نجح الفحص وتمت الإتاحة في التطبيق.';
         succeeded++;
       }catch(error){
         label.textContent=error.message||'فشل الفحص.';
         if(error.status===429){remaining=batch.length-index;break;}
         failed++;
       }
     }
     status.textContent='تمت إتاحة '+succeeded+' • تعذر فحص '+failed+(remaining?' • '+remaining+' في الانتظار. حاول مرة أخرى بعد دقيقة.':'');
   }finally{
     for(const item of selected)item.checkbox.disabled=false;
     select.disabled=false;load.disabled=false;freePlan.disabled=false;busyAction=false;busy=false;
   }
 });
 load.disabled=true;publish.disabled=true;plan.hidden=true;
 select.onchange=()=>{clear();load.disabled=!current();status.textContent=current()?'اضغط جلب النماذج المتاحة.':'اختر اتصالًا.';};
 controls.append(connections,plan,load,publish);
 box.append(controls,status,results);
 void callGateway({action:'provider-keys-list'}).then(data=>{
   if(session?.user?.id!==owner)return;
   keys=(data.mine||[]).filter(key=>key.render_enabled&&['groq','openrouter'].includes(key.provider));
   const placeholder=node('option','اختر اتصالًا');placeholder.value='';
   select.replaceChildren(placeholder);
   for(const key of keys){const item=node('option',key.label+' • '+(key.provider==='groq'?'Groq':'OpenRouter'));item.value=key.id;select.append(item);}
   if(keys.length===1){select.value=keys[0].id;select.onchange();}
   else status.textContent=keys.length?'اختر اتصالًا.':'اربط اتصال Groq أو OpenRouter من صفحة مفاتيح المزوّدين أولًا.';
 }).catch(()=>{status.textContent='تعذر تحميل الاتصالات المحفوظة. حدّث الصفحة وحاول مجددًا.';});
}

function cards(data){const names={users:'المستخدمون',active_users:'حسابات غير موقوفة',vip:'VIP نشط',pending_vip:'طلبات VIP',models:'نماذج مفعّلة',healthy:'نماذج سليمة بالفحص',publications:'عمليات نشر',failed_publications:'نشر فاشل',pending_requests:'طلبات معلقة',devices:'أجهزة مرتبطة',usage:'عمليات مستهلكة'};
 const g=node('div','','cc-grid');for(const [key,label] of Object.entries(names)){const c=node('article','','cc-stat');c.append(node('span',label,'cc-muted'),node('b',data[key]??0));g.append(c);}root.append(g);}
function chart(data){const p=panel('الاستخدام خلال آخر 30 يومًا'),c=node('div','','cc-chart');const entries=data.daily_usage||[];const max=Math.max(1,...entries.map(x=>Number(x.operations)));
 for(const x of entries){const b=node('div','','cc-bar');b.style.height=Math.max(4,Number(x.operations)*110/max)+'px';b.title=x.day+' : '+x.operations;c.append(b);}if(!entries.length)c.append(node('p','لا توجد بيانات استخدام مسجلة.','cc-muted'));p.append(c);}
function userOptions(rows){return [['','اختر حسابًا'],...rows.filter(r=>!r.suspended).map(r=>[r.id,(r.email||r.id)])];}
function dateLocal(v){const d=v?new Date(v):new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
const trialRequest=(action,data={})=>request('/rest/v1/rpc/go_trial_admin',{
 token:session?.access_token,body:{p_action:action,p_data:data}
});
function trialLocalDate(value){
 if(!value)return '';
 const dateValue=new Date(value);
 return new Date(dateValue.getTime()-dateValue.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
function trialFold(container,title){
 const fold=node('details','','cc-card');fold.append(node('summary',title));container.append(fold);return fold;
}
function trialGroupForm(container,group,credentials){
 const host=trialFold(container,group?'مجموعة '+group.id+' · '+group.label:'إنشاء مجموعة');
 const list=trialFold(host,'اتصالات المزوّدين');
 const choices=new Map();
 for(const entry of credentials){
   const [wrap,input]=field(entry.provider+' · '+entry.label,'checkbox',group?.keys.includes(entry.id));
   choices.set(entry.id,input);list.append(wrap);
 }
 if(!credentials.length)list.append(node('p','احفظ اتصال المزوّد من تبويب مفاتيح المزوّدين أولًا.','cc-muted'));
 form(host,[['label','اسم المجموعة','text',group?.label||''],['available','إتاحة المجموعة للتخصيص','checkbox',group?.available||false]],
   values=>trialRequest('group_save',{id:group?.id,...values,keys:[...choices].filter(([,box])=>box.checked).map(([id])=>id)}));
}
async function renderTrials(){
 const data=await trialRequest('read');
 const cfg=data.configuration;
 const settings=panel('إعدادات التجربة');
 settings.append(node('p',cfg.enrollment_enabled?'التسجيل الجديد مفتوح.':'التسجيل الجديد متوقف حتى تجهيز التحقق بالبريد والجوال.','cc-muted'));
 form(settings,[
   ['trial_days','مدة التجربة الافتراضية بالأيام','number',cfg.trial_days],
   ['telegram_handle','اسم مستخدم الدعم في تليجرام بدون @','text',cfg.telegram_handle||''],
   ['ads_requested','إعلانات التطبيق بعد ربط مزوّد الإعلانات','checkbox',cfg.ads_requested]
 ],values=>trialRequest('settings',{...values,trial_days:Number(values.trial_days)}));
 settings.append(node('p','إعداد الإعلانات محفوظ للتجهيز. تشغيل الإعلانات يحتاج ربط مزوّد ونشر إصدار يدعمه.','cc-muted'));
 const groups=panel('المجموعات');
 trialGroupForm(groups,null,data.credentials);
 for(const group of data.groups)trialGroupForm(groups,group,data.credentials);
 const members=panel('المستخدمون وصلاحيات التجربة');
 if(!data.members.length)members.append(node('p','مفيش مستخدمين مفعّلين بالتجربة.','cc-muted'));
 const search=node('input');search.type='search';search.placeholder='بحث بالبريد أو رقم الجوال';
 const list=node('div');members.append(search,list);
 function draw(){
   list.replaceChildren();
   const query=search.value.trim().toLowerCase();
   for(const member of data.members.filter(item=>!query||item.email.includes(query)||item.phone.includes(query))){
     const host=trialFold(list,member.email+' · '+member.phone);
     host.append(node('p','المجموعة '+(member.group_id||'في الانتظار')+' · '+date(member.expires_at),'cc-muted'));
     if(member.contact_only)host.append(node('p','تسجيل مباشر. البريد والجوال بيانات تواصل غير موثّقة.','cc-muted'));
     form(host,[
       ['expires_at','موعد نهاية إتاحة المجموعة','datetime-local',trialLocalDate(member.expires_at)],
       ['blocked','إيقاف صلاحيات المجموعة','checkbox',member.blocked],
       ['models','إتاحة نماذج المجموعة','checkbox',member.models],
       ['manus','إتاحة Manus عند دعم الربط المُدار','checkbox',member.manus],
       ['muse','إتاحة Muse عند دعم الربط المُدار','checkbox',member.muse],
     ],values=>{
       const {expires_at,...switches}=values;
       const expiry=expires_at&&expires_at!==trialLocalDate(member.expires_at)?{expires_at:new Date(expires_at).toISOString()}:{};
       return trialRequest('member_save',{user_id:member.user_id,...switches,...expiry});
     });
     form(host,[
       ['hidden','إخفاء رسالة طلب النماذج والخدمات عند الدخول','checkbox',member.services_notice_hidden_by_admin],
     ],({hidden})=>request('/rest/v1/rpc/go_services_notice_admin',{
       token:session?.access_token,body:{p_user:member.user_id,p_hidden:hidden},
     }));
     if(member.group_id){
       host.append(btn('إنهاء التجربة وتحرير المجموعة',async()=>{
         if(!confirm('إنهاء التجربة وتحرير هذه المجموعة لإعادة تخصيصها؟'))return;
         await trialRequest('member_save',{user_id:member.user_id,blocked:true,expires_at:new Date().toISOString()});
         await show(true);
       }));
     }
   }
 }
 search.oninput=draw;draw();
}
const bridgeAccountsUrl='https://wzyxqvbqesfuraskssad.supabase.co/functions/v1/bridge-accounts-admin';
const bridgeErrors={
 sign_in_required:'سجّل دخولك مرة أخرى.',
 owner_required:'هذا التبويب متاح للمالك فقط.',
 mfa_required:'يلزم التحقق بخطوتين لإدارة حسابات الربط.',
 email_exists:'البريد مسجّل بالفعل في مشروع الربط.',
 email_address_invalid:'أدخل بريدًا إلكترونيًا صالحًا.',
 weak_password:'اختر كلمة سر من 12 حرفًا على الأقل وبحد أقصى 72 بايت.',
 same_password:'اختر كلمة سر مختلفة.',
 account_unavailable:'حساب الربط غير متاح.',
};
async function bridgeAccountRequest(values){
 const token=session?.access_token;
 if(!token)throw Error(bridgeErrors.sign_in_required);
 let response;
 try{
   response=await fetch(bridgeAccountsUrl,{
     method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
     body:JSON.stringify(values),signal:AbortSignal.timeout(45000),
   });
 }catch{throw Error('تعذر الاتصال بخادم حسابات الربط.');}
 const result=await response.json().catch(()=>null);
 if(!response.ok||!result)throw Error(bridgeErrors[result?.error]||'تعذر تنفيذ العملية على خادم الربط.');
 return result;
}
async function showBridgeAccounts(){
 const host=panel('إدارة حسابات ربط ChatGPT');
 const status=node('p','','cc-muted'),results=node('div');
 status.setAttribute('role','status');
 host.append(node('p','أضف حسابًا مستقلًا للربط بين ChatGPT والموبايل، أو عدّل بيانات الدخول لحساب موجود.','cc-muted'),status);
 const currentUser=session?.user?.id;
 const live=()=>host.isConnected&&session?.user?.id===currentUser;
 let page=1;
 async function loadAccounts(targetPage){
   const result=await bridgeAccountRequest({action:'list',page:targetPage});
   if(!live())return;
   if(!Array.isArray(result.accounts))throw Error('تعذر قراءة حسابات الربط.');
   page=targetPage;
   status.textContent='';
   results.replaceChildren();
   for(const account of result.accounts){
     const details=node('details','','cc-card');
     const email=node('bdi',account.email);
     const summary=node('summary');summary.append(email);
     details.append(summary);
     const emailForm=form(details,[['email','البريد الجديد','email',account.email]],async values=>{
       await bridgeAccountRequest({action:'email',id:account.id,email:values.email});
     },'تغيير البريد');
     emailForm.email.required=true;
     emailForm.email.dir='ltr';
     const passwordForm=form(details,[['password','كلمة سر جديدة','password','']],async (values,controls)=>{
       try{await bridgeAccountRequest({action:'password',id:account.id,password:values.password});}
       finally{controls.password.value='';}
     },'تعيين كلمة سر جديدة');
     Object.assign(passwordForm.password,{required:true,minLength:12,autocomplete:'new-password'});
     results.append(details);
   }
   if(!result.accounts.length)results.append(node('p','لا توجد حسابات ربط في هذه الصفحة.','cc-muted'));
   const previous=btn('السابق',()=>loadAccounts(page-1)),next=btn('التالي',()=>loadAccounts(page+1));
   previous.disabled=page===1;
   next.disabled=!result.hasMore;
   results.append(rowActions(previous,next));
 }
 try{await loadAccounts(1);}
 catch(error){
   if(!live())return;
   status.textContent=error.message;
   if(error.message===bridgeErrors.mfa_required){
     host.append(btn('تأكيد التحقق بخطوتين',async()=>{
       await ensureAdminMfa();
       if(currentAal()!=='aal2')await enrollAdminMfa();
       await show(true);
     }));
   }
   return;
 }
 if(!live())return;
 const controls=form(host,[['email','بريد حساب الربط','email',''],['password','كلمة المرور','password','']],async (values,fields)=>{
   try{await bridgeAccountRequest({action:'create',email:values.email,password:values.password});}
   finally{fields.password.value='';}
 },'إضافة حساب ربط');
 controls.email.required=true;
 controls.email.dir='ltr';
 Object.assign(controls.password,{required:true,minLength:12,autocomplete:'new-password'});
 host.append(results);
}
const sections={
 'bridge-accounts':showBridgeAccounts,
 trials:renderTrials,
 operators:()=>GoMemberAdmin.renderExtra(panel('درجات وصلاحيات المتحكمين'),'operators'),
 telegram:()=>GoMemberAdmin.renderExtra(panel('تنبيهات تسجيل الأعضاء'),'telegram'),
 'operator-profile':()=>GoMemberAdmin.renderExtra(panel('تعديل بيانات المتحكم'),'operator-profile'),
 async overview(){const d=await read('overview');cards(d);chart(d);const p=panel('حالة النشر حسب المنصة');grid(d.social||[],[['المنصة',r=>r.provider],['الحالة',r=>pill(r.status)],['العدد',r=>r.total]],null,p);},
 async reports(){await sections.overview();const p=panel('تصدير ملخص الإحصائيات');p.append(btn('تصدير CSV',async()=>{const d=await read('overview');const text=['metric,value',...Object.entries(d).filter(([,v])=>!Array.isArray(v)).map(([k,v])=>k+','+v)].join('\n');const a=node('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/csv'}));a.download='GO-FREE-report.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}));},
 async requests(){const rows=await read('requests');const p=panel('طلبات التسجيل الجديدة بالبريد');grid(rows,[['الحساب',r=>r.email],['الطلب',r=>date(r.requested_at)],['الحالة',r=>pill(r.status)]],r=>r.status==='pending'?rowActions(btn('قبول',()=>confirmAction('قبول الحساب؟','enroll_decide',{user_id:r.user_id,approve:true,quota:0})),btn('رفض',()=>confirmAction('رفض الطلب؟','enroll_decide',{user_id:r.user_id,approve:false}))):node('span','—'),p);},
 async devices(){
  const rows=await read('devices');
  const states={active:'نشط',frozen:'مجمّد',deleted:'في سلة الأجهزة',deregistered:'أُلغي التسجيل'};
  const status=r=>r.device_state||(r.revoked?'frozen':'active');
  const p=panel('إدارة الأجهزة');
  p.append(node('p','التجميد والحذف القابل للاستعادة يوقفان الوصول. إلغاء تسجيل الجهاز يحرر ربطه ويُبقي الحساب ورقم الجوال قائمين.','cc-muted'));
  grid(rows,[['الحساب',r=>r.email],['الجوال',r=>r.phone],['النوع',r=>r.is_primary?'مالك أساسي':r.role],
    ['الجهاز',r=>r.label||r.device_id.slice(0,12)],['الإصدار',r=>r.version],['آخر اتصال',r=>date(r.last_seen)],
    ['الحالة',r=>pill(states[status(r)])]],r=>{
    const data={user_id:r.user_id,device_id:r.device_id};
    const state=status(r);
    if(state==='deregistered')return node('span','متاح للتسجيل من جديد','cc-muted');
    const action=(label,prompt,name)=>btn(label,()=>confirmAction(prompt,name,data));
    if(!r.device_state)return rowActions(state==='frozen'?
      action('فك التجميد','استعادة هذا الجهاز؟','device_restore'):
      action('تجميد الجهاز','تجميد وصول هذا الجهاز؟','device_revoke'));
    const options=[
      state==='active'?action('تجميد الجهاز','تجميد وصول هذا الجهاز؟','device_revoke'):
        action(state==='frozen'?'فك التجميد':'استعادة من السلة',
          r.previous_state==='frozen'?'استعادة الجهاز إلى حالة التجميد؟':'استعادة هذا الجهاز؟','device_restore'),
      action('إلغاء تسجيل الجهاز','إلغاء ربط هذا الجهاز وإتاحة تسجيله من جديد؟ سيظل الحساب ورقم الجوال قائمين.','device_deregister')
    ];
    if(state!=='deleted')options.splice(1,0,action('نقل إلى سلة الأجهزة','حذف الجهاز إلى السلة القابلة للاستعادة؟','device_delete'));
    return rowActions(...options);
  },p);
 },
 async vip(){const rows=await read('vip');grid(rows,[['الحساب',r=>r.email],['الحالة',r=>pill(r.status==='approved'&&Date.parse(r.expires_at)<=Date.now()?'expired':r.status)],['الحصة الإضافية',r=>r.added_quota],['تاريخ الطلب',r=>date(r.requested_at)],['الانتهاء',r=>date(r.expires_at)]],r=>{
 if(r.status==='pending'){const bonus=node('input');bonus.type='number';bonus.min=1;bonus.max=1000000;bonus.value=100;bonus.setAttribute('aria-label','الحصة الإضافية');const days=node('input');days.type='number';days.min=1;days.max=365;days.value=30;days.setAttribute('aria-label','المدة بالأيام');
 const d=node('div');d.append(bonus,days,rowActions(btn('قبول',()=>confirmAction('تفعيل VIP بالرصيد والمدة المحددين؟','vip_decide',{user_id:r.user_id,approve:true,bonus:Number(bonus.value),days:Number(days.value)})),btn('رفض',()=>confirmAction('رفض طلب VIP؟','vip_decide',{user_id:r.user_id,approve:false}))));return d;}
 return r.status==='approved'?rowActions(btn('إلغاء الاشتراك',()=>confirmAction('إلغاء اشتراك VIP؟','vip_revoke',{user_id:r.user_id}))):node('span','—');});},
 async 'provider-keys'(){
 const api=body=>request('/functions/v1/office-run',{token:session?.access_token,body});
 const [data,users]=await Promise.all([api({action:'provider-keys-list',includeGrants:true}),read('users')]);
 const p=panel('مفاتيح المزوّدين');
 p.append(node('p','اختر المزوّد واحفظ مفتاحه. للمزوّدين الداعمين، اختر «ربط ببوابة Render» عند الحفظ أو من الاتصال المحفوظ.','cc-muted'));
 const availableUsers=users.filter(u=>!u.suspended&&u.verified&&u.id!==session?.user?.id);
 const known=new Map(data.providers.map(v=>[v.id,v]));
 const counts=new Map();
 const discovered=await api({action:'freellm-catalog'}).catch(()=>null);
 for(const model of discovered?.data||[]){
  const routes=model.platforms?.length?model.platforms:[model.upstream];
  for(const id of routes){
   if(!id||id==='freellmapi')continue;
   counts.set(id,(counts.get(id)||0)+1);
   if(!known.has(id))known.set(id,{id,runnable:false});
  }
 }
 for(const row of data.mine)if(!known.has(row.provider))known.set(row.provider,{id:row.provider,runnable:false});
 const [providerField,byProvider]=field('المزوّد','select','',[]),details=node('div');
 p.append(providerField,details);
 const displayName=provider=>provider.label||({openrouter:'OpenRouter',groq:'Groq',google:'Gemini',cloudflare:'Cloudflare'}[provider.id]||provider.id);
 const names=new Map(availableUsers.map(u=>[u.id,u.email]));
 function showProvider(provider){
  selectedCredentialProvider=provider.id;
  details.replaceChildren(node('h4',displayName(provider)));
  if(provider.manual){
   const entry=node('form','','cc-form');
   const [labelField,label]=field('اسم الاتصال (اختياري)','text');label.maxLength=80;
   const [keyField,key]=field('مفتاح API','password');key.required=true;key.maxLength=1024;key.dir='ltr';key.autocomplete='off';
   const [accountField,account]=field('معرّف حساب Cloudflare','text');account.required=Boolean(provider.accountId);account.maxLength=32;account.dir='ltr';
   const save=node('button','حفظ مفتاح API');save.type='submit';
   const [renderField,renderLink]=field('ربط ببوابة Render','checkbox');
   entry.append(labelField);
   if(provider.accountId)entry.append(accountField);
   entry.append(keyField);
   if(provider.render)entry.append(renderField);
   entry.append(save);
   entry.oninput=()=>lastDirty=true;
   entry.onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled||!key.value.trim())return;
    save.disabled=true;byProvider.disabled=true;busyAction=true;
    try{
     const result=await api({action:'provider-key-save',provider:provider.id,key:key.value,
      label:label.value,render:provider.render===true&&renderLink.checked,...(provider.accountId?{accountId:account.value}:{})});
     key.value='';lastDirty=false;
     message(provider.render&&renderLink.checked?'تم حفظ المفتاح. بوابة Render هتستلمه في التحديث القادم.'
       :result.verified?'تم التحقق من المفتاح وحفظه.':'تم حفظ المفتاح مشفّرًا. تشغيل نماذجه يحتاج دعم المسار واعتماد النموذج.');
     if(entry.isConnected)await show(true);
    }catch(error){if(entry.isConnected)message(error.message,true);}
    finally{save.disabled=false;byProvider.disabled=false;busyAction=false;}
   };
   details.append(entry);
   if(!provider.runnable&&!provider.render)details.append(node('p','حفظ المفتاح يربطه بحسابك. تشغيل النماذج يحتاج مسارًا معتمدًا.', 'cc-muted'));
   if(provider.keyless)details.append(node('p','المفتاح اختياري للمسارات التي تدعم الاستخدام بدون حساب.','cc-muted'));
  }
  if(provider.oauth||(!provider.manual&&provider.id==='openrouter'&&provider.runnable)){
   const [caption,label]=field('اسم الاتصال (اختياري)','text');label.maxLength=80;details.append(caption);
   details.append(btn('ربط حساب جديد',async()=>{
    const popup=window.open('about:blank','_blank');
    try{
     lastDirty=true;
     const result=await api({action:'provider-key-oauth-start',provider:provider.id,label:label.value});
     const target=new URL(result.url);if(target.origin!=='https://openrouter.ai')throw Error('رابط التفويض غير صالح');
     if(!popup)throw Error('اسمح بفتح نافذة الربط في المتصفح.');
     popup.opener=null;popup.location.href=target.href;
     status.textContent='أكمل الموافقة في نافذة OpenRouter. بنحدّث مفاتيحك تلقائيًا.';
     for(let attempt=0;attempt<100&&details.isConnected;attempt++){
      await new Promise(resolve=>setTimeout(resolve,3000));
      const answer=await api({action:'provider-key-oauth-status',keyId:result.keyId});
      if(answer.connected){lastDirty=false;await show(true);return;}
      if(popup.closed)break;
     }
     status.textContent='لو انتهيت من الموافقة، حدّث الصفحة لعرض الاتصال.';
    }catch(err){popup?.close();throw err;}finally{lastDirty=false;}
   }));
  }
  const status=node('p','','cc-muted');details.append(status);
  const mine=data.mine.filter(k=>k.provider===provider.id);
  for(const key of mine){
   const group=node('div','','cc-panel');
   group.append(node('h4',key.label));
   if(provider.render){
     const state=node('p',key.render_enabled?'الربط مفعّل. افحص الحالة للتأكد من استلام المفتاح.':'الربط غير مفعّل.','cc-muted');
     state.setAttribute('role','status');
     group.append(state,btn(key.render_enabled?'إيقاف الربط ببوابة Render':'ربط ببوابة Render',async()=>{
       await api({action:'provider-key-render-link',keyId:key.id,enabled:!key.render_enabled});
       message(key.render_enabled?'اتوقف الربط. Render هيطبّق الإيقاف في التحديث القادم.':'اتفعّل الربط. Render هتستلم المفتاح في التحديث القادم.');
       await show(true);
     }),btn('فحص حالة Render',async()=>{
       const result=await api({action:'provider-key-render-status'});
       const imported=result.keys?.find(row=>row.id===key.id);
       state.textContent=imported
         ?imported.status==='healthy'?'Render استلم المفتاح والمزوّد قبله.':key.render_enabled?'Render استلم المفتاح. فحص المزوّد لسه ما أكدش صلاحيته.':'Render لسه بيطبّق إيقاف الربط.'
         :key.render_enabled?'Render لسه ما استلمش المفتاح. افحص بعد التحديث القادم.':'المفتاح غير مستخدم في Render.';
     }));
   }
   if(provider.check)group.append(btn('فحص المفتاح',async()=>{
    await api({action:'provider-key-check',keyId:key.id});message('المزوّد قبل المفتاح.');
   }));
   const callAndUpdate=async(action,userId)=>{await api({action,keyId:key.id,userId});await show(true);};
   if(provider.runnable){
    const [caption,pick]=field('امنح مستخدمًا صلاحية الاستخدام','select','',userOptions(availableUsers));
    group.append(caption,btn('منح صلاحية',async()=>{if(!pick.value)throw Error('اختر المستخدم أولًا.');await callAndUpdate('provider-key-grant',pick.value);}));
   }
   for(const grant of data.grants.filter(g=>g.keyId===key.id)){
    group.append(rowActions(node('span',names.get(grant.userId)||grant.userId),
      btn('سحب الصلاحية',()=>callAndUpdate('provider-key-revoke',grant.userId))));
   }
   group.append(btn('إزالة الاتصال',async()=>{if(await confirmChange('إزالة الاتصال وسحب صلاحيات استخدامه؟'))await callAndUpdate('provider-key-remove');}));
   details.append(group);
  }
  if(!mine.length)details.append(node('p','لا توجد اتصالات لهذا المزوّد.','cc-muted'));
 }
 const selected=Array.from(known.values()).sort((a,b)=>displayName(a).localeCompare(displayName(b)));
 for(const provider of selected){
  const name=displayName(provider);
  const option=node('option',counts.has(provider.id)?name+' ('+counts.get(provider.id)+')':name);
  option.value=provider.id;byProvider.append(option);
 }
 const initial=known.get(selectedCredentialProvider)||selected[0];
 if(initial){byProvider.value=initial.id;showProvider(initial);}
 byProvider.onchange=()=>{lastDirty=false;showProvider(known.get(byProvider.value));};
 },
 async models(){
 const owner=session?.user?.id;
 if(!owner)return;
 let registryUnavailable=false;
 const rows=await read('models').catch(()=>{registryUnavailable=true;return [];});
 if(session?.user?.id!==owner)return;
 const callGateway=async body=>{
   const token=session?.user?.id===owner?session.access_token:null;
   if(!token)throw Error('سجّل الدخول من جديد.');
   const response=await fetch(server+'/functions/v1/office-run',{method:'POST',headers:{apikey:publicKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(['freellm-test','gateway-managed-publish','gateway-managed-models'].includes(body.action)?95000:30000)});
   const result=await response.json();
   if(!response.ok)throw Object.assign(Error(result.message||'تعذر الاتصال'),{status:response.status});
   return result;
 };
 mountModelRoutine(callGateway,owner);
 mountManagedModels(callGateway,owner);
 if(registryUnavailable)root.append(node('p','تعذر تحديث سجل النماذج المفعّلة. يمكنك مراجعة كتالوج المزوّدين أدناه.','cc-muted'));const p=panel('إضافة أو تعديل نموذج');
 p.append(node('p','الكتالوج في التطبيق فارغ إلى أن يتم نشر نموذج من هنا. تأكد من مجانية النموذج وإتاحته لدى المزوّد.','cc-muted'));
 const category=[['text','نصوص'],['image','صور'],['video','فيديو'],['audio','صوت'],['animation','أنيميشن'],['cartoon','كرتون'],['tracking','متابعة الأعمال']];
 const input=form(p,[['id','معرّف النموذج','text',''],['provider','المزوّد','text','OpenRouter'],['label','الاسم الظاهر','text',''],['category','التصنيف','select','text',category],['free_verified','تم التأكد من أن النموذج مجاني','checkbox',false],['enabled','إتاحته في التطبيق','checkbox',false],['vip_only','خاص بمشتركي VIP','checkbox',false]],async v=>{if(!v.id||!v.label||!v.provider)throw Error('أكمل بيانات النموذج.');if(rows.some(m=>m.id===v.id&&m.provider!==v.provider))throw Error('معرّف النموذج مستخدم لدى مزوّد آخر.');await mutate('model_save',v);});
 const gateway=panel('بوابة FreeLLMAPI الشخصية');
 const labelStatus={ready:'جاهز',needsKey:'يحتاج مفتاح أو تفعيل',exhausted:'الحصة مستنفدة',unknown:'غير معروف'};
 mountModelCatalog(gateway,owner,'freellm-catalog','تحديث الكتالوج وحالة الاستخدام',callGateway,
   [['النموذج',r=>r.name],['المعرّف',r=>r.id],['المزوّدون',r=>r.platforms?.length?r.platforms.join('، '):r.upstream],['التصنيف',r=>r.category],['الحالة',r=>pill(labelStatus[r.status]||'غير معروف')],['اعتماد مجاني',r=>r.approved?'معتمد':'غير معتمد']],
   (r,fresh,setStatus)=>{
     const choose=btn('اختيار',()=>{
       if(registryUnavailable)throw Error('حدّث سجل النماذج أولًا للتحقق من المعرّف.');
       if(rows.some(m=>m.id===r.id&&m.provider!=='FreeLLMAPI'))throw Error('المعرّف مستخدم بالفعل لدى مزوّد آخر. لن يتم استبداله.');
       input.id.value=r.id;input.label.value=r.name;input.provider.value='FreeLLMAPI';input.category.value=['text','image','audio','video'].includes(r.category)?r.category:'text';
       input.free_verified.checked=Boolean(r.approved);input.enabled.checked=false;input.vip_only.checked=false;p.scrollIntoView({behavior:'smooth'});lastDirty=true;
     });
     const test=btn('اختبار وإتاحة',async()=>{
       if(busyAction)return;
       busyAction=true;
       try{
         const answer=await callGateway({action:'freellm-test',model:r.id,publish:true});
         setStatus(r.name+' • '+(answer.published?'نجح الفحص وتمت الإتاحة':'فشل الفحص'));
       }finally{busyAction=false;}
     });
     choose.disabled=!fresh||registryUnavailable;
     test.disabled=!fresh||!r.approved||r.status!=='ready'||r.id.startsWith('managed/');
     return rowActions(choose,test);
   });
 const search=panel('استكشاف النماذج المجانية على OpenRouter');
 mountModelCatalog(search,owner,'openrouter-catalog','جلب الكتالوج المجاني',callGateway,
   [['النموذج',r=>r.name],['المعرّف',r=>r.id],['المخرجات',r=>r.output]],(r,fresh)=>{
     const choose=btn('اختيار',()=>{
       if(registryUnavailable)throw Error('حدّث سجل النماذج أولًا للتحقق من المعرّف.');
       input.id.value=r.id;input.label.value=r.name;input.provider.value='OpenRouter';input.category.value=r.output.includes('image')?'image':'text';input.free_verified.checked=true;input.enabled.checked=false;input.vip_only.checked=false;lastDirty=true;
     });
     choose.disabled=!fresh||registryUnavailable;
     return choose;
   });
 grid(rows,[['النموذج',r=>r.label],['المزوّد',r=>r.provider],['التصنيف',r=>r.category],['الظهور',r=>pill(r.control_published&&r.enabled&&!r.retired_at?'مفعّل':'غير منشور')],['الفحص',r=>r.healthy===true?pill('healthy'):r.healthy===false?pill('failed'):'غير مختبر']],r=>rowActions(btn('تعديل',()=>{for(const k of ['id','provider','label','category'])input[k].value=r[k];input.free_verified.checked=r.free_verified;input.enabled.checked=r.enabled&&r.control_published;input.vip_only.checked=r.control_vip_only;p.scrollIntoView({behavior:'smooth'});lastDirty=true;}),btn('إزالة من التطبيق',()=>confirmAction('إيقاف النموذج وإخفاؤه مع الحفاظ على السجل؟','model_disable',{id:r.id}))))},
 async social(){const d=await read('social');const p=panel('الاتصالات المسجلة');grid(d.connections||[],[['المنصة',r=>r.provider],['الحسابات المرتبطة',r=>r.connected_accounts]],null,p);const h=panel('سجل النشر');grid(d.publications||[],[['المستخدم',r=>r.email],['المنصة',r=>r.provider],['العنوان',r=>r.title],['الحالة',r=>pill(r.status)],['آخر تحديث',r=>date(r.updated_at)]],null,h);},
 async releases(){const rows=await read('releases');const p=panel('إدارة الإصدار وموعد الإتاحة');p.append(node('p','أدخل رابط APK موقّع ومتاح عبر HTTPS. النشر العام يتزامن مع موقع التنزيلات تلقائيًا؛ VIP يظهر له الإصدار في الموعد المحدد.','cc-muted'));
 const input=form(p,[['version','الإصدار','text',''],['build','رقم البناء','number',''],['url','رابط APK','url',''],['vip_at','إتاحة VIP','datetime-local',dateLocal()],['public_at','إتاحة للجميع','datetime-local',dateLocal()],['sha256','بصمة SHA-256 (اختياري)','text',''],['notes','ملاحظات التحديث','textarea',''],['listed','منشور / مجدول','checkbox',false]],async v=>{if(!safeUrl(v.url)||!v.version||Number(v.build)<1)throw Error('أدخل الإصدار ورابط التحميل ورقم البناء.');v.build=Number(v.build);v.vip_at=new Date(v.vip_at).toISOString();v.public_at=new Date(v.public_at).toISOString();if(Date.parse(v.public_at)<Date.parse(v.vip_at))throw Error('تاريخ الإتاحة العامة يجب ألا يسبق VIP.');await mutate('release_save',v);});
 const uploadPanel=panel('رفع APK رسمي إلى التخزين العام');
 uploadPanel.append(node('p','الملف المرفوع هنا يصبح عامًا لمن لديه الرابط. لا تستخدم هذا الخيار للنسخ السرية أو المخصّصة لـ VIP فقط. بعد رفعه، احفظ بيانات الإصدار من النموذج أعلاه.','cc-muted'));
 const [fileLabel,apk]=field('ملف APK موقّع','file');apk.accept='.apk,application/vnd.android.package-archive';uploadPanel.append(fileLabel);
 uploadPanel.append(btn('رفع APK عام وحساب البصمة',async()=>{
   const file=apk.files[0];if(!file||!file.name.toLowerCase().endsWith('.apk')||file.size>52428800)throw Error('اختر APK حتى 50 MiB.');
   if(!await confirmChange('رفع هذا الملف إلى تخزين عام؟'))return;
   const name=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
   const path=crypto.randomUUID()+'/'+name;
   const response=await fetch(server+'/storage/v1/object/go-public-apks/'+path,{method:'POST',headers:{apikey:publicKey,Authorization:'Bearer '+session.access_token,'Content-Type':'application/vnd.android.package-archive','x-upsert':'false'},body:file});
   if(!response.ok)throw Error('تعذر رفع APK (HTTP '+response.status+').');
   const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
   input.sha256.value=[...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
   input.url.value=server+'/storage/v1/object/public/go-public-apks/'+path;
   lastDirty=true;p.scrollIntoView({behavior:'smooth'});message('تم رفع APK. احفظ الإصدار لتحديث صفحة التنزيلات.');
 }));
 grid(rows,[['الإصدار',r=>r.version],['البناء',r=>r.build],['VIP',r=>date(r.vip_at)],['عام',r=>date(r.public_at)],['الحالة',r=>pill(r.listed?'مفعّل':'مخفي')]],r=>rowActions(btn('تعديل',()=>{for(const k of ['version','build','sha256','notes'])input[k].value=r[k]||'';input.url.value=r.release_url;input.vip_at.value=dateLocal(r.vip_at);input.public_at.value=dateLocal(r.public_at);input.listed.checked=r.listed;p.scrollIntoView({behavior:'smooth'});lastDirty=true;}),btn('إخفاء',()=>confirmAction('إخفاء الإصدار من قوائم التنزيل؟','release_hide',{version:r.version}))));},
 async downloads(){const d=await read('settings');const p=panel('إعدادات موقع التنزيلات');const s=d.control_downloads||{};form(p,[['title','العنوان','text',s.title||'GO~FREE'],['description','الوصف','textarea',s.description||''],['enabled','إتاحة التنزيلات','checkbox',s.enabled!==false]],v=>mutate('downloads_save',v));const a=node('a','فتح الموقع المنشور');a.href='https://ggoalstudio.github.io/go-free-downloads/';a.target='_blank';a.rel='noopener';p.append(a,node('p','يتم تغيير قائمة الإصدارات من تبويب الإصدارات. الموقع العام لن يعرض الإصدارات غير المنشورة أو المخصصة لـ VIP قبل تاريخ الإتاحة العامة.','cc-muted'));},
 async 'operation-quotas'(){
   const quotaRequest=(body={})=>request('/rest/v1/rpc/go_app_operation_admin',{token:session?.access_token,body});
   const [users,policies]=await Promise.all([read('users'),quotaRequest()]);
   const host=panel('حدود العمليات');
   host.append(node('p','عملية لكل طلب نموذج أو إرسال مهمة، وعملية لكل منصة يبدأ النشر عليها. يُحتسب التشغيل المجدول وقت الإرسال.','cc-muted'));
   const quotas=new Map(policies.map(row=>[row.user_id,row]));
   const labels=[['limited','محدود'],['unlimited','بدون حد'],['closed','مغلق']];
   grid(users.filter(user=>user.role==='user'),[
     ['المستخدم',user=>user.email],
     ['الوضع',user=>labels.find(([value])=>value===quotas.get(user.id)?.mode)?.[1]||'الإعداد السابق'],
     ['المستهلك',user=>quotas.get(user.id)?.used??'—'],
     ['المتبقي',user=>{
       const quota=quotas.get(user.id);
       if(quota?.mode==='closed')return 0;
       if(quota?.mode==='limited')return Math.max(0,quota.operation_limit-quota.used);
       return quota?.mode==='unlimited'?'بدون حد':'—';
     }],
   ],user=>{
     const quota=quotas.get(user.id);
     const cell=document.createDocumentFragment();
     const editor=trialFold(cell,'تعديل الحصة');
     const values=form(editor,[
       ['mode','وضع العمليات','select',quota?.mode||'',quota?labels:[['','اختر وضع العمليات'],...labels]],
       ['limit','إجمالي العمليات المسموح بها','number',quota?.operation_limit],
     ],({mode,limit},fields)=>{
       if(!mode||!fields.mode.checkValidity()||(mode==='limited'&&(!limit||!fields.limit.checkValidity())))
         throw Error('اختر وضع العمليات وأدخل حدًا صحيحًا عند اختيار محدود.');
       return quotaRequest({p_user:user.id,p_mode:mode,p_limit:mode==='limited'?Number(limit):null});
     });
     values.mode.required=true;
     values.limit.min='1';
     values.limit.max='2147483647';
     values.limit.step='1';
     const updateLimit=()=>{values.limit.disabled=values.mode.value!=='limited';values.limit.required=!values.limit.disabled;};
     values.mode.addEventListener('change',updateLimit);
     updateLimit();
     return cell;
   },host);
 },
 async backups(){const [rows,users]=await Promise.all([read('backups'),read('users')]);const p=panel('إضافة وتفعيل نسخة احتياطية لمستخدم');
 p.append(node('p','اختَر المستخدم بالضبط، وارفع ملف MFM مشفّر. لا تُدخل كلمة مرور النسخة هنا. المستخدم وحده يستعيدها بعد إدخال كلمة المرور والتأكيد.','cc-muted'));
 form(p,[['user_id','المستخدم','select','',userOptions(users)],['file','ملف النسخة المشفرة (.mfm)','file']],async(v)=>{
 if(!v.user_id||!v.file||v.file.size>33554432||!v.file.name.toLowerCase().endsWith('.mfm'))throw Error('اختر المستخدم وملف MFM حتى 32 MiB.');
 let packet;try{packet=JSON.parse(await v.file.text());if(packet.version!==1||atob(packet.salt).length!==16||atob(packet.iv).length!==12||atob(packet.data).length<16)throw Error();}catch{throw Error('ملف MFM غير صالح أو غير مشفّر.');}
 if(!await confirmChange('تخصيص النسخة لهذا الحساب؟'))return;
 const path=v.user_id+'/'+crypto.randomUUID()+'.mfm';
 const response=await fetch(server+'/storage/v1/object/go-control-backups/'+path,{method:'POST',headers:{apikey:publicKey,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json','x-upsert':'false'},body:v.file});
 if(!response.ok)throw Error('تعذر رفع النسخة (HTTP '+response.status+').');
 try{await mutate('backup_assign',{user_id:v.user_id,path,name:v.file.name,size:v.file.size});}catch(e){throw Error('تم رفع الملف لكن لم يتم تفعيله للمستخدم: '+e.message);}
 },'رفع وتفعيل النسخة');
 grid(rows,[['الحساب',r=>r.email],['اسم النسخة',r=>r.name],['الحجم',r=>Math.round(r.size_bytes/1024)+' KB'],['التاريخ',r=>date(r.created_at)],['الحالة',r=>pill(r.revoked?'ملغى':'مفعّل')]],r=>rowActions(btn(r.revoked?'إعادة تفعيل النسخة':'إلغاء إتاحة النسخة',()=>confirmAction(r.revoked?'إعادة إتاحتها لهذا المستخدم؟':'إلغاء إتاحتها لهذا المستخدم؟',r.revoked?'backup_restore':'backup_revoke',{id:r.id}))));},
 async library(){const rows=await read('library');root.append(node('p','هذه إحصائيات المستودع السحابي فقط. الملفات المحلية والبيانات الشخصية لا تُعرض للإدارة.','cc-muted'));grid(rows,[['الحساب',r=>r.email],['عدد النتائج المشتركة',r=>r.results]]);},
 async settings(){const d=await read('settings');const p=panel('إظهار الأقسام في التطبيق');const names={manus:'Manus',muse:'Muse',flow:'Google Flow',office:'الاستوديو',repository:'المستودع',publish:'النشر والمتابعة'};form(p,Object.entries(names).map(([key,label])=>[key,label,'checkbox',d.control_features?.[key]!==false]),v=>mutate('features_save',v));},
 async support(){const rows=await read('support');grid(rows,[['المستخدم',r=>r.email],['الطلب',r=>r.message],['الأولوية',r=>r.priority?'VIP':'عادي'],['الحالة',r=>pill(r.status)],['التاريخ',r=>date(r.created_at)]],r=>r.status==='open'?rowActions(btn('تم الحل',()=>confirmAction('إغلاق طلب الدعم؟','support_close',{id:r.id}))):node('span','—'));},
 async audit(){const rows=await read('audit');const security=panel('حماية حساب الإدارة');security.append(node('p','استخدم تطبيق مصادقة لتأمين الوصول إلى العمليات الإدارية.','cc-muted'),btn('تفعيل التحقق بخطوتين',()=>enrollAdminMfa()));grid(rows,[['التاريخ',r=>date(r.created_at)],['المالك',r=>r.email],['الإجراء',r=>r.action]]);}
};
function availableSections(){
 const grade=window.GoMemberAdmin?.grade||0;
 if(grade>0&&grade<4)return items.filter(([id])=>['members','operator-profile'].includes(id));
 const owner=grade===4||(grade===0&&legacyOwnerSession);
 return items.filter(([id])=>id!=='operator-profile'&&
   (grade===4||!['operators','telegram'].includes(id))&&(owner||!['bridge-accounts','bt-licenses'].includes(id)));
}
function current(){
 const allowed=availableSections(), hash=location.hash.slice(1);
 return allowed.some(item=>item[0]===hash)?hash:allowed[0][0];
}
function paintNav(){
 nav.replaceChildren(...availableSections().map(([id,icon,label])=>{
   const a=node('a',icon+'  '+label);a.href='#'+id;return a;
 }));
}
sections['bt-licenses']=async()=>{
 const box=panel('تراخيص أجهزة زام — اختبار المالك');
 box.append(node('p','افتح لوحة التراخيص المتصلة بخادم اختبار BT-System، وسجّل الدخول بحساب مالك الاختبار.','cc-muted'));
 const link=node('a','فتح تراخيص BT-System');
 link.href='./bt-owner-index.html#licenses';
 box.append(link);
};
async function show(force=false){
 if(!session||$('dashboard').hidden)return;
 if(loadingView){queuedView=true;return;}
 const next=current();if(!force&&next===route)return;
 route=next;lastDirty=false;paintNav();
 const stamp=++loadSeq;loadingView=true;
 for(const a of nav.querySelectorAll('a'))a.setAttribute('aria-current',a.hash==='#'+next?'page':'false');
 for(const id of oldIds)$(id).hidden=id!==next;
 root.hidden=next==='invite'||next==='members';
 if(root.hidden){
   if(next==='members'&&window.GoMemberAdmin?.grade)await GoMemberAdmin.showMembers();
   loadingView=false;
   if(queuedView){queuedView=false;setTimeout(()=>show(true),0);}
   return;
 }
 root.replaceChildren();
 const title=node('div','','center-title'),h=node('div');h.append(node('h2',items.find(i=>i[0]===next)[2]),node('p','إدارة GO~FREE • بيانات مباشرة من الخادم','center-sub'));title.append(h,node('span',sync?.connected()?'● متصل لحظيًا':'● تحديث دوري','cc-live'),btn('تحديث',()=>show(true)));root.append(title);
 try{await sections[next]?.();}catch(e){if(stamp===loadSeq)root.append(node('p','تعذر تحميل هذا القسم: '+(e.message||e),'cc-error'));}
 finally{if(stamp===loadSeq)loadingView=false;if(queuedView){queuedView=false;setTimeout(()=>show(true),0);}}
}
function startSync(){
 if(!session)return;
 sync?.stop();sync=GoControlSync({url:server,key:publicKey,getSession:()=>session,onChange:async()=>{
  if(!session||busyAction||loadingView||lastDirty||window.GoMemberAdmin?.reading()||document.querySelector('dialog[open]'))return;
  if(oldIds.includes(current())&&current()!=='members'){await load().catch(()=>{});}
  await show(true);
 }});
}
paintNav();
window.addEventListener('hashchange',()=>show());
document.addEventListener('control-dashboard-loaded',event=>{
 legacyOwnerSession=Boolean(event.detail)&&!window.GoMemberAdmin?.grade;
 if(!sync&&session)startSync();
 setTimeout(()=>show(true),0);
});
const previousSignout=$('signout').onclick;$('signout').onclick=async()=>{sync?.stop();sync=null;window.GoMemberAdmin?.clear();catalogViews.clear();legacyOwnerSession=false;root.replaceChildren();route='';await previousSignout();};
})()
if('serviceWorker' in navigator&&location.protocol==='https:'&&location.hostname!=='appassets.androidplatform.net')navigator.serviceWorker.register('./service-worker.js').catch(()=>{});
