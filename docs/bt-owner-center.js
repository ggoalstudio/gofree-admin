/* GO~FREE Control Center. All changes are checked again by the server. */
(()=>{
'use strict';
const root=$('center'),nav=document.querySelector('#dashboard nav');
const items=()=>[
 ['overview','◈',window.btLabel("نظرة عامة")],['requests','●',window.btLabel("الطلبات")],['invite','✉',window.btLabel("الدعوات")],['members','♙',window.btLabel("المستخدمون")],
 ['operators','♟',window.btLabel("المتحكمون")],['operator-profile','♙',window.btLabel("بيانات المتحكم")],['telegram','✉',window.btLabel("إشعارات تليجرام")],['operation-quotas','▤',window.btLabel("حدود العمليات")],['devices','▣',window.btLabel("الأجهزة")],['vip','★',window.btLabel("اشتراكات VIP")],['trials','◈',window.btLabel("التجارب والمجموعات")],['policies','§',document.documentElement.lang==='en'?'Policies':'السياسات'],['pricing','◇',document.documentElement.lang==='en'?'Flexible pricing':'نشر الأسعار المرن'],['ads','◉',document.documentElement.lang==='en'?'Ads':'إدارة الإعلانات'],['plans','▤',window.btLabel("خطط الاستخدام")],['services','◈',window.btLabel("متابعة الخدمات")],['licenses','▣',window.btLabel("تراخيص BT-System")],['models','✦',window.btLabel("النماذج")],['bridge-accounts','◈',window.btLabel("حسابات الربط السحابي")],['provider-keys','🔑',window.btLabel("مفاتيح المزوّدين")],['social','↗',window.btLabel("النشر والمتابعة")],
 ['releases','⬇',window.btLabel("الإصدارات")],['downloads','◎',window.btLabel("موقع التنزيلات")],['backups','▤',window.btLabel("النسخ الاحتياطية")],
 ['library','▧',window.btLabel("المستودع")],['settings','⚙',window.btLabel("إعدادات التطبيق")],['reports','▥',window.btLabel("التقارير")],['support','✆',window.btLabel("الدعم")],['audit','▩',window.btLabel("سجل الأمان")]
];
const oldIds=['requests','invite','members'];
const node=(tag,text='',cls='')=>{const x=document.createElement(tag);if(text!==undefined&&text!==null)x.textContent=String(text);if(cls)x.className=cls;return x;};
const date=v=>v?new Date(v).toLocaleString(document.documentElement.lang==='en'?'en-GB':'ar-EG'):'—';
const read=section=>request('/rest/v1/rpc/go_control_read',{token:session?.access_token,body:{p_section:section}});
const setting=(action,data=null)=>window.GoMemberAdmin?.grade>0&&window.GoMemberAdmin.grade<4
 ?request('/rest/v1/rpc/bt_control_setting',{token:session?.access_token,body:{p_action:action,p_data:data}})
 :data===null?read('settings'):mutate(action,data);
const mutate=(action,data)=>request('/rest/v1/rpc/go_control_change',{token:session?.access_token,body:{p_action:action,p_data:data}});
const safeUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
let sync,route='',loadSeq=0,loadingView=false,lastDirty=false,busyAction=false,queuedView=false;
let legacyOwnerSession=false, accessPending=false;
let selectedCredentialProvider='openrouter';
const catalogViews=new Map();
function btn(label,fn,cls='secondary'){const b=node('button',label,cls);b.type='button';b.onclick=async()=>{
 if(b.disabled)return;b.disabled=true;
 try{await fn(b);}catch(e){message(e.message||window.btLabel("تعذر تنفيذ الطلب"),true);}finally{b.disabled=false;}
};return b;}
function field(label,type='text',value='',options=[]){
 const wrap=node('label',label);let input;
 if(type==='select'){input=node('select');for(const [v,t] of options){const o=node('option',t);o.value=v;input.append(o);}}
 else if(type==='textarea'){input=node('textarea');}
 else{input=node('input');input.type=type;}
 if(type==='checkbox'){input.checked=Boolean(value);wrap.className='cc-toggle';}else if(type!=='file')input.value=value??'';
 input.setAttribute("aria-label",label);wrap.append(input);return [wrap,input];
}
function form(panel,fields,action,label=window.btLabel("حفظ")){
 const f=node('form','','cc-form'), controls={};
 for(const spec of fields){const [key,title,type,value,opts]=spec;const [wrap,input]=field(title,type,value,opts);controls[key]=input;f.append(wrap);}
 const b=node('button',label);b.type='submit';f.append(b);
 f.onsubmit=async e=>{e.preventDefault();if(b.disabled)return;b.disabled=true;busyAction=true;
 try {const values=Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.type==='checkbox'?v.checked:v.type==='file'?v.files[0]:v.value]));
 if(await action(values,controls)===false)return;lastDirty=false;message(window.btLabel("تم الحفظ بنجاح."));await show(true);}
 catch(e){
   const en=document.documentElement.lang==='en';
   const text=e.message==='mfa_required'
     ? (en?'Changes were not saved. Complete two-step verification and try again.':window.btLabel("لم تُحفظ التغييرات. أكمل التحقق بخطوتين ثم أعد المحاولة."))
     : e.message||(en?'Unable to save':window.btLabel("تعذر الحفظ"));
   message(text,true);
 }
 finally{b.disabled=false;busyAction=false;}
 };f.oninput=()=>lastDirty=true;panel.append(f);return controls;
}
function panel(title){const p=node('section','','cc-panel');p.append(node('h3',title));root.append(p);return p;}
function pill(v){const x=String(v??'—');return node('span',x,'cc-pill '+(/^(approved|نشط|مفعّل|published|healthy|true)$/i.test(x)?'ok':/^(failed|rejected|موقوف|ملغى|false)$/i.test(x)?'bad':'wait'));}
function rowActions(...buttons){const d=node('div','','cc-actions');d.append(...buttons);return d;}
async function confirmAction(prompt,action,data){if(!await confirmChange(prompt))return;busyAction=true;try{await mutate(action,data);message(window.btLabel("تم تنفيذ التغيير."));lastDirty=false;await show(true);}finally{busyAction=false;}}
function grid(rows,columns,actions,host=root,view=null){
 const local=(ar,en)=>document.documentElement.lang==='en'?en:ar;
 const wrap=node('div','','cc-table-wrap'),filter=node('input');filter.type='search';filter.placeholder=local('بحث في النتائج…','Search results…');
 const info=node('span','','cc-muted'),bar=node('div','','cc-filter');bar.append(filter,info);host.append(bar,wrap);
 const table=node('table','','cc-table'),head=node('thead'),tr=node('tr');for(const [title] of columns)tr.append(node('th',title));if(actions)tr.append(node('th',local('الإجراءات','Actions')));
 head.append(tr);table.append(head);const body=node('tbody');table.append(body);wrap.append(table);
 let limit=view?.limit||80;if(view)filter.value=view.filter;
 function paint(){const q=filter.value.toLowerCase();const found=rows.filter(r=>Object.values(r).some(v=>String(v??'').toLowerCase().includes(q)));body.replaceChildren();
 for(const row of found.slice(0,limit)){const line=node('tr');for(const [,fn] of columns){const value=fn(row);const td=node('td');td.append(value instanceof Node?value:node('span',value??'—'));line.append(td);}if(actions){const td=node('td');td.append(actions(row));line.append(td);}body.append(line);}
 info.textContent=found.length+local(' نتيجة',' results');if(!found.length){const td=node('td',local('لا توجد نتائج','No results'),'cc-empty');td.colSpan=columns.length+(actions?1:0);const r=node('tr');r.append(td);body.append(r);}
 more.hidden=found.length<=limit;}
 const more=btn(local('عرض المزيد','Show more'),()=>{limit+=80;if(view)view.limit=limit;paint();});host.append(more);filter.oninput=()=>{limit=80;if(view){view.limit=limit;view.filter=filter.value;}paint();};paint();return ()=>{limit=Math.max(limit,rows.length);paint();};
}
function mountModelCatalog(host,owner,action,caption,requestCatalog,columns,actions){
 const storageKey='bt-owner-model-catalog-v1:'+owner+':'+action;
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
     ?view.rows.length+window.btLabel(" نموذج")+(action==='freellm-catalog'?' • '+view.rows.filter(row=>row.status==='ready').length+window.btLabel(" جاهز"):'')
     :window.btLabel("لا توجد نماذج");
   setStatus(detail+(fresh?'':window.btLabel(" • آخر قائمة محفوظة ")+date(view.savedAt||null))+(notice?' • '+notice:''));
   results.replaceChildren();
   grid(view.rows,columns,row=>actions(row,fresh,setStatus),results,view);
 }
 async function refresh(){
   setStatus(view.rows.length?window.btLabel("جاري التحديث، والقائمة الحالية تظل ظاهرة…"):window.btLabel("جاري الاتصال بالبوابة…"));
   if(!view.pending){
     view.pending=requestCatalog({action}).then(result=>{
       if(session?.user?.id!==owner)return;
       if(!Array.isArray(result.data))throw Error(window.btLabel("استجابة الكتالوج غير صالحة."));
       const rows=result.data.filter(r=>typeof r?.id==='string'&&typeof r?.name==='string').map(r=>action==='freellm-catalog'
         ?{id:r.id,name:r.name,platforms:r.platforms,upstream:r.upstream,category:r.category,status:r.status,approved:r.approved===true}
         :{id:r.id,name:r.name,output:r.architecture?.output_modalities?.join(', ')||'text'});
       if(!rows.length&&view.rows.length)throw Error(window.btLabel("وصلت قائمة فارغة من المزوّد."));
       view.rows=rows;view.savedAt=view.liveAt=Date.now();
       try{localStorage.setItem(storageKey,JSON.stringify({rows,savedAt:view.savedAt}));}catch{}
     }).finally(()=>{view.pending=null;});
   }
   try{await view.pending;paint(true);}
   catch(e){view.liveAt=0;paint(false,window.btLabel("تعذر التحديث: ")+e.message);}
 }
 host.append(status,btn(caption,refresh),results);
 if(view.savedAt)paint(Date.now()-view.liveAt<60000);
 if(Date.now()-view.liveAt>=60000&&(action==='freellm-catalog'||view.savedAt))void refresh();
}
function mountModelRoutine(callGateway,owner){
 const box=panel(window.btLabel("استيراد وفحص الكتالوج"));
 const cacheKey='bt-owner-model-routine-v1:'+owner;
 const runningKey=cacheKey+':run';
 let state={rows:[],savedAt:0};
 try{
   const saved=JSON.parse(localStorage.getItem(cacheKey));
   if(Array.isArray(saved?.rows))state=saved;
 }catch{}
 const textStatus=node('p','','cc-muted'),summary=node('p','','cc-muted');
 textStatus.setAttribute('role','status');summary.setAttribute('aria-live','polite');
 const results=node('div');
 const [confirmField,confirmFree]=field(window.btLabel("مشاريع Groq المربوطة على الخطة المجانية"),'checkbox');
 const [recheckField,recheck]=field(window.btLabel("إعادة فحص النماذج المتاحة"),'checkbox');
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
      ?rows.length+window.btLabel(" في الكتالوج • ")+count(r=>r.result==='published')+window.btLabel(" متاح • ")+count(pending)+window.btLabel(" للفحص • ")+count(r=>r.result==='failed')+window.btLabel(" فشل • ")+count(r=>!r.eligible&&r.result!=='published')+window.btLabel(" يحتاج إعدادًا")
      :window.btLabel("استورد القائمة لعرض حالة كل نموذج.");
   confirmField.hidden=!rows.some(row=>shouldTest(row)&&row.provider==='groq');
   recheckField.hidden=!rows.some(row=>row.eligible&&row.result==='published');
   recheck.disabled=busy;
   run.disabled=busy||!rows.some(shouldTest);
   retry.disabled=busy||!rows.some(row=>row.eligible&&row.result==='failed');
   stop.hidden=!testing;
   importAll.disabled=busy;
   results.replaceChildren();
   if(rows.length)grid(rows,[
     [window.btLabel("النموذج"),row=>row.name],[window.btLabel("المزوّدون"),row=>row.upstream],[window.btLabel("التصنيف"),row=>row.category],
     [window.btLabel("الحالة"),row=>({pending:window.btLabel("جاهز للفحص"),retry:window.btLabel("بانتظار الاستكمال"),published:window.btLabel("متاح"),failed:window.btLabel("فشل الفحص"),blocked:window.btLabel("يحتاج إعدادًا")})[row.result]],
     [window.btLabel("التفاصيل"),row=>row.detail||'']
   ],null,results,view);
 }
 async function withLock(work){
   if(busy||busyAction)return;
   const runLocked=async lock=>{
     if(!lock){textStatus.textContent=window.btLabel("فيه عملية مفتوحة في تبويب تاني.");return;}
     if(!live())return;
     busy=true;paused=false;lastDirty=true;busyAction=true;render();
     try{await work();}
     finally{busy=false;testing=false;busyAction=false;render();}
   };
   if(navigator.locks)return navigator.locks.request(runningKey,{ifAvailable:true},runLocked);
   return runLocked(true);
 }
 const importAll=btn(window.btLabel("استيراد الكتالوج كله"),()=>withLock(async()=>{
   textStatus.textContent=window.btLabel("جاري جلب الكتالوج والاتصالات…");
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
   if(!published)failures.push(window.btLabel("تعذر تحديث سجل الإتاحة"));
   const write=(key,next)=>{
     const before=previous.get(key);
     const enabled=published?published.has(next.id):before?.result==='published';
     const result=enabled?'published':next.eligible
       ?(['failed','retry'].includes(before?.result)?before.result:'pending'):'blocked';
     imported.set(key,{...next,key,result,detail:enabled?window.btLabel("مفعّل وسليم في سجل الإتاحة"):
       result==='failed'||result==='retry'?before.detail:next.detail});
   };
   if(catalog.status==='fulfilled'&&Array.isArray(catalog.value?.data)&&catalog.value.data.length){
     for(const model of catalog.value.data){
       if(typeof model?.id!=='string'||typeof model.name!=='string'||model.id.startsWith('managed/'))continue;
       const eligible=model.approved===true&&model.status==='ready'&&['text','image','audio','video'].includes(model.category);
       const upstream=model.platforms?.join('، ')||model.upstream||'FreeLLMAPI';
       const detail=eligible?window.btLabel("مسار مجاني معتمد"):model.status==='needsKey'?window.btLabel("يحتاج مفتاح مزوّد أو تفعيل الاتصال"):
         model.status==='exhausted'?window.btLabel("حصة المزوّد مستنفدة"):model.approved?window.btLabel("المسار غير جاهز حاليًا"):window.btLabel("التشغيل المجاني يحتاج اعتمادًا");
       write('legacy/'+model.id,{id:model.id,name:model.name,upstream,category:model.category,eligible,detail});
     }
   }else{
     failures.push(window.btLabel("تعذر تحديث FreeLLMAPI"));
     for(const row of previous.values())if(!row.connection)imported.set(row.key,{...row,eligible:false,
       result:row.result==='published'?'published':'blocked',detail:window.btLabel("القائمة محفوظة، حدّث المصدر للفحص")});
   }
   if(keyList.status==='fulfilled'&&Array.isArray(keyList.value?.mine)){
     const keys=keyList.value.mine.filter(key=>key.render_enabled&&['groq','openrouter'].includes(key.provider));
     const seen=new Set();
     for(const key of keys){
       if(!live())return;
       textStatus.textContent=window.btLabel("جاري فحص اتصال ")+key.label+'…';
       try{
         const response=await callGateway({action:'gateway-managed-models',credentialId:key.id});
         if(!Array.isArray(response.models))throw Error(window.btLabel("قائمة غير صالحة"));
         if(!live())return;
         for(const model of response.models){
           if(typeof model?.id!=='string'||typeof model.name!=='string')continue;
           const id='managed/'+key.provider+'/'+model.id;
           if(seen.has(id))continue;
           seen.add(id);
           write('managed/'+id,{id,model:model.id,name:model.name,connection:key.id,provider:key.provider,
              upstream:key.label,category:'text',eligible:true,detail:window.btLabel("نموذج نصي متاح لهذا الاتصال")});
         }
       }catch{
         failures.push(window.btLabel("تعذر تحديث ")+key.label);
         for(const row of previous.values())if(row.connection===key.id&&!imported.has(row.key))imported.set(row.key,
            {...row,eligible:false,result:row.result==='published'?'published':'blocked',detail:window.btLabel("الاتصال تعذر تحديثه")});
       }
     }
   }else{
     failures.push(window.btLabel("تعذر تحديث مفاتيح المزوّدين"));
     for(const row of previous.values())if(row.connection)imported.set(row.key,{...row,eligible:false,
       result:row.result==='published'?'published':'blocked',detail:window.btLabel("حدّث الاتصالات قبل الفحص")});
   }
   state={rows:[...imported.values()],savedAt:Date.now()};
   save();
   textStatus.textContent=(failures.length?failures.join(' • '):window.btLabel("تم استيراد الكتالوج وتحديث حالة النماذج."))+
      (storageOK?'':window.btLabel(" • المتصفح تعذّر عليه حفظ التقدّم."));
 }));
 const run=btn(window.btLabel("اختبار وإتاحة كل المؤهل"),()=>withLock(async()=>{
   const queue=state.rows.filter(shouldTest);
   for(const row of queue)if(row.result==='published'){row.result='retry';row.detail=window.btLabel("مجدول لإعادة الفحص");}
   save();
   testing=true;render();
   let completed=0;
   for(const row of queue){
     if(paused||!live())break;
     if(row.provider==='groq'&&!confirmFree.checked)continue;
     textStatus.textContent=window.btLabel("فحص ")+row.name+' • '+completed+window.btLabel(" من ")+queue.length;
     try{
       const outcome=await callGateway(row.connection
         ?{action:'gateway-managed-publish',model:row.model,credentialId:row.connection,freePlan:confirmFree.checked}
         :{action:'freellm-test',model:row.id,publish:true});
       if(outcome.retryable)throw Object.assign(Error(outcome.message||window.btLabel("توقف مؤقت")),{status:503});
       row.result=(row.connection?outcome.id===row.id:outcome.published===true)?'published':'failed';
       row.detail=row.result==='published'?window.btLabel("نجح الفحص وتمت الإتاحة"):window.btLabel("لم ينجح اختبار التوليد");
     }catch(err){
       if(!live())break;
       const transient=[401,429,502,503,504].includes(err.status)||err.name==='TimeoutError'||err.name==='TypeError';
       row.result=transient?'retry':'failed';
       row.detail=err.message||window.btLabel("تعذر الفحص");
       if(transient){
         save();
         textStatus.textContent=row.detail+window.btLabel(" • تقدر تستكمل الفحص بعد رجوع الاتصال أو تجدد الحصة.");
         return;
       }
     }
     completed++;
     save();
   }
   recheck.checked=false;
   textStatus.textContent=(paused?window.btLabel("تم الإيقاف بعد آخر طلب."):pendingGroq()?window.btLabel("أكد الخطة المجانية لاستكمال نماذج Groq."):window.btLabel("تمت معالجة الدفعة."))+
     (storageOK?'':window.btLabel(" • المتصفح تعذّر عليه حفظ التقدّم."));
 }));
 const pendingGroq=()=>state.rows.some(row=>pending(row)&&row.provider==='groq'&&!confirmFree.checked);
 const retry=btn(window.btLabel("إعادة جدولة الفاشل"),()=>{
   for(const row of state.rows)if(row.eligible&&row.result==='failed'){row.result='retry';}
   save();render();textStatus.textContent=window.btLabel("تمت إعادة النماذج الفاشلة إلى قائمة الفحص.");
 });
 const stop=btn(window.btLabel("إيقاف بعد الطلب الحالي"),()=>{paused=true;stop.hidden=true;});
 box.append(node('p',window.btLabel("استورد القائمة كاملة. اختبر كل النماذج المؤهلة دفعة واحدة. التقدّم محفوظ في هذا المتصفح، واللوحة تنشر النماذج التي تجتاز الفحص فقط."),'cc-muted'),
   rowActions(importAll,run,retry,stop),recheckField,confirmField,summary,textStatus,results);
 recheck.onchange=render;
 if(state.savedAt)textStatus.textContent=window.btLabel("آخر استيراد ")+date(state.savedAt);
 render();
}

function mountManagedModels(callGateway,owner){
 const box=panel(window.btLabel("تفعيل نماذج من اتصال محفوظ"));
 box.append(node('p',window.btLabel("اختر اتصالًا مربوطًا بالبوابة، ثم حدّد النماذج. كل نموذج ينجح في الفحص يتاح في التطبيق لحساب المالك."),'cc-muted'));
 const controls=node('div','','cc-form');
 const [connections,select]=field(window.btLabel("الاتصال"),'select','',[]);
 const [plan,freePlan]=field(window.btLabel("مشروع Groq على الخطة المجانية"),'checkbox');
 const status=node('p',window.btLabel("جاري تحميل الاتصالات…"),'cc-muted');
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
 const load=btn(window.btLabel("جلب النماذج المتاحة"),async()=>{
   if(busy||!current())return;
   clear();
   busy=true;select.disabled=true;
   status.textContent=window.btLabel("جاري جلب النماذج من المزوّد…");
   try{
     const data=await callGateway({action:'gateway-managed-models',credentialId:select.value});
     if(session?.user?.id!==owner)return;
     if(!Array.isArray(data.models))throw Error(window.btLabel("تعذر قراءة قائمة المزوّد."));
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
       row.append(wrapper,node('small',active.has(id)?window.btLabel("متاح في التطبيق"):'','cc-muted'));
       checkbox.onchange=()=>{publish.disabled=!selected.some(item=>item.checkbox.checked);};
       fragment.append(row);
       return {model,checkbox,row,id};
     });
     results.replaceChildren(fragment);
     status.textContent=rows.length?rows.length+window.btLabel(" نموذج متاح للفحص"):window.btLabel("الاتصال لا يعرض نماذج نصية مدعومة حاليًا.");
   }catch(error){status.textContent=error.message||window.btLabel("تعذر جلب النماذج.");}
   finally{busy=false;select.disabled=false;}
 });
 const publish=btn(window.btLabel("اختبار وإتاحة المحدد"),async()=>{
   if(busy||!current())return;
   if(current().provider==='groq'&&!freePlan.checked){
     status.textContent=window.btLabel("أكد أن مشروع Groq على الخطة المجانية قبل الاختبار.");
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
       status.textContent=window.btLabel("جاري فحص ")+(index+1)+window.btLabel(" من ")+batch.length+' • '+item.model.name;
       const label=item.row.querySelector('small');
       try{
         await callGateway({action:'gateway-managed-publish',credentialId:select.value,freePlan:freePlan.checked,model:item.model.id});
         item.checkbox.checked=false;
         label.textContent=window.btLabel("نجح الفحص وتمت الإتاحة في التطبيق.");
         succeeded++;
       }catch(error){
         label.textContent=error.message||window.btLabel("فشل الفحص.");
         if(error.status===429){remaining=batch.length-index;break;}
         failed++;
       }
     }
     status.textContent=window.btLabel("تمت إتاحة ")+succeeded+window.btLabel(" • تعذر فحص ")+failed+(remaining?' • '+remaining+window.btLabel(" في الانتظار. حاول مرة أخرى بعد دقيقة."):'');
   }finally{
     for(const item of selected)item.checkbox.disabled=false;
     select.disabled=false;load.disabled=false;freePlan.disabled=false;busyAction=false;busy=false;
   }
 });
 load.disabled=true;publish.disabled=true;plan.hidden=true;
 select.onchange=()=>{clear();load.disabled=!current();status.textContent=current()?window.btLabel("اضغط جلب النماذج المتاحة."):window.btLabel("اختر اتصالًا.");};
 controls.append(connections,plan,load,publish);
 box.append(controls,status,results);
 void callGateway({action:'provider-keys-list'}).then(data=>{
   if(session?.user?.id!==owner)return;
   keys=(data.mine||[]).filter(key=>key.render_enabled&&['groq','openrouter'].includes(key.provider));
   const placeholder=node('option',window.btLabel("اختر اتصالًا"));placeholder.value='';
   select.replaceChildren(placeholder);
   for(const key of keys){const item=node('option',key.label+' • '+(key.provider==='groq'?'Groq':'OpenRouter'));item.value=key.id;select.append(item);}
   if(keys.length===1){select.value=keys[0].id;select.onchange();}
   else status.textContent=keys.length?window.btLabel("اختر اتصالًا."):window.btLabel("اربط اتصال Groq أو OpenRouter من صفحة مفاتيح المزوّدين أولًا.");
 }).catch(()=>{status.textContent=window.btLabel("تعذر تحميل الاتصالات المحفوظة. حدّث الصفحة وحاول مجددًا.");});
}

function cards(data){const names={users:window.btLabel("المستخدمون"),active_users:window.btLabel("حسابات غير موقوفة"),vip:window.btLabel("VIP نشط"),pending_vip:window.btLabel("طلبات VIP"),models:window.btLabel("نماذج مفعّلة"),healthy:window.btLabel("نماذج سليمة بالفحص"),publications:window.btLabel("عمليات نشر"),failed_publications:window.btLabel("نشر فاشل"),pending_requests:window.btLabel("طلبات معلقة"),devices:window.btLabel("أجهزة مرتبطة"),usage:window.btLabel("عمليات مستهلكة")};
 const g=node('div','','cc-grid');for(const [key,label] of Object.entries(names)){const c=node('article','','cc-stat');c.append(node('span',label,'cc-muted'),node('b',data[key]??0));g.append(c);}root.append(g);}
function chart(data){const p=panel(window.btLabel("الاستخدام خلال آخر 30 يومًا")),c=node('div','','cc-chart');const entries=data.daily_usage||[];const max=Math.max(1,...entries.map(x=>Number(x.operations)));
 for(const x of entries){const b=node('div','','cc-bar');b.style.height=Math.max(4,Number(x.operations)*110/max)+'px';b.title=x.day+' : '+x.operations;c.append(b);}if(!entries.length)c.append(node('p',window.btLabel("لا توجد بيانات استخدام مسجلة."),'cc-muted'));p.append(c);}
function userOptions(rows){return [['',window.btLabel("اختر حسابًا")],...rows.filter(r=>!r.suspended).map(r=>[r.id,(r.email||r.id)])];}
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
 const host=trialFold(container,group?window.btLabel("مجموعة ")+group.id+' · '+group.label:window.btLabel("إنشاء مجموعة"));
 const list=trialFold(host,window.btLabel("اتصالات المزوّدين"));
 const choices=new Map();
 for(const entry of credentials){
   const [wrap,input]=field(entry.provider+' · '+entry.label,'checkbox',group?.keys.includes(entry.id));
   choices.set(entry.id,input);list.append(wrap);
 }
 if(!credentials.length)list.append(node('p',window.btLabel("احفظ اتصال المزوّد من تبويب مفاتيح المزوّدين أولًا."),'cc-muted'));
 form(host,[['label',window.btLabel("اسم المجموعة"),'text',group?.label||''],['available',window.btLabel("إتاحة المجموعة للتخصيص"),'checkbox',group?.available||false]],
   values=>trialRequest('group_save',{id:group?.id,...values,keys:[...choices].filter(([,box])=>box.checked).map(([id])=>id)}));
}
async function renderTrials(){
 const data=await trialRequest('read');
 const cfg=data.configuration;
 const settings=panel(window.btLabel("إعدادات التجربة"));
 settings.append(node('p',cfg.enrollment_enabled?window.btLabel("التسجيل الجديد مفتوح."):window.btLabel("التسجيل الجديد متوقف حتى تجهيز التحقق بالبريد والجوال."),'cc-muted'));
 form(settings,[
   ['trial_days',window.btLabel("مدة التجربة الافتراضية بالأيام"),'number',cfg.trial_days],
   ['telegram_handle',window.btLabel("اسم مستخدم الدعم في تليجرام بدون @"),'text',cfg.telegram_handle||''],
   ['ads_requested',window.btLabel("إعلانات التطبيق بعد ربط مزوّد الإعلانات"),'checkbox',cfg.ads_requested]
 ],values=>trialRequest('settings',{...values,trial_days:Number(values.trial_days)}));
 settings.append(node('p',window.btLabel("إعداد الإعلانات محفوظ للتجهيز. تشغيل الإعلانات يحتاج ربط مزوّد ونشر إصدار يدعمه."),'cc-muted'));
 const groups=panel(window.btLabel("المجموعات"));
 trialGroupForm(groups,null,data.credentials);
 for(const group of data.groups)trialGroupForm(groups,group,data.credentials);
 const members=panel(window.btLabel("المستخدمون وصلاحيات التجربة"));
 if(!data.members.length)members.append(node('p',window.btLabel("مفيش مستخدمين مفعّلين بالتجربة."),'cc-muted'));
 const search=node('input');search.type='search';search.placeholder=window.btLabel("بحث بالبريد أو رقم الجوال");
 const list=node('div');members.append(search,list);
 function draw(){
   list.replaceChildren();
   const query=search.value.trim().toLowerCase();
   for(const member of data.members.filter(item=>!query||item.email.includes(query)||item.phone.includes(query))){
     const host=trialFold(list,member.email+' · '+member.phone);
     host.append(node('p',window.btLabel("المجموعة ")+(member.group_id||window.btLabel("في الانتظار"))+' · '+date(member.expires_at),'cc-muted'));
     if(member.contact_only)host.append(node('p',window.btLabel("تسجيل مباشر. البريد والجوال بيانات تواصل غير موثّقة."),'cc-muted'));
     form(host,[
       ['expires_at',window.btLabel("موعد نهاية إتاحة المجموعة"),'datetime-local',trialLocalDate(member.expires_at)],
       ['blocked',window.btLabel("إيقاف صلاحيات المجموعة"),'checkbox',member.blocked],
       ['models',window.btLabel("إتاحة نماذج المجموعة"),'checkbox',member.models],
       ['manus',window.btLabel("إتاحة Manus عند دعم الربط المُدار"),'checkbox',member.manus],
       ['muse',window.btLabel("إتاحة Muse عند دعم الربط المُدار"),'checkbox',member.muse],
     ],values=>{
       const {expires_at,...switches}=values;
       const expiry=expires_at&&expires_at!==trialLocalDate(member.expires_at)?{expires_at:new Date(expires_at).toISOString()}:{};
       return trialRequest('member_save',{user_id:member.user_id,...switches,...expiry});
     });
     form(host,[
       ['hidden',window.btLabel("إخفاء رسالة طلب النماذج والخدمات عند الدخول"),'checkbox',member.services_notice_hidden_by_admin],
     ],({hidden})=>request('/rest/v1/rpc/go_services_notice_admin',{
       token:session?.access_token,body:{p_user:member.user_id,p_hidden:hidden},
     }));
     if(member.group_id){
       host.append(btn(window.btLabel("إنهاء التجربة وتحرير المجموعة"),async()=>{
         if(!confirm(window.btLabel("إنهاء التجربة وتحرير هذه المجموعة لإعادة تخصيصها؟")))return;
         await trialRequest('member_save',{user_id:member.user_id,blocked:true,expires_at:new Date().toISOString()});
         await show(true);
       }));
     }
   }
 }
 search.oninput=draw;draw();
}
const bridgeAccountsUrl='https://bridge.test.invalid/functions/v1/bridge-accounts-admin';
const bridgeErrors=()=>({
 audit_unavailable:window.btLabel("تعذر تسجيل الطلب. لم يُرسل التغيير إلى حساب الربط."),
 audit_incomplete:window.btLabel("تعذر توثيق النتيجة. راجع الحساب قبل إعادة المحاولة."),
 outcome_unknown:window.btLabel("لم تتأكد نتيجة التغيير. راجع الحساب قبل تكرار الطلب."),
 sign_in_required:window.btLabel("سجّل دخولك مرة أخرى."),
 owner_required:window.btLabel("هذا التبويب متاح للمالك فقط."),
 mfa_required:window.btLabel("يلزم التحقق بخطوتين لإدارة حسابات الربط."),
 email_exists:window.btLabel("البريد مسجّل بالفعل في مشروع الربط."),
 email_address_invalid:window.btLabel("أدخل بريدًا إلكترونيًا صالحًا."),
 weak_password:window.btLabel("اختر كلمة سر من 12 حرفًا على الأقل وبحد أقصى 72 بايت."),
 same_password:window.btLabel("اختر كلمة سر مختلفة."),
 account_unavailable:window.btLabel("حساب الربط غير متاح."),
});
const bridgePending=new Set();
const bridgeReview=new Set();
async function bridgeAccountRequest(values){
 if(!session?.access_token||!session?.user?.id)throw Error(bridgeErrors().sign_in_required);
 if(values.action==='list')return sendBridgeRequest(values);
 const en=document.documentElement.lang==='en';
 const key=JSON.stringify([session?.user?.id,values.id||'create']);
 if(bridgePending.has(key))throw Error(en?'Wait for the previous change.':window.btLabel("انتظر انتهاء التغيير السابق."));
 const warning=en?'Previous change not confirmed. Check the account before retrying.':window.btLabel("نتيجة التعديل السابق غير مؤكدة. راجع الحساب قبل إعادة المحاولة.");
 let review=bridgeReview.has(key);
 try{review ||= sessionStorage.getItem('bt.review.'+key)==='1';}catch{}
 if(review&&!window.confirm(warning+' '+(en?'Have you checked and want to submit again?':window.btLabel("هل راجعت الحساب وتريد إرسال الطلب مرة أخرى؟"))))throw Error(warning);
 bridgePending.add(key);
 function mark(flag){
   if(flag)bridgeReview.add(key);else bridgeReview.delete(key);
   try{if(flag)sessionStorage.setItem('bt.review.'+key,'1');else sessionStorage.removeItem('bt.review.'+key);}catch{}
 }
 mark(true);
 try{
   const result=await sendBridgeRequest(values);
   if(!result?.account?.id||(values.action!=='create'&&result.account.id!==values.id))throw Error(warning);
   mark(false);
   return result;
 }catch(err){
   if(err.definite&&!review)mark(false);
   if(!err.definite)throw Error(warning+(err.trace||''));
   throw err;
 }finally{bridgePending.delete(key);}
}
async function sendBridgeRequest(values){
 const token=session?.access_token;
 if(!token)throw Error(bridgeErrors().sign_in_required);
 let response;
 try{
   response=await fetch(bridgeAccountsUrl,{redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
     method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
     body:JSON.stringify(values),signal:AbortSignal.timeout(45000),
   });
 }catch{throw Error(window.btLabel("تعذر الاتصال بخادم حسابات الربط."));}
 const result=await response.json().catch(()=>null);
 if(!response.ok||!result){
   const ref=result?.request_id;
   const trace=['audit_incomplete','outcome_unknown'].includes(result?.error)&&
     typeof ref==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ref);
   const text=bridgeErrors()[result?.error]||window.btLabel("تعذر تنفيذ العملية على خادم الربط.");
   const suffix=trace?window.btLabel(" · Request ID / رقم الطلب ")+ref:'';
   throw Object.assign(Error(text+suffix),{trace:suffix,definite:result?.error==='audit_unavailable'||(response.status>=400&&response.status<500&&response.status!==408&&Object.hasOwn(bridgeErrors,result?.error))});
 }
 return result;
}
async function showBridgeAccounts(){
 const host=panel(window.btLabel("إدارة حسابات ربط ChatGPT"));
 const status=node('p','','cc-muted'),results=node('div');
 status.setAttribute('role','status');
 host.append(node('p',window.btLabel("أضف حسابًا مستقلًا للربط بين ChatGPT والموبايل، أو عدّل بيانات الدخول لحساب موجود."),'cc-muted'),status);
 const currentUser=session?.user?.id;
 const live=()=>host.isConnected&&session?.user?.id===currentUser;
 let page=1;
 async function loadAccounts(targetPage){
   const result=await bridgeAccountRequest({action:'list',page:targetPage});
   if(!live())return;
   if(!Array.isArray(result.accounts))throw Error(window.btLabel("تعذر قراءة حسابات الربط."));
   page=targetPage;
   status.textContent='';
   results.replaceChildren();
   for(const account of result.accounts){
     const details=node('details','','cc-card');
     const email=node('bdi',account.email);
     const summary=node('summary');summary.append(email);
     details.append(summary);
     const emailForm=form(details,[['email',window.btLabel("البريد الجديد"),'email',account.email]],async values=>{
       await bridgeAccountRequest({action:'email',id:account.id,email:values.email});
     },window.btLabel("تغيير البريد"));
     emailForm.email.required=true;
     emailForm.email.dir='ltr';
     const passwordForm=form(details,[['password',window.btLabel("كلمة سر جديدة"),'password','']],async (values,controls)=>{
       try{await bridgeAccountRequest({action:'password',id:account.id,password:values.password});}
       finally{controls.password.value='';}
     },window.btLabel("تعيين كلمة سر جديدة"));
     Object.assign(passwordForm.password,{required:true,minLength:12,autocomplete:'new-password'});
     results.append(details);
   }
   if(!result.accounts.length)results.append(node('p',window.btLabel("لا توجد حسابات ربط في هذه الصفحة."),'cc-muted'));
   const previous=btn(window.btLabel("السابق"),()=>loadAccounts(page-1)),next=btn(window.btLabel("التالي"),()=>loadAccounts(page+1));
   previous.disabled=page===1;
   next.disabled=!result.hasMore;
   results.append(rowActions(previous,next));
 }
 try{await loadAccounts(1);}
 catch(error){
   if(!live())return;
   status.textContent=error.message;
   if(error.message===bridgeErrors().mfa_required){
     host.append(btn(window.btLabel("تأكيد التحقق بخطوتين"),async()=>{
       await ensureAdminMfa();
       if(currentAal()!=='aal2')await enrollAdminMfa();
       await show(true);
     }));
   }
   return;
 }
 if(!live())return;
 const controls=form(host,[['email',window.btLabel("بريد حساب الربط"),'email',''],['password',window.btLabel("كلمة المرور"),'password','']],async (values,fields)=>{
   try{await bridgeAccountRequest({action:'create',email:values.email,password:values.password});}
   finally{fields.password.value='';}
 },window.btLabel("إضافة حساب ربط"));
 controls.email.required=true;
 controls.email.dir='ltr';
 Object.assign(controls.password,{required:true,minLength:12,autocomplete:'new-password'});
 host.append(results);
}
function showCustomerOwnership(host){
 const english=document.documentElement.lang==='en';
 const notice=node('aside','','cc-ownership');
 notice.append(node('strong',english?'Customer accounts and billing':window.btLabel("حسابات العميل وفواتيره")),
   node('p',english?'The customer owns the Firebase, Supabase and Render accounts, projects and data, and manages billing. The customer manages backups and access. The product owner controls only the application license. Providers operate infrastructure and set quotas and availability under the selected plan. License expiry blocks only GO~FREE and ZAM. It does not cancel subscriptions or delete data. Provider charges may continue until the customer cancels them.':window.btLabel("العميل يملك حسابات Firebase وSupabase وRender ومشاريعه وبياناته، ويتولى فواتيرها. يدير العميل النسخ الاحتياطية والوصول. يتحكم مالك المنتج في ترخيص التطبيق فقط. يشغّل المزوّدون البنية التحتية ويحددون الحصص والتوافر حسب الخطة. انتهاء الترخيص يوقف استخدام GO~FREE وZAM فقط. لا يلغي الاشتراكات ولا يحذف البيانات. قد تستمر رسوم الخدمات حتى يلغيها العميل من حسابه.")));
 host.append(notice);
}
function deviceSerialActions(cell,customer,device){
 if(window.GoMemberAdmin?.grade!==4||device.state!=='active')return;
 const en=document.documentElement.lang==='en';
 for(const issue of [true,false]){
   const label=issue?(en?'Issue or replace serial':window.btLabel("إصدار أو تغيير السيريال")):(en?'Revoke serial':window.btLabel("إلغاء السيريال"));
   cell.append(btn(label,async()=>{
     if(!await confirmChange(label+' · '+(customer.email||customer.user_id)+' · '+device.device_id+
       (en?' — The previous serial will stop working.':window.btLabel(" — سيتوقف السيريال السابق."))))return;
     const serial=await request('/rest/v1/rpc/bt_owner_device_serial',{token:session?.access_token,
       body:{p_user:customer.user_id,p_device:device.device_id,p_issue:issue}});
     if(!issue){message(en?'Serial revoked':window.btLabel("تم إلغاء السيريال"));return;}
     if(typeof serial!=='string'||!/^[a-f0-9]{64}$/.test(serial))throw Error(en?'Invalid server response':window.btLabel("استجابة الخادم غير صالحة"));
     const dlg=node('dialog','','cc-card'),field=node('input');
     field.dir='ltr';field.readOnly=true;field.autocomplete='off';field.value=serial;
     field.setAttribute('aria-label',en?'Device serial':window.btLabel("سيريال الجهاز"));
     const feedback=node('p');feedback.setAttribute('role','status');
     dlg.append(node('p',en?'Shown once. Deliver privately to the device owner.':window.btLabel("يظهر مرة واحدة. سلّمه لصاحب الجهاز بطريقة خاصة.")),
       field,btn(en?'Copy':window.btLabel("نسخ"),async()=>{
         let copied=false;
         try{await navigator.clipboard.writeText(field.value);copied=true;}
         catch{field.select();try{copied=document.execCommand('copy');}catch{}}
         feedback.textContent=copied?(en?'Serial copied.':window.btLabel("تم نسخ السيريال.")):
           (en?'Serial selected. Copy it with your keyboard.':window.btLabel("تم تحديد السيريال. انسخه بلوحة المفاتيح."));
       }),btn(en?'Close':window.btLabel("إغلاق"),()=>dlg.close()),feedback);
     const clear=()=>{field.value='';dlg.remove();window.removeEventListener('pagehide',clear);};
     dlg.addEventListener('close',clear,{once:true});
     window.addEventListener('pagehide',clear,{once:true});
     document.body.append(dlg);dlg.showModal();
   }));
 }
}
function monthlyViewer(p,en){
 const t=(ar,eng)=>en?eng:ar;
 const box=node('details','','cc-card'), input=node('input'), result=node('div');
 input.type='file';input.accept='.json';
 const label=node('label',t('اختر تقرير JSON من الجهاز','Choose a local JSON report'));
 label.append(input); result.setAttribute('aria-live','polite');
 box.append(node('summary',t('مراجعة الاستهلاك الشهرية','Monthly usage review')),node('p',t('عرض محلي فقط. لا يغيّر القياسات المسجلة.','Local preview only. Stored metrics remain unchanged.')),label,result);p.append(box);
 const warnings=new Map(Object.entries({missing_cost:t('التكلفة غير متوفرة','Cost unavailable'),missing_current_usage:t('القياس الحالي غير متوفر','Current usage missing'),unknown:t('السعة غير معروفة','Unknown capacity'),stale:t('قراءة قديمة','Stale reading'),expired:t('انتهت الصلاحية','Expired'),expires_soon:t('تنتهي خلال أسبوع','Expires within a week'),near_limit:t('بلغ الاستهلاك ٨٠٪ أو أكثر','At least 80% used'),full:t('بلغ حد السعة','Capacity reached')}));
 let version=0;
 input.onchange=async()=>{
  const seq=++version,f=input.files[0];result.replaceChildren();if(!f)return;
  try{
   if(f.size>2000000)throw Error();
   const r=JSON.parse(await f.text());if(seq!==version)return;
   if(!r.customer||!/^\d{4}-(0[1-9]|1[012])$/.test(r.month)||!Array.isArray(r.services)||!r.services.length||r.services.length>500)throw Error();
   const list=[node('h3',r.customer+' · '+r.month),node('p',t('تاريخ التقرير ','Report date ')+r.as_of)];
   for(const s of r.services){
    if(!s.function_ar||!s.function_en||!Array.isArray(s.alerts)||s.alerts.some(a=>!warnings.has(a)))throw Error();
    const card=node('section','','cc-card');
    card.append(node('h4',t(s.function_ar,s.function_en)),node('p',s.resource+' · '+s.metric),node('p',t('ذروة الاستخدام ','Peak usage ')+(s.peak_percent==null?'—':s.peak_percent+'%')),node('p',t('آخر تكلفة مسجلة ','Last recorded cost ')+(s.latest_cost==null?'—':s.latest_cost+' '+s.currency)));
    for(const a of s.alerts)card.append(node('p','⚠ '+warnings.get(a)));
    list.push(card);
   }
   result.replaceChildren(...list);
  }catch{if(seq===version)result.replaceChildren(node('p',t('تعذّر قراءة التقرير. اختر تقريرًا شهريًا صالحًا حتى ٢ ميجابايت.','Select a valid monthly report up to 2 MB.')));}
 };
}

async function showMonth(p,t,names){
 const box=node('details','','cc-card');
 box.append(node('summary',t('استهلاك الشهر حسب الحساب','Monthly usage by account')));
 p.append(box);
 try{
 const report=await request('/rest/v1/rpc/bt_monthly_health',{token:session?.access_token,body:{}});
 box.append(node('p',report.month+t(' · توقيت القاهرة',' · Cairo time')));
 if(!report.items.length)box.append(node('p',t('لا توجد قراءات هذا الشهر','No readings this month')));
 for(const row of report.items){
 const card=node('section','','cc-card');
 const peak=row.peak==null?'—':Number(row.peak).toFixed(2)+'%';
 card.append(node('h4',row.account_ref+' · '+names[row.service]),
 node('p',t('ذروة الاستهلاك ','Peak usage ')+peak),
 node('p',t('آخر تكلفة مسجلة ','Last recorded cost ')+(row.cost==null?t('غير متوفرة','Unavailable'):row.cost+' '+row.currency)),
 node('p',t('عدد القراءات ','Readings ')+row.samples+t(' · فشل منها ',' · Failed ')+row.failed));
 if(row.peak>=80)card.append(node('strong',row.peak>=100?t('بلغ حد السعة','Capacity reached'):t('اقترب من حد السعة','Near capacity')));
 box.append(card);
 }
 }catch{box.append(node('p',t('تعذّر تحميل تقرير الشهر','Monthly report unavailable')));}
}

async function healthReport(){
 const en=document.documentElement.lang==='en',t=(a,b)=>en?b:a;
 const p=panel(t('حسابات الاستضافة وصحة الخدمات','Hosting accounts and service health'));
 const names={database:t('حفظ البيانات','Data management'),storage:t('تخزين الملفات','File storage'),hosting:t('تشغيل الخادم','Server hosting'),license:t('التحقق من الترخيص','License verification'),notifications:t('إرسال التنبيهات','Notifications')};
 const states={unmeasured:t('تعذر قياس الاستخدام','Usage measurement failed'),down:t('متوقفة','Down'),stale:t('بيانات قديمة','Stale data'),full:t('السعة ممتلئة','Capacity reached'),near_limit:t('استهلاك ٨٠٪ أو أكثر','80% or more used'),expired:t('انتهت الصلاحية','Expired'),expiring:t('تنتهي خلال أسبوع','Expires within a week')};
 let rows;
 try{rows=await request('/rest/v1/rpc/bt_health_read',{token:session?.access_token,body:{}});}
 catch{p.append(node('p',t('تعذر تحميل القياسات. تحقق من الاتصال وصلاحية العرض والتحقق بخطوتين.','Metrics unavailable. Check connectivity, view permission and two-step verification.')));return;}
 void showMonth(p,t,names);
 monthlyViewer(p,en);
 const accounts=new Map();
 for(const row of rows){
   const id=row.account_ref||'default';
   if(!accounts.has(id))accounts.set(id,new Map());
   accounts.get(id).set(row.service,row);
 }
 if(!accounts.size)accounts.set('default',new Map());
 for(const [account,services] of accounts){
  const accountName=account==='default'?t('الحساب الافتراضي','Default account'):account;
  for(const [key,title] of Object.entries(names)){
   const row=services.get(key);
   if(!row&&account!=='default')continue;
   const card=node('section','','cc-card');p.append(card);
   card.append(node('h4',accountName+' · '+title));
   if(!row){card.append(node('p',t('لا توجد قياسات','No measurements')));continue;}
   if(!row.alerts.some(a=>['down','unmeasured','stale'].includes(a)))
     card.append(node('p',t('متاحة عند آخر فحص','Available at last check')));
   if(row.capacity==null)card.append(node('p',t('حد الاستخدام غير متوفر','Usage limit unavailable')));
   const alerts=row.alerts.map(k=>states[k]||k);
   const line=node('p',alerts.join(' · ')||t('لا تنبيهات في آخر قياس','No alerts in latest sample'),alerts.length?'cc-error':'cc-muted');
   if(alerts.length)line.setAttribute('role','alert');
   card.append(line,node('p',new Date(row.observed_at).toLocaleString(en?'en':'ar-EG')));
   if(alerts.length){
     const label=t('تمت مراجعة القياس','Measurement reviewed');
     if(row.reviewed_at)card.append(node('p',label+' · '+new Date(row.reviewed_at).toLocaleString(en?'en':'ar-EG')));
     else if(window.GoMemberAdmin?.grade===4||window.GoMemberAdmin?.licenseActions?.includes('health_review')){
       const review=btn(t('تسجيل مراجعة القياس','Acknowledge measurement'),async()=>{
         review.disabled=true;
         try{
           await request('/rest/v1/rpc/bt_review_health',{token:session?.access_token,body:{
             p_account:account,p_service:key,p_observed:row.observed_at}});
           review.replaceWith(node('p',label));
         }catch{
           review.disabled=false;
           line.textContent=alerts.join(' · ')+t(' — تعذر التسجيل، حدّث القياسات.',' — Could not save. Refresh measurements.');
         }
       });
       card.append(review);
     }
   }
   if(row.capacity!=null)card.append(node('p',t('الاستهلاك ','Usage ')+row.used_units+' / '+row.capacity));
   if(row.cost!=null)card.append(node('p',t('التكلفة ','Cost ')+row.cost+' '+row.currency));
   const needsReview=row.alerts.some(k=>['near_limit','full','expired','expiring'].includes(k));
   if(needsReview&&!row.alerts.includes('stale')){
     const destinations={database:'https://supabase.com/dashboard/projects',storage:'https://supabase.com/dashboard/projects',
       hosting:'https://dashboard.render.com/',license:'https://supabase.com/dashboard/projects',
       notifications:'https://console.firebase.google.com/'};
     const link=node('a',t('مراجعة الترقية','Review upgrade'),'cc-btn');
     link.href=destinations[key];link.target='_blank';link.rel='noopener noreferrer';
     link.setAttribute('aria-label',link.textContent+' — '+title);
     card.append(node('p',t('راجع الترقية لتفادي انقطاع الخدمة. تأكد من الحساب والسعر قبل الموافقة.',
       'Review an upgrade to avoid disruption. Confirm the account and price before approving.')),link);
   }
   if(row.expires_at)card.append(node('p',t('الانتهاء ','Expiry ')+new Date(row.expires_at).toLocaleString(en?'en':'ar-EG')));
 }
}
}
async function renderPlanLimits(host){
 const en=document.documentElement.lang==='en',t=(ar,eng)=>en?eng:ar;
 const rpc=body=>request('/rest/v1/rpc/bt_plan_settings',{token:session?.access_token,body});
 let plans;
 try{plans=await rpc({});}catch(e){
   host.append(node('p',t('تعذرت قراءة الخطط. تحقق من صلاحياتك والتحقق بخطوتين واتصال الخادم.','Cannot load plans. Check permissions, two-step verification and connectivity.'),'cc-error'));
   return;
 }
 const labels={trial:t('تجريبي','Trial'),professional:t('احترافي','Professional'),business:'Business'};
 const titles={devices:t('عدد الأجهزة','Devices'),users:t('عدد المستخدمين','Users'),storage:t('التخزين (MiB)','Storage (MiB)'),ops:t('العمليات اليومية','Daily operations'),days:t('مدة الخطة بالأيام','Duration in days')};
 host.append(node('p',t('تسري المدة وعدد الأجهزة على التراخيص الجديدة. ترك مدة خطة مدفوعة فارغة يتطلب تحديد تاريخ الانتهاء عند التفعيل.','Duration and device defaults apply to new licenses. When a paid duration is blank, set an expiry date at activation.')));
 host.append(node('p',t('للمستخدمين والتخزين والعمليات، الصفر يوقف المورد والفراغ يعني أن الحد لم يُحدد. كل 1024 MiB تساوي 1 GiB.','For users, storage and operations, zero disables the resource and blank means unset. 1024 MiB equals 1 GiB.'),'cc-muted'));
 for(const plan of plans){
   const box=node('details','','cc-card');
   box.dataset.edition=plan.edition;
   box.append(node('summary',labels[plan.edition]));host.append(box);
   const rules={devices:[1,100,true],days:[1,3650,plan.edition==='trial']};
   const controls=form(box,Object.entries(titles).map(([k,v])=>[k,v,'number',plan[k]??'']),async values=>{
     const body={p_edition:plan.edition,p_version:plan.version},changes=[];
     for(const [k,title] of Object.entries(titles)){
       const value=String(values[k]).trim(),[min,max,required]=rules[k]||[0,2147483647,false];
       if(value===''?required:(!/^\d+$/.test(value)||Number(value)<min||Number(value)>max))throw Error(title+' · '+min+' – '+max);
       const next=value===''?null:Number(value);
       body['p_'+k]=next;
       if(next!==plan[k])changes.push(title+' · '+(plan[k]??'—')+' → '+(next??t('غير محدد','Unset')));
     }
     if(!changes.length)return false;
     if(!await confirmChange([t('حفظ تعديلات خطة ','Save changes to ')+labels[plan.edition]+'?',...changes].join('\n')))return false;
     try{await rpc(body);}catch(error){
       if(error.message==='refresh_plan_limits')throw Error(t('تغيّرت الخطة. حدّث الصفحة وراجع القيم قبل الحفظ.','This plan changed. Refresh and review the values before saving.'));
       throw error;
     }
   },t('حفظ الحدود','Save limits'));
   for(const [k,control] of Object.entries(controls)){
     const [min,max,required]=rules[k]||[0,2147483647,false];
     control.name=k;control.min=min;control.max=max;control.required=required;control.step='1';
     control.placeholder=k==='days'?t('تحديد عند التفعيل','Set at activation'):t('غير محدد','Unset');
     if(rules[k]&&!plan.can_policy)control.readOnly=true;
   }
 }
 return plans.some(p=>p.can_policy);
}
async function renderTrialReminder(panel){
 const en=document.documentElement.lang==='en';
 const rpc=body=>request('/rest/v1/rpc/bt_trial_reminder_admin',{token:session?.access_token,body});
 let lead;
 try{
   lead=await rpc({});
   if(!Number.isInteger(lead))throw Error();
 }catch{
   panel.append(node('p',en?'Trial reminder settings unavailable.':window.btLabel("تعذر تحميل إعدادات تنبيه التجربة."),'cc-error'));
   return;
 }
 const label=en?'Days before trial expiry (0 disables reminders)':window.btLabel("التنبيه قبل انتهاء التجربة بالأيام (صفر لإيقافه)");
 form(panel,[['reminder_days',label,'number',lead]],async values=>{
   const days=Number(values.reminder_days);
   if(!values.reminder_days.trim()||!Number.isInteger(days)||days<0||days>3650)
     throw Error(en?'Enter 0 to 3650 whole days.':window.btLabel("أدخل عدد أيام صحيحًا من صفر إلى 3650."));
   if(!await confirmChange(en?'Update trial reminders?':window.btLabel("تعديل موعد تنبيه التجربة؟")))return false;
   await rpc({p_days:days});
 },en?'Save reminder':window.btLabel("حفظ التنبيه"));
}
function priceReview(host,expanded=false){
 const t=(a,b)=>document.documentElement.lang==='en'?b:a;
 const box=node('details'),status=node('p'),inputs={},history=node('select');
 box.className='bt-pricing';
 box.append(node('summary',t('أسعار الاشتراك والتجديد','Subscription and renewal prices')),
  node('p',t('احفظ مسودة ثم عاينها قبل النشر. تظل الأسعار السابقة ظاهرة حتى تنشر التغيير. التجربة مجانية إذا تركت سعرها فارغًا، وباقي الأسعار الفارغة بطلب عرض سعر.','Save a draft and preview before publishing. Existing prices remain visible until replaced. A blank trial is free. Other blank prices require a quote.')));
 const live=node('div','','bt-publication'),label=node('strong'),catalog=node('section');
 live.setAttribute('aria-live','polite');
 box.append(live,status);
 host.append(box);
 const rpc=body=>request('/rest/v1/rpc/bt_price_review',{token:session?.access_token,body});
 let current,shown,loading=false,generation=0,clearPreview=()=>{};
 let version,published;
 const priceRpc=(name,body={})=>request('/rest/v1/rpc/bt_price_'+name,{token:session?.access_token,body});
 const updateLive=r=>{
  version=r.version;published=r.published;catalog.replaceChildren();
  label.textContent=published?t('القائمة المنشورة في الاختبار • ','Published in QA • ')+'#'+published:t('لا توجد قائمة منشورة','No list published');
  withdraw.hidden=!published;view.hidden=!published;
 };
 const change=async(q,run)=>{
  const rev=q?.rev??null,seen=q?.version??version;
  if(!await confirmChange(q?t('نشر هذه النسخة لحسابات الاختبار فقط دون تحصيل؟','Publish this version for test accounts only, without charging?'):t('سحب القائمة من العرض والاحتفاظ بالمسودات؟','Withdraw this list and retain drafts?')))return;
  if(!box.isConnected||seen!==version||(q&&run!==generation))return;
  busyAction=true;
  try{
   const r=await priceRpc('publish',{p_version:seen,p_rev:rev,p_plans:q?.plans??null});
   clearPreview();updateLive(r);
  }catch{clearPreview();label.textContent=t('تعذّر تأكيد التغيير. أعد تحميل الصفحة وراجع أحدث نسخة.','Change unconfirmed. Reload and review the latest version.')}
  finally{busyAction=false}
 };
 const withdraw=btn(t('سحب القائمة','Withdraw list'),()=>change(null),'danger');
 const view=btn(t('عرض ما يراه العميل','View as customer'),async()=>{
  const v=version;
  const host=node('section');catalog.replaceChildren(host);
  await window.btShowPublishedPrices(host,()=>priceRpc('catalog'),document.documentElement.lang);
  if(v!==version)host.remove();
 });
 withdraw.hidden=view.hidden=true;
 live.append(label,view,withdraw,catalog);
 const display=r=>{
  updateLive(r);
  clearPreview();shown=r.rev;current=r.current;
  history.replaceChildren();
  for(let n=current;n>0;n--){const o=node('option','#'+n);o.value=n;history.append(o)}
  history.value=r.rev;
  for(const k in inputs)inputs[k].value=r.body[k]??'';
  status.textContent=t('النسخة المعروضة ','Viewing revision ')+r.rev+' / '+current+' • '+new Date(r.saved).toLocaleString();
 };
 box.ontoggle=async()=>{
  if(!box.open)clearPreview();
  if(!box.open||current||loading)return;
  loading=true;
  try{
   const data=await rpc({});
   if(!box.isConnected)return;
   history.setAttribute('aria-label',t('سجل النسخ','Revisions'));
   box.append(history,btn(t('تحميل النسخة المختارة','Load selected revision'),async()=>{
    if(!await confirmChange(t('استبدال القيم المعروضة بالنسخة المختارة؟','Replace the displayed values with the selected revision?')))return;
    const r=await rpc({p_view:Number(history.value)});
    if(r.current!==current)throw Error(t('تغيّرت المسودة. حدّث الصفحة.','Draft changed. Reload the page.'));
    display(r);lastDirty=true;
   }));
   const periods=[['',t('غير محددة','Unset')],['monthly',t('شهري','Monthly')],['quarterly',t('كل ثلاثة أشهر','Quarterly')],['yearly',t('سنوي','Annual')],['once',t('مرة واحدة','One-time')]];
   const grid=node('div','','bt-price-grid');box.append(grid);
   for(const [k,label] of [['trial',t('سعر التجربة','Trial price')],['trialDiscount',t('خصم التجربة %','Trial discount %')],['professional',t('سعر الاحترافي','Professional price')],['professionalDiscount',t('خصم الاحترافي %','Professional discount %')],['business',t('سعر Business','Business price')],['businessDiscount',t('خصم Business %','Business discount %')],['extra',t('جهاز Business إضافي','Extra Business device')],['extraDiscount',t('خصم الجهاز الإضافي %','Extra device discount %')],['currency',t('رمز العملة مثل EGP','Currency code such as EGP')],['period',t('دورة الاشتراك','Subscription period')],
    ['termsAr',t('شروط التجديد بالعربية','Renewal terms in Arabic')],['termsEn',t('شروط التجديد بالإنجليزية','Renewal terms in English')],
    ['offerAr',t('العرض بالعربية (اختياري)','Offer in Arabic (optional)')],['offerEn',t('العرض بالإنجليزية (اختياري)','Offer in English (optional)')]]){
    const long=/^(terms|offer)/.test(k);
    const [wrap,input]=field(label,k==='period'?'select':long?'textarea':'text','',periods);
    input.name=k;if(long)input.maxLength=1200;
    inputs[k]=input;input.dir=k.endsWith('Ar')?'rtl':'ltr';
    if(!long&&k!=='period'&&k!=='currency')input.inputMode='decimal';
    input.oninput=()=>{clearPreview();lastDirty=true};grid.append(wrap);
   }
   box.append(node('p',t('للنشر، أدخل سعرًا واحدًا على الأقل وشروط التجديد باللغتين. الخصم نسبة صحيحة من 0 إلى 100. الجهاز الإضافي لمرة واحدة.','To publish, enter at least one price and renewal terms in both languages. Discounts are whole percentages from 0 to 100. Extra devices are billed once.')));
   display(data);
   box.append(btn(t('حفظ نسخة دون نشر','Save without publishing'),async()=>{
    const body=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]));
    for(const k of ['trial','professional','business','extra']){
     const discount=body[k+'Discount'];
     if(discount!==''&&(!body[k]||!/^([0-9]{1,2}|100)$/.test(discount)))throw Error(t('أدخل السعر ونسبة خصم صحيحة من 0 إلى 100.','Enter a price and a whole discount from 0 to 100.'));
     if(body[k]&&!/^(0|[1-9][0-9]{0,8})([.][0-9]{1,2})?$/.test(body[k]))throw Error(t('استخدم أرقامًا إنجليزية ومنزلتين عشريتين كحد أقصى.','Use digits with up to two decimal places.'));
    }
    if((body.trial||body.currency||body.professional||body.business||body.extra)&&!/^[A-Z]{3}$/.test(body.currency))throw Error(t('أدخل رمز العملة بثلاثة أحرف إنجليزية كبيرة.','Enter a three-letter uppercase currency code.'));
    if((body.professional||body.business)&&!body.period)throw Error(t('اختر دورة الاشتراك.','Choose a subscription period.'));
    if(!await confirmChange(t('حفظ نسخة خاصة جديدة؟','Save a new private revision?')))return;
    busyAction=true;
    try{
     const result=await rpc({p_rev:current,p_body:body});
     if(!box.isConnected)return;
     if(Object.entries(inputs).some(([k,v])=>v.value!==body[k])){current=result.current;status.textContent=t('توجد تعديلات أحدث لم تحفظ بعد.','New edits are still unsaved.');return}
     display(result);lastDirty=false;status.textContent+=' • '+t('تم الحفظ دون نشر','Saved privately');
    }catch(e){status.textContent=t('لم نؤكد الحفظ. احتفظ بنصك وراجع أحدث نسخة قبل المحاولة.','Save unconfirmed. Keep your edits and check the latest revision before retrying.');}
    finally{busyAction=false}
   }));
   const resultBox=node('section');
   resultBox.setAttribute('aria-live','polite');
   const same=body=>Object.entries(inputs).every(([k,v])=>(body[k]??'')===v.value);
   box.append(btn(t('معاينة عرض العميل المحفوظ','Preview saved customer offer'),async()=>{
    const run=++generation, ownerToken=session?.access_token;
    resultBox.replaceChildren(node('p',t('جارٍ قراءة آخر إعدادات محفوظة…','Reading saved settings…')));
    try{
     const q=await request('/rest/v1/rpc/bt_quote_preview',{token:session?.access_token,body:{}});
     if(run!==generation||!box.isConnected)return;
     if(session?.access_token!==ownerToken){clearPreview();return}
     if(q.rev!==current||q.rev!==shown||!same(q.body)){
      resultBox.replaceChildren(node('p',t('احفظ تعديلاتك أو حمّل أحدث نسخة قبل المعاينة.','Save changes or load the latest revision first.')));return;
     }
     updateLive(q);
     const {lines,offers,intro}=window.btPriceText(q,document.documentElement.lang);
     lines.unshift(t('مسودة خاصة للمراجعة','Private draft for review')+' #'+q.rev+' · '+date(q.at));
     const out=node('textarea');out.readOnly=true;out.rows=14;out.style.width='100%';out.dir=t('rtl','ltr');out.value=lines.join('\n');
     out.setAttribute('aria-label',lines[0]);
     resultBox.replaceChildren(out);
     const b=q.body;
     if([b.trial,b.professional,b.business,b.extra].some(Boolean)&&b.termsAr?.trim()&&b.termsEn?.trim()&&!!b.offerAr?.trim()===!!b.offerEn?.trim()){
      resultBox.append(btn(t('نشر في نسخة الاختبار','Publish to QA'),()=>change(q,run),'primary'));
     }else resultBox.append(node('p',t('أكمل السعر والشروط باللغتين وأي عرض باللغتين قبل النشر.','Complete a price, both translations of renewal terms and any offer before publishing.')));

     const fingerprint=(v,key)=>{
      const plan=v.plans.find(p=>p.edition===key);
      return JSON.stringify([v.rev,v.body[key],v.body.extra,v.body.period,v.body.currency,
       plan.enabled,plan.days,plan.devices,plan.users,plan.storage,plan.ops]);
     };
     for(const [key,offer] of offers){
      resultBox.append(btn(t('تجهيز عرض منفرد للنسخ • ','Prepare individual quote • ')+offer.label,async()=>{
       if(run!==generation)return;
       if(session?.access_token!==ownerToken||!same(q.body)){clearPreview();return}
       if(!await confirmChange(t('تجهيز عرض خاص للمراجعة دون إرسال أو تحصيل؟','Prepare a private quote for review without sending or charging?')))return;
       if(run!==generation||!box.isConnected)return;
       if(session?.access_token!==ownerToken||!same(q.body)){clearPreview();return}
       const ticket=++generation;
       resultBox.replaceChildren(node('p',t('جارٍ التحقق من العرض…','Checking the quote…')));
       try{
        const latest=await request('/rest/v1/rpc/bt_quote_preview',{token:ownerToken,body:{}});
        if(ticket!==generation||!box.isConnected)return;
        if(session?.access_token!==ownerToken||!same(latest.body)||!same(q.body)||fingerprint(q,key)!==fingerprint(latest,key)){
         resultBox.replaceChildren(node('p',t('تغيّرت بيانات العرض. أعد المعاينة.','Quote changed. Preview again.')));return;
        }
        out.value=[lines[0],...intro,...offer.body,'',lines.at(-1)].join('\n');
        resultBox.replaceChildren(out);out.focus();out.select();
       }catch{if(ticket===generation)resultBox.replaceChildren(node('p',t('تعذر تأكيد العرض. أعد المعاينة.','Could not verify the quote. Preview again.')))}
      }));
     }
    }catch{if(run===generation)resultBox.replaceChildren(node('p',t('تعذرت المعاينة. راجع اتصالك وصلاحيات المالك.','Preview failed. Check connectivity and owner access.')))}
   }),resultBox);
   clearPreview=()=>{generation++;resultBox.replaceChildren()};
  }catch{status.textContent=t('تعذر تحميل المسودات. تحقق من اتصالك وصلاحية المالك ثم أعد فتح المطوية.','Cannot load drafts. Check your connection and owner access, then reopen.')}
  finally{loading=false}
 };
 if(expanded)box.open=true;
}

async function policyReview(host){
 const ar=document.documentElement.lang!=='en', t=(a,b)=>ar?a:b;
 const owner=session, live=()=>host.isConnected&&owner===session;
 const rpc=(name,body={})=>request('/rest/v1/rpc/bt_policy_'+name,{token:owner.access_token,body});
 const [draft,initial]=await Promise.all([rpc('review'),rpc('manage',{p_action:'read'})]);
 if(!live())return;
 const box=node('div','','bt-policies'),summary=node('div','','policy-summary'),notice=node('p'),history=node('select'),actions=node('div','','policy-tools'),preview=node('div'),tickets=node('div'),consents=node('div');
 const fields={},revLabel=node('strong'),stateLabel=node('strong');
 let current=draft.current, state=initial, unsaved=false;
 notice.setAttribute('role','status');
 summary.append(revLabel,stateLabel);
 host.append(box);
 box.append(summary,node('p',t('المراجعة القانونية اختيارية. حفظ المسودة لا يغيّر ما يراه العميل. النشر هنا داخل بيئة الاختبار فقط.','Legal review is optional. Drafts leave the customer version unchanged. Publication here is limited to QA.')),notice);
 const mark=()=>{unsaved=lastDirty=true;preview.replaceChildren();publish.hidden=true;notice.textContent=t('تعديلات غير محفوظة','Unsaved changes')};
 const lock=async fn=>{
  if(busyAction||!live())return;
  busyAction=true;box.inert=true;
  try{await fn()}catch(e){notice.textContent=t('تعذّر تأكيد العملية. احتفظ بتعديلاتك وراجع أحدث نسخة.','Action not confirmed. Keep your edits and check the latest revision.');throw e}
  finally{box.inert=false;busyAction=false}
 };
 const historyRow=node('div','','policy-tools');
 history.setAttribute('aria-label',t('سجل النسخ','Revisions'));
 historyRow.append(history,btn(t('استرجاع للتحرير','Restore for editing'),async()=>{
  const id=Number(history.value);
  if(!await confirmChange(t('تحميل النسخة للتحرير؟ ستُستبدل التعديلات غير المحفوظة.','Load for editing and discard unsaved changes?')))return;
  await lock(async()=>{
   const r=await rpc('review',{p_view:id});
   if(!r||r.current!==current)throw Error(t('تغيّرت المسودة','Draft changed'));
   for(const k in fields)fields[k].value=r.body[k]??'';
   mark();notice.textContent=t('حمّلت للتحرير فقط • أكمل أي نص ناقص ثم احفظ نسخة جديدة ','Loaded for editing only • Complete any missing text and save a new revision ')+'#'+id;
  });
 }));
 box.append(historyRow);
 const languages=ar?['ar','en']:['en','ar'];
 const docs=[['Terms','شروط الاستخدام','Terms of use'],['Privacy','سياسة الخصوصية','Privacy policy'],['Deletion','حذف البيانات','Data deletion']];
 for(const lang of languages){
  const section=node('details');section.open=lang===languages[0];section.lang=lang;section.dir=lang==='ar'?'rtl':'ltr';
  section.append(node('summary',lang==='ar'?'العربية':'English'));
  for(const [suffix,a,b] of docs){
   const [wrap,input]=field(lang==='ar'?a:b,'textarea');
   input.name=lang+suffix;fields[input.name]=input;input.oninput=mark;
   section.append(wrap);
  }
  box.append(section);
 }
 const read=()=>Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]));
 const display=r=>{
  current=r.current;history.replaceChildren();
  for(let i=current;i>=1;i--){const opt=node('option','#'+i);opt.value=i;history.append(opt)}
  for(const k in fields)fields[k].value=r.body[k]??'';
  revLabel.textContent=t('المسودة ','Draft ')+'#'+current;
  unsaved=lastDirty=false;preview.replaceChildren();publish.hidden=true;
 };
 const change=async (action,label,id=null)=>{
  const body={p_action:action,p_id:id,p_version:state.version,p_rev:action==='withdraw'?state.published:current};
  if(!await confirmChange(label))return;
  await lock(async()=>{
   state=await rpc('manage',body);paint();
   if(action==='publish'||action==='withdraw'){preview.replaceChildren();publish.hidden=true}
   notice.textContent=t('تم تسجيل التغيير','Change recorded');
  });
 };
 const publish=btn(t('نشر النسخة','Publish revision'),()=>change('publish',t('عرض هذه النسخة لعملاء الاختبار؟','Show this revision to QA customers?')),'primary');
 const withdraw=btn(t('سحب النسخة','Withdraw revision'),()=>change('withdraw',t('سحب النسخة مع الاحتفاظ بالسجل؟','Withdraw and keep history?')),'danger');
 const save=btn(t('حفظ مسودة','Save draft'),async()=>{
  const p_body=read();
  if(Object.values(p_body).some(x=>!x.trim())){notice.textContent=t('أكمل النصوص الستة.','Complete all six texts.');return}
  if(!await confirmChange(t('حفظ نسخة خاصة جديدة؟','Save a new private revision?')))return;
  await lock(async()=>{display(await rpc('review',{p_rev:current,p_body}));notice.textContent=t('تم الحفظ دون نشر','Saved privately')});
 },'primary');
 const view=btn(t('معاينة','Preview'),()=>{
  preview.replaceChildren(node('h4',unsaved?t('معاينة التعديلات • احفظ أولًا للنشر','Preview edits • Save before publishing'):t('معاينة النسخة ','Preview revision ')+'#'+current));
  for(const lang of languages)for(const [suffix,a,b] of docs){
   const part=node('details');part.dir=lang==='ar'?'rtl':'ltr';part.lang=lang;
   part.append(node('summary',lang==='ar'?a:b),node('div',fields[lang+suffix].value,'policy-text'));preview.append(part);
  }
  publish.hidden=unsaved||state.published===current;
 });
 actions.append(save,view,withdraw);
 const refresh=btn(t('تحديث السجلات','Refresh records'),()=>lock(async()=>{
  state=await rpc('manage',{p_action:'read'});paint();preview.replaceChildren();publish.hidden=true;
 }));
 box.append(actions,preview,publish,node('hr'),refresh,tickets,consents);
 function paint(){
  stateLabel.textContent=state.published?t('المنشورة ','Published ')+'#'+state.published:t('لا توجد نسخة منشورة','No published revision');
  withdraw.hidden=!state.published;
  tickets.replaceChildren(node('h4',t('طلبات حذف البيانات','Deletion requests')+' · '+state.requests.length),
   node('p',t('تحقق من هوية العميل ونطاق الطلب. إغلاق الطلب يسجل حالته فقط ولا يمسّ البيانات.','Verify identity and scope. Closing records the outcome without erasing data.')));
  for(const row of state.requests){
   const card=node('article'),label={pending:t('جديد','Pending'),reviewing:t('قيد المراجعة','In review'),closed:t('مغلق','Closed')}[row.state];
   card.append(node('strong','#'+row.id+' · '+label),node('p',row.account+' · '+new Date(row.updated).toLocaleString()));
   if(row.state==='pending')card.append(btn(t('بدء المراجعة','Start review'),()=>change('reviewing',t('بدء مراجعة الطلب ','Review request ')+'#'+row.id+'?',row.id)));
   if(row.state==='reviewing')card.append(btn(t('إغلاق الطلب','Close request'),()=>change('closed',t('إغلاق الطلب بعد مراجعته دون حذف تلقائي؟','Close after review without automatic erasure?'),row.id)));
   tickets.append(card);
  }
  const log=node('details');log.append(node('summary',t('سجل الموافقات','Acceptance history')+' · '+state.acceptances.length));
  for(const r of state.acceptances)log.append(node('p','#'+r.rev+' · '+r.locale+' · '+r.account+' · '+new Date(r.accepted).toLocaleString()));
  consents.replaceChildren(log);
 }
 display(draft);paint();
}

function setupReview(host,customers){
 const owner=session,live=()=>host.isConnected&&owner&&session===owner&&window.GoMemberAdmin?.grade===4;
 if(!live())return;
 const t=(ar,en)=>document.documentElement.lang==='en'?en:ar;
 const box=node('details'),file=node('input'),result=node('p'),clear=node('button',t('مسح المعاينة','Clear preview'));
 file.type='file';file.accept='.json,application/json';clear.type='button';result.setAttribute('role','status');
 const label=node('label',t('ملف التقدم من معالج العميل','Customer wizard progress file'));label.append(file);
 box.append(node('summary',t('مراجعة إعداد العميل','Customer setup review')),node('p',t('ملف يشاركه العميل بموافقته. المعاينة محلية وتعرض مرحلة الاستئناف فقط. يجب إعادة فحص الاتصالات على الجهاز.','Use a file shared with customer consent. Local preview shows only the resume stage. Recheck connections on the device.')),label,clear,result);
 host.append(box);
 let seq=0;
 clear.onclick=()=>{seq++;file.value='';result.textContent=''};
 box.ontoggle=()=>{if(!box.open)clear.onclick()};
 file.onchange=async()=>{
  const ticket=++seq,f=file.files?.[0];file.value='';result.textContent='';
  if(!live()||!f)return;
  try{
   if(f.size>131072)throw Error();
   const data=JSON.parse(await f.text()),v=data?.setup;
   if(ticket!==seq||!live())return;
   if(data?.format!=='bt-system-customer-setup'||data.version!==1||v?.version!==1||!Number.isInteger(v.stage)||v.stage<0||v.stage>4||typeof v.customer?.email!=='string'||!v.customer.email.trim())throw Error();
   const matches=customers.filter(c=>c.role==='user'&&c.email&&c.email.trim().toLowerCase()===v.customer.email.trim().toLowerCase());
   if(matches.length!==1){result.textContent=t('تعذر مطابقة الملف بحساب عميل واحد.','Cannot match this file to exactly one customer.');return}
   const stages=[t('بيانات العميل','Customer details'),t('النسخة','Edition'),t('الخدمات','Services'),t('الاتصالات','Connections'),t('المراجعة','Review')];
   const email=node('bdi',matches[0].email);email.dir='ltr';
   result.append(email,' · '+t('الاستئناف','Resume')+' '+(v.stage+1)+'/5 · '+stages[v.stage]);
  }catch{if(ticket===seq&&live())result.textContent=t('ملف غير صالح أو أكبر من 128 كيلوبايت.','Invalid file or over 128 KiB.')}
 };
}
function maintenanceWindow(host,customers){
 const en=document.documentElement.lang==='en',t=(ar,english)=>en?english:ar;
 const box=node('details'),body=node('div'),status=node('p','','cc-muted');
 const options=customers.filter(c=>c.role==='user').map(c=>[c.user_id,c.email||c.user_id]);
 const [label,who]=field(t('العميل','Customer'),'select','',[['',t('اختر عميلًا','Select customer')],...options]);
 status.setAttribute('role','status');
 box.append(node('summary',t('موعد صيانة العميل','Customer maintenance window')),
 node('p',t('كل الأوقات بتوقيت القاهرة. يُجدول الإشعار قبل البداية بـ48 ساعة. لا يسمح الموعد وحده بنقل البيانات.','All times use Cairo time. The reminder is scheduled 48 hours in advance. Scheduling does not authorize data transfer.')),label,status,body);
 host.append(box);
 const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
 const cairo=value=>{
  const d=Object.fromEntries(fmt.formatToParts(new Date(value)).map(p=>[p.type,p.value]));
  return d.year+'-'+d.month+'-'+d.day+'T'+d.hour+':'+d.minute;
 };
 // Resolve the offset from the timezone database. Reject skipped or repeated clock times.
 const iso=local=>{
  const time=Date.parse(local+'Z');
  if(!Number.isFinite(time))return null;
  const matches=[];
  for(let h=1;h<=4;h++){const d=new Date(time-h*3600000);if(cairo(d)===local)matches.push(d.toISOString());}
  return matches.length===1?matches[0]:null;
 };
 const range=row=>cairo(row.starts_at).replace('T',' ')+' – '+cairo(row.ends_at).replace('T',' ');
 let seq=0;
 who.onchange=async()=>{
  const user=who.value,id=++seq,current=session;
  body.replaceChildren();status.textContent='';
  if(!user)return;
  const live=()=>seq===id&&who.value===user&&session===current&&host.isConnected&&window.GoMemberAdmin?.grade===4;
  const call=payload=>request('/rest/v1/rpc/bt_maintenance',{token:current.access_token,body:{p_user:user,...payload}});
  const refresh=()=>{if(live())return who.onchange();};
  const reload=()=>btn(t('تحديث الموعد','Reload schedule'),refresh);
  function render(data){
   if(!live())return;
   if(data.customer!==user||!Array.isArray(data.history))throw Error('invalid_response');
   body.replaceChildren();
   const last=data.history[0],rev=last?.rev||0;
   status.textContent=last?.starts_at?range(last):t('لا يوجد موعد محدد','No scheduled window');
   if(last?.starts_at){
    const notice=last.sent_at?t('قَبِل خادم الإشعارات الإرسال','Accepted by push service'):last.attempts>=8?t('تعذّر الإرسال','Delivery failed'):last.next_attempt_at?t('موعد محاولة الإرسال','Next delivery attempt')+' · '+cairo(last.next_attempt_at).replace('T',' '):t('حالة الإشعار غير معروفة','Notification status unknown');
    body.append(node('p',notice));
   }
   const [a,start]=field(t('البداية بتوقيت القاهرة','Start in Cairo'),'datetime-local');
   const [b,end]=field(t('النهاية بتوقيت القاهرة','End in Cairo'),'datetime-local');
   const warn=node('p','','cc-error');warn.setAttribute('role','alert');
   const save=btn(t('مراجعة الموعد وحفظه','Review and save'),()=>change(false));
   const cancel=btn(t('إلغاء الموعد','Cancel window'),()=>change(true));
   async function change(cancelled){
    if(!live()||busyAction)return;
    const s=iso(start.value),e=iso(end.value);
    if(!cancelled&&(!s||!e||e<=s||Date.parse(s)<Date.now()+48*3600000)){
     warn.textContent=t('اختر وقتًا واضحًا بعد 48 ساعة على الأقل ونهاية بعد البداية. تجنّب ساعة تغيير التوقيت.','Choose an unambiguous start at least 48 hours ahead and an end after it. Avoid daylight saving transitions.');return;
    }
    const prompt=[who.selectedOptions[0].textContent,cancelled?t('إلغاء الموعد؟','Cancel window?'):t('تأكيد بتوقيت القاهرة؟','Confirm in Cairo time?'),cancelled?range(last):range({starts_at:s,ends_at:e})].join('\n');
    busyAction=true;who.disabled=start.disabled=end.disabled=true;
    try{
     if(!await confirmChange(prompt)||!live())return;
     const result=await call({p_action:cancelled?'cancel':'schedule',p_rev:rev,...(cancelled?{}:{p_start:s,p_end:e})});
     if(!live())return;
     render(result);lastDirty=false;
    }catch(err){
     if(!live())return;
     warn.textContent=err.message==='revision_conflict'?t('غيّر شخص آخر الموعد. حدّثه قبل المحاولة.','Window changed. Reload before retrying.'):err.message==='delivery_in_progress'?t('جارٍ إرسال الإشعار. حدّث الموعد بعد قليل.','Notification delivery in progress. Reload shortly.'):t('لم نتأكد من التعديل. حدّث الموعد وراجع التوقيت.','Change unconfirmed. Reload and check the times.');
    }finally{busyAction=false;who.disabled=start.disabled=end.disabled=false;}
   }
   body.append(a,b,save);
   if(last?.starts_at&&Date.parse(last.ends_at)>Date.now())body.append(cancel);
   body.append(reload(),warn);
   if(rev){
    const log=node('details');log.append(node('summary',t('آخر التغييرات','Recent changes')));
    for(const h of data.history)log.append(node('p',[h.rev,cairo(h.saved).replace('T',' '),h.starts_at?range(h):t('إلغاء','Cancelled'),h.editor].join(' · ')));
    body.append(log);
   }
  }
  status.textContent=t('جارٍ التحميل','Loading');
  try{render(await call({}));}
  catch{if(live()){status.textContent=t('تعذّر تحميل الموعد','Unable to load schedule');body.replaceChildren(reload());}}
 };
}

async function renderLicenses(){
 const can=action=>window.GoMemberAdmin?.grade===4||window.GoMemberAdmin?.licenseActions?.includes(action);
 if(!can('license_read')){
   const denied=panel(window.btLabel("تراخيص BT-System"));
   denied.append(node('p',window.btLabel("لا تملك صلاحية قراءة التراخيص. اطلب من المالك منحها من صفحة المتحكمين."),'cc-error'));
   return;
 }
 let data;
 try{data=await request('/rest/v1/rpc/bt_license_admin_read',{token:session?.access_token,body:{}});}
 catch(error){
   if(error.message==='license_admin_required'){
     const p=panel(window.btLabel("تراخيص BT-System"));
     p.append(node('p',window.btLabel("لا تملك صلاحية هذا الإجراء أو لم تكتمل المصادقة بخطوتين. اطلب الصلاحية من المالك ثم أعد تسجيل الدخول."),'cc-error'));
     return;
   }
   if(error.message==='primary_owner_required'||/mfa_required|primary_owner_required/.test(error.message||'')){
     const p=panel(window.btLabel("تراخيص BT-System"));
     p.append(node('p',window.btLabel("تحتاج هذه الصفحة إلى جلسة المالك الأساسي مؤكدة."),'cc-error'));
     p.append(btn(window.btLabel("إعادة التحقق من حساب المالك"),async()=>{await ensureAdminMfa();await show(true);}));
     return;
   }
   throw error;
 }
 const policies=Array.isArray(data?.policies)?data.policies:[];
 const customers=Array.isArray(data?.customers)?data.customers:[];
 const trial=policies.find(x=>x.edition==='trial');
 const policyPanel=panel(window.btLabel("إعدادات الخطط"));
 showCustomerOwnership(policyPanel);
 if(window.GoMemberAdmin?.grade===4){priceReview(policyPanel);maintenanceWindow(policyPanel,customers);setupReview(policyPanel,customers);}
 const fullPolicyEditor=can("license_limits")&&await renderPlanLimits(policyPanel);
 policyPanel.append(node('p',window.btLabel("تغيير مدة التجربة يؤثر على التفعيلات الجديدة. كل خطة تحتفظ بحد الأجهزة المسجل فيها."),'cc-muted'));
 let enforcement=false,enforcementStatusReady=true;
 try{enforcement=await request('/rest/v1/rpc/bt_license_enforcement_status',{token:session?.access_token,body:{}})===true;}
 catch(error){enforcementStatusReady=false;policyPanel.append(node('p',window.btLabel("حالة إنفاذ الترخيص على الخادم غير متاحة قبل تطبيق تحديث قاعدة البيانات."),'cc-muted'));}
 const enforcementPanel=node('section','','cc-card');
 enforcementPanel.append(node('h3',window.btLabel("حماية استخدام التطبيق على الخادم")));
 enforcementPanel.append(node('p',enforcement?window.btLabel("مفعّلة: يرفض الخادم عمليات التطبيق للأجهزة التي لا تملك ترخيصًا نشطًا."):window.btLabel("متوقفة: إعدادات التراخيص تُحفظ، لكن الخادم لا يفرضها على استخدام التطبيق بعد."),'cc-muted'));
 if(enforcementStatusReady&&can('license_enforcement'))enforcementPanel.append(btn(enforcement?window.btLabel("إيقاف الإنفاذ"):window.btLabel("تفعيل الإنفاذ"),async()=>{
   const next=!enforcement;
   const prompt=next
     ?window.btLabel("تفعيل إنفاذ الترخيص على الخادم؟ الحسابات التي لا تملك ترخيصًا نشطًا وجهازًا مسجلًا ستتوقف عن استخدام وظائف التطبيق.")
     :window.btLabel("إيقاف إنفاذ الترخيص؟ ستظل الخطط والأجهزة محفوظة، لكن الخادم لن يمنع الاستخدام بسبب حالة الترخيص.");
   if(!await confirmChange(prompt))return;
   await request('/rest/v1/rpc/bt_license_enforcement_set',{token:session?.access_token,body:{p_enabled:next}});
   lastDirty=false;message(next?window.btLabel("تم تفعيل إنفاذ الترخيص."):window.btLabel("تم إيقاف إنفاذ الترخيص."));await show(true);
 }));
 policyPanel.append(enforcementPanel);
 if(trial&&window.GoMemberAdmin?.grade===4)await renderTrialReminder(policyPanel);
 if(!fullPolicyEditor&&trial&&can('license_policy'))form(policyPanel,[['trial_days',window.btLabel("مدة التجربة بالأيام"),'number',trial.trial_days]],async values=>{
   const days=Number(values.trial_days);
   if(!Number.isInteger(days)||days<1||days>3650)throw Error(window.btLabel("أدخل مدة من يوم إلى 3650 يومًا."));
   if(!await confirmChange(window.btLabel("تغيير مدة التجربة الافتراضية إلى ")+days+window.btLabel(" يومًا؟")))return false;
   await request('/rest/v1/rpc/bt_license_policy_admin',{token:session?.access_token,body:{p_trial_days:days}});
 });

 const deviceEN=document.documentElement.lang==='en';
 const deviceRequests=panel(deviceEN?'Additional device requests':window.btLabel("طلبات ربط أجهزة إضافية"));
 deviceRequests.append(node('p',deviceEN?'These approvals apply to Professional and Business licenses. Trials are limited to one device.':window.btLabel("تُستخدم هذه الموافقات للحسابات ذات الترخيص الاحترافي أو Business. التجربة تظل مرتبطة بجهاز واحد."),'cc-muted'));
 const deviceRequestError=error=>({
   refresh_device_request:deviceEN?'Device count changed. Refresh and check the request before retrying.':window.btLabel("تغيّر عدد الأجهزة. حدّث القائمة وراجع الطلب قبل إعادة المحاولة."),
   invalid_device_cost:deviceEN?'Enter a positive amount with up to two decimal places and a three-letter currency code.':window.btLabel("أدخل مبلغًا موجبًا بمنزلتين عشريتين على الأكثر ورمز عملة من ثلاثة أحرف."),
   primary_owner_required:deviceEN?'Primary owner approval with two-step verification required.':window.btLabel("يلزم اعتماد المالك الأساسي بالتحقق بخطوتين."),
   license_admin_required:deviceEN?'Device management permission required.':window.btLabel("لا تملك صلاحية إدارة ربط الأجهزة."),
   invalid_device_request_decision:deviceEN?'Invalid request.':window.btLabel("بيانات طلب الجهاز غير صالحة."),
   device_request_unavailable:deviceEN?'Request no longer pending. Refresh the list.':window.btLabel("لم يعد الطلب معلّقًا. حدّث القائمة ثم راجع حالته."),
   license_unavailable:deviceEN?'No active license found.':window.btLabel("تعذر العثور على ترخيص نشط لهذا الحساب."),
   license_inactive:deviceEN?'License inactive or expired.':window.btLabel("ترخيص الحساب غير نشط أو انتهت مدته."),
   license_device_limit_reached:deviceEN?'Device limit reached. Release a device or adjust the plan.':window.btLabel("وصل الحساب إلى الحد المسموح للأجهزة. حرّر جهازًا أو عدّل حد الخطة أولًا."),
   device_already_registered:deviceEN?'Device already registered to another account.':window.btLabel("هذا الجهاز مسجل لدى حساب آخر ولا يمكن ربطه هنا.")
 }[String(error?.message||'').replace(/^.*?:\s*/, '')]||(deviceEN?'Refresh the list and try again.':window.btLabel("تعذرت معالجة طلب الجهاز. حدّث القائمة وحاول مرة أخرى.")));
 if(can('license_device')){
   try{
     const result=await request('/rest/v1/rpc/bt_license_device_requests_admin_read',{token:session?.access_token,body:{}});
     const requests=Array.isArray(result?.requests)?result.requests:[];
     if(!requests.length)deviceRequests.append(node('p',(deviceEN?'No pending device requests.':window.btLabel("لا توجد طلبات أجهزة معلّقة.")),'cc-muted'));
     for(const item of requests){
       const card=node('section','','cc-card');
       card.style.overflowWrap='anywhere';
       const identity=node('h3',item.email||item.user_id);identity.dir='auto';card.append(identity);
       card.append(node('p',(deviceEN?'Plan: ':window.btLabel("الخطة: "))+({trial:(deviceEN?'Trial':window.btLabel("تجريبي")),professional:(deviceEN?'Professional':window.btLabel("احترافي")),business:'Business'})[item.edition]+(deviceEN?' · Active devices: ':window.btLabel(" · الأجهزة النشطة: "))+item.active_devices+(deviceEN?' of ':window.btLabel(" من "))+item.device_limit+(deviceEN?' · Requested: ':window.btLabel(" · الطلب: "))+date(item.requested_at),'cc-muted'));
       card.append(node('p',(deviceEN?'Device ID: ':window.btLabel("معرّف الجهاز: "))+item.device_id,'cc-muted'));
       const extra=item.edition==='business'&&item.active_devices>=item.device_limit;
       const en=document.documentElement.lang==='en';
       const amount=node('input'),currency=node('input');
       const mayApprove=extra?window.GoMemberAdmin?.grade===4:can('license_approve');
       if(extra&&mayApprove){
         amount.type='number';amount.min='0.01';amount.max='9999999999.99';amount.step='0.01';
         amount.placeholder=en?'Device cost':window.btLabel("تكلفة الجهاز");
         currency.placeholder=en?'Currency (EGP, USD…)':window.btLabel("رمز العملة مثل EGP");currency.maxLength=3;
         for(const field of [amount,currency]){field.setAttribute('aria-label',field.placeholder);field.dir='ltr';field.style.maxWidth='100%';field.style.boxSizing='border-box'}
         card.append(node('p',en?'Primary owner only. Records cost without collecting payment.':window.btLabel("للمالك الأساسي فقط. تُسجّل التكلفة دون تحصيل تلقائي.")),amount,currency);
       }
       if(mayApprove)card.append(btn(extra?(en?'Approve paid device':window.btLabel("اعتماد جهاز إضافي بتكلفة")):(deviceEN?'Approve device':window.btLabel("الموافقة على الجهاز")),async()=>{
         const cost=Number(amount.value),code=currency.value.trim().toUpperCase();
         if(extra&&(!amount.value||!amount.checkValidity()||!/^[A-Z]{3}$/.test(code)))return message(en?'Check cost and currency':window.btLabel("راجع التكلفة ورمز العملة"));
         const prompt=extra?(en?'Approve one more device and record '+cost.toFixed(2)+' '+code+' without collecting payment?':window.btLabel("اعتماد جهاز إضافي وتسجيل تكلفة ")+cost.toFixed(2)+' '+code+window.btLabel(" دون تحصيل؟")):(en?'Approve this device?':window.btLabel("السماح لهذا الجهاز باستخدام ترخيص الحساب؟"));
         if(!await confirmChange(prompt+'\n'+(item.email||item.user_id)+'\n'+item.device_id))return;
         try{
           await request('/rest/v1/rpc/'+(extra?'bt_approve_extra_device':'bt_license_device_request_admin_decide'),{token:session?.access_token,body:{p_user:item.user_id,p_device:item.device_id,...(extra?{p_amount:cost,p_currency:code}:{p_approve:true})}});
           lastDirty=false;message(en?'Device approved.':window.btLabel("تمت الموافقة على الجهاز."));await show(true);
         }catch(error){message(deviceRequestError(error));}
       }));
       if(can('license_reject'))card.append(btn(en?'Reject request':window.btLabel("رفض الطلب"),async()=>{
         if(!await confirmChange((en?'Reject this device request?':window.btLabel("رفض طلب ربط هذا الجهاز؟"))+'\n'+(item.email||item.user_id)+'\n'+item.device_id))return;
         try{
           await request('/rest/v1/rpc/bt_license_device_request_admin_decide',{token:session?.access_token,body:{p_user:item.user_id,p_device:item.device_id,p_approve:false}});
           lastDirty=false;message(en?'Request rejected.':window.btLabel("تم رفض الطلب."));await show(true);
         }catch(error){message(deviceRequestError(error));}
       }));
       deviceRequests.append(card);
     }
   }catch(error){
     if(error.code==='PGRST202'||error.status===404)deviceRequests.append(node('p',(deviceEN?'Device requests require database update 050.':window.btLabel("ميزة طلبات الأجهزة تحتاج تطبيق تحديث قاعدة البيانات 050.")),'cc-muted'));
     else if(String(error.message||'').includes('license_admin_required'))deviceRequests.append(node('p',(deviceEN?'Device management permission required.':window.btLabel("تحتاج إلى صلاحية إدارة الأجهزة.")),'cc-error'));
     else throw error;
   }
 }else deviceRequests.append(node('p',(deviceEN?'Ask the owner for device management permission.':window.btLabel("عرض الطلبات يحتاج صلاحية إدارة الأجهزة من المالك.")),'cc-muted'));

 const assign=panel(deviceEN?'Assign or edit a license':window.btLabel("إضافة أو تعديل ترخيص"));
 assign.append(node('p',deviceEN?'Select a registered GO~FREE account. Service keys are hidden.':window.btLabel("اختر حساب GO~FREE مسجلًا. لا تُعرض مفاتيح Firebase أو Supabase أو Render هنا."),'cc-muted'));
 const userOptions=customers.map(x=>[x.user_id,x.email||x.user_id]);
 const planOptions=policies.filter(x=>x.enabled).map(x=>[x.edition,deviceEN?x.edition+' · '+x.device_limit+' devices':({trial:window.btLabel("تجريبي"),professional:window.btLabel("احترافي"),business:'Business'})[x.edition]+window.btLabel(" · حد ")+x.device_limit+window.btLabel(" جهاز")]);
 const controls=can('license_set')?form(assign,[
   ['user_id',deviceEN?'Customer account':window.btLabel("حساب العميل"),'select',userOptions[0]?.[0]||'',userOptions],
   ['edition',deviceEN?'Plan':window.btLabel("الخطة"),'select','trial',planOptions],
   ['state',deviceEN?'Status':window.btLabel("الحالة"),'select','active',[['active',window.btLabel("نشط")],['paused',window.btLabel("موقوف مؤقتًا")],['revoked',window.btLabel("ملغى")]]],
   ['expires_at',deviceEN?'Expires on (leave blank to keep the current date or use the new plan default)':window.btLabel("ينتهي في (فارغ يحفظ التاريخ لنفس الخطة أو يستخدم الافتراضي لخطة جديدة)"),'datetime-local',''],
   ['device_limit',deviceEN?'Device limit':window.btLabel("حد الأجهزة"),'number',trial?.device_limit||1]
 ],async values=>{
   if(!values.user_id)throw Error(deviceEN?'No registered accounts available.':window.btLabel("لا توجد حسابات مسجلة للاختيار."));
   const limit=Number(values.device_limit);
   if(!Number.isInteger(limit)||limit<1||limit>100)throw Error(deviceEN?'Enter a device limit from 1 to 100.':window.btLabel("أدخل حد أجهزة بين 1 و100."));
   const expires=values.expires_at?new Date(values.expires_at).toISOString():null;
   const account=customers.find(c=>c.user_id===values.user_id);
   if(!account||!values.edition||!values.state||controls.state.selectedOptions[0]?.disabled)throw Error(deviceEN?'Select an authorized plan and status.':window.btLabel("اختر خطة وحالة مسموحًا بهما."));
   const review=[deviceEN?'Save license changes?':window.btLabel("حفظ تغييرات الترخيص؟"),account.email||account.user_id,values.edition,controls.state.selectedOptions[0].textContent,(deviceEN?'Devices ':window.btLabel("الأجهزة "))+limit,expires||((account.edition===values.edition&&account.expires_at)|| (deviceEN?'Plan default':window.btLabel("الإعداد الافتراضي للخطة")))];
   if(!await confirmChange(review.join('\n')))return false;
   try{await request('/rest/v1/rpc/bt_license_admin_set',{token:session?.access_token,body:{
     p_user:values.user_id,p_edition:values.edition,p_state:values.state,
     p_expires_at:expires,p_device_limit:limit
   }});}catch(error){
     if(error.message==='license_transition_required')throw Error(deviceEN?'A separate permission is required to change this license status.':window.btLabel("تغيير حالة هذا الترخيص يحتاج صلاحية مستقلة."));
     if(error.message==='refresh_license_limit')throw Error(deviceEN?'The device limit changed. Refresh before saving.':window.btLabel("تغيّر حد الأجهزة. حدّث القائمة قبل الحفظ."));
     if(error.message==='manual_expiry_required')throw Error(deviceEN?'Set an expiry date or configure the paid plan duration.':'حدّد تاريخ انتهاء الترخيص أو اضبط مدة الخطة المدفوعة.');
     if(error.message==='license_expiry_must_be_future')throw Error(deviceEN?'Select a future expiration date to renew.':window.btLabel("اختر تاريخ انتهاء مستقبليًا لتجديد الترخيص."));
     throw error;
   }
 },deviceEN?'Save':window.btLabel("حفظ")):null;
 if(!can('license_set'))assign.append(node('p',deviceEN?'You can view licenses. Assigning a plan requires a separate permission.':window.btLabel("عرض التراخيص متاح لك، لكن إسناد الخطط يحتاج صلاحية مستقلة من المالك."),'cc-muted'));
 if(controls){
   const editionLimit=new Map(policies.map(x=>[x.edition,Number(x.device_limit)||1]));
   const syncLimit=()=>{
     const minimum=editionLimit.get(controls.edition.value)||1;
     
     const existing=customers.find(c=>c.user_id===controls.user_id.value&&c.edition===controls.edition.value);
     controls.device_limit.value=String(existing?.device_limit||minimum);
     controls.device_limit.min=controls.device_limit.value;
     controls.device_limit.readOnly=true;
   };
   const current=node('p','','cc-muted');
   current.setAttribute('role','status');
   controls.user_id.closest('form').before(current);
   function loadAccount(){
     const c=customers.find(x=>x.user_id===controls.user_id.value);
     controls.edition.value=c?.edition||planOptions[0]?.[0]||'';
     controls.expires_at.value='';
     const expired=c?.state==='expired'||(c?.expires_at&&Date.parse(c.expires_at)<=Date.now());
     const resume=c?.state==='paused'||c?.state==='revoked'||expired;
     const state=expired&&c?.state==='expired'?'active':c?.state||'active';
     const labels=deviceEN?{active:'Active',paused:'Paused',revoked:'Revoked'}:{active:window.btLabel("نشط"),paused:window.btLabel("موقوف مؤقتًا"),revoked:window.btLabel("ملغى")};
     for(const opt of controls.state.options){
       opt.textContent=labels[opt.value];
       opt.disabled=opt.value==='active'?Boolean(resume&&!can('license_resume')):!can(opt.value==='paused'?'license_pause':'license_revoke');
     }
     controls.state.value=state;
     current.textContent=[c?.edition|| (deviceEN?'No license':window.btLabel("بدون ترخيص")),c?.edition?labels[state]:'',expired?(deviceEN?'Expired':window.btLabel("منتهي")):'',c?.expires_at?date(c.expires_at):'',resume&&!can('license_resume')?(deviceEN?'Reactivation requires permission.':window.btLabel("إعادة التفعيل تحتاج صلاحية مستقلة.")):''].filter(Boolean).join(' · ');
     syncLimit();
   }
   controls.user_id.addEventListener('change',loadAccount);controls.edition.addEventListener('change',syncLimit);loadAccount();
 }

 const list=panel(window.btLabel("حسابات العملاء والأجهزة"));
 if(!customers.length){list.append(node('p',window.btLabel("لا توجد حسابات مسجلة."),'cc-muted'));return;}
 for(const customer of customers){
   const label=[customer.email||customer.user_id,customer.edition?({trial:window.btLabel("تجريبي"),professional:window.btLabel("احترافي"),business:'Business'})[customer.edition]+' · '+customer.state:window.btLabel("لا يوجد ترخيص")].join(' · ');
   const details=node('details','','cc-card'),summary=node('summary',label);details.append(summary);
   details.append(node('p',customer.edition?window.btLabel("البداية: ")+date(customer.started_at)+window.btLabel(" · الانتهاء: ")+date(customer.expires_at)+window.btLabel(" · حد الأجهزة: ")+customer.device_limit:window.btLabel("لم يُنشأ ترخيص لهذا الحساب."),'cc-muted'));
   const devices=Array.isArray(customer.devices)?customer.devices:[];
   if(window.GoMemberAdmin?.grade===4&&customer.state==='active'){
     const en=document.documentElement.lang==='en';
     const enrollment=node('details','','cc-card');
     enrollment.append(node('summary',en?'Register a ZAM computer':window.btLabel("ربط كمبيوتر ZAM")),
       node('p',en?'Use the device identifier shown in ZAM setup. This counts against the plan limit. After registration, issue a serial from the device row.':window.btLabel("استخدم معرّف الجهاز الظاهر في إعداد ZAM. يُحسب الكمبيوتر ضمن حد أجهزة الخطة. بعد الربط، أصدر السيريال من صف الجهاز."),'cc-muted'));
     const fields=form(enrollment,[['fingerprint',en?'ZAM device identifier':window.btLabel("معرّف جهاز ZAM"),'text','']],async values=>{
       const fingerprint=values.fingerprint.trim().toLowerCase();
       if(!/^[a-f0-9]{64}$/.test(fingerprint))throw Error(en?'Enter the 64-character device identifier.':window.btLabel("أدخل معرّف الجهاز المكوّن من 64 خانة."));
       if(!await confirmChange(en?'Register this computer for '+(customer.email||customer.user_id)+'?':window.btLabel("ربط هذا الكمبيوتر بحساب ")+(customer.email||customer.user_id)+'؟'))return false;
       try{
         await request('/rest/v1/rpc/bt_owner_enroll_zam_device',{token:session?.access_token,
           body:{p_user:customer.user_id,p_fingerprint:fingerprint}});
       }catch(error){
         const prompts={
           license_device_limit_reached:en?'The plan has reached its device limit.':window.btLabel("وصلت الخطة إلى حد الأجهزة."),
           device_already_registered:en?'This computer is already registered.':window.btLabel("هذا الكمبيوتر مسجّل بالفعل."),
           restore_desktop_device_required:en?'Restore this computer from the device list.':window.btLabel("استعد هذا الكمبيوتر من قائمة الأجهزة."),
           primary_owner_required:en?'Sign in as primary owner and confirm two-step verification.':window.btLabel("سجّل دخول المالك الأساسي وأكّد التحقق بخطوتين."),
           license_inactive:en?'The selected license is inactive.':window.btLabel("الترخيص المحدد غير نشط.")
         };
         if(Object.hasOwn(prompts,error.message))throw Error(prompts[error.message]);
         throw error;
       }
     },en?'Register computer':window.btLabel("ربط الكمبيوتر"));
     Object.assign(fields.fingerprint,{dir:'ltr',required:true,maxLength:64,autocomplete:'off',spellcheck:false});
     details.append(enrollment);
   }
   if(devices.length){
     const table=node('div','','cc-table-wrap'),gridTable=node('table','','cc-table'),head=node('thead'),hr=node('tr');
     for(const title of [window.btLabel("معرّف الجهاز"),window.btLabel("الحالة"),window.btLabel("أُضيف"),window.btLabel("الإجراء")])hr.append(node('th',title));head.append(hr);gridTable.append(head);
     const body=node('tbody');
     for(const device of devices){
       const row=node('tr'),idCell=node('td'),code=node('code',device.device_id);
       if(device.device_id.startsWith('zam-'))idCell.append(node('div','ZAM'));
       idCell.append(code);
       row.append(idCell,node('td',device.state==='active'?window.btLabel("نشط"):window.btLabel("محذوف")),node('td',date(device.added_at)));
       const actionCell=node('td');
       if(can(device.state==='active'?'license_remove':'license_restore'))actionCell.append(btn(device.state==='active'?window.btLabel("إزالة الجهاز"):window.btLabel("استعادة الجهاز"),async()=>{
         if(!await confirmChange(device.state==='active'?window.btLabel("إزالة هذا الجهاز من الترخيص؟"):window.btLabel("إعادة هذا الجهاز إلى الترخيص؟")))return;
         await request('/rest/v1/rpc/bt_license_admin_device',{token:session?.access_token,body:{
           p_user:customer.user_id,p_device:device.device_id,p_action:device.state==='active'?'remove':'restore'
         }});
         lastDirty=false;message(window.btLabel("تم تحديث الجهاز."));await show(true);
       }));deviceSerialActions(actionCell,customer,device);row.append(actionCell);body.append(row);
     }
     gridTable.append(body);table.append(gridTable);details.append(table);
   }else details.append(node('p',window.btLabel("لا توجد أجهزة مربوطة بهذا الترخيص."),'cc-muted'));
   list.append(details);
 }
}
function renderAuditRows(rows){
 const en=document.documentElement.lang==='en';
 const t=(ar,english)=>en?english:ar;
 const yn=v=>v==='true'?t('مسموح','Allowed'):t('ممنوع','Denied');
 function describe(r){
  const raw=String(r.action??'');
  const change=/^operator:customer_read:([0-9a-f-]{36}):(true|false)->(true|false)$/i.exec(raw);
  const download=/^admin_download:([0-9a-f-]{36}):(true|false)$/i.exec(raw);
  const m=change||download;
  if(!m)return {...r,label:raw};
  return {...r,target:m[1],label:change?t('الاطلاع على بيانات العملاء','Customer data access')+' · '+t(window.btLabel("من ")+yn(m[2])+window.btLabel(" إلى ")+yn(m[3]),'From '+yn(m[2])+' to '+yn(m[3])):t('تنزيل تطبيق الإدارة','Admin app download')+' · '+yn(m[2])};
 }
 const host=panel(t('آخر ٣٠٠ إجراء إداري كحد أقصى','Up to 300 recent admin actions'));
 grid(rows.map(describe),[
  [t('التاريخ والوقت','Date and time'),r=>r.created_at?new Date(r.created_at).toLocaleString(en?'en-GB':'ar-EG'):'—'],
  [t('من نفّذ الإجراء','Performed by'),r=>r.email||'—'],
  [t('الإجراء','Action'),r=>{
    if(!r.target)return r.label;
    const details=node('details'),summary=node('summary',r.label),code=node('code',r.action);
    code.dir='ltr';code.style.overflowWrap='anywhere';
    details.append(summary,node('p',t('معرّف المتحكم','Controller ID')),node('bdi',r.target),node('p',t('السجل الأصلي','Original event')),code);
    return details;
  }]
 ],null,host);
}
const sections={
 'bridge-accounts':showBridgeAccounts,
 trials:renderTrials,
 services:healthReport,
 policies:()=>policyReview(panel(document.documentElement.lang==='en'?'Policies':'السياسات')),
 pricing:()=>priceReview(panel(document.documentElement.lang==='en'?'Price list and offers':'قائمة الأسعار والعروض'),true),
 ads:()=>window.BTAdsAdmin(panel(document.documentElement.lang==='en'?'Ads':'إدارة الإعلانات'),body=>request('/rest/v1/rpc/bt_ads_admin',{token:session?.access_token,body})),
 plans:()=>renderPlanLimits(panel(document.documentElement.lang==='en'?'Plan limits':window.btLabel("حدود الخطط"))),
 licenses:renderLicenses,
 operators:()=>GoMemberAdmin.renderExtra(panel(window.btLabel("درجات وصلاحيات المتحكمين")),'operators'),
 telegram:()=>GoMemberAdmin.renderExtra(panel(window.btLabel("تنبيهات تسجيل الأعضاء")),'telegram'),
 'operator-profile':()=>GoMemberAdmin.renderExtra(panel(window.btLabel("تعديل بيانات المتحكم")),'operator-profile'),
 async overview(){const d=await read('overview');cards(d);chart(d);const p=panel(window.btLabel("حالة النشر حسب المنصة"));grid(d.social||[],[[window.btLabel("المنصة"),r=>r.provider],[window.btLabel("الحالة"),r=>pill(r.status)],[window.btLabel("العدد"),r=>r.total]],null,p);},
 async reports(){await sections.overview();await healthReport();const p=panel(window.btLabel("تصدير ملخص الإحصائيات"));p.append(btn(window.btLabel("تصدير CSV"),async()=>{const d=await read('overview');const text=['metric,value',...Object.entries(d).filter(([,v])=>!Array.isArray(v)).map(([k,v])=>k+','+v)].join('\n');const a=node('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/csv'}));a.download='GO-FREE-report.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}));},
 async requests(){return delegatedEnroll();},
 async devices(){if(window.GoMemberAdmin?.grade>0&&window.GoMemberAdmin.grade<4)return delegatedBound();
  const rows=await read('devices');
  const states={active:window.btLabel("نشط"),frozen:window.btLabel("مجمّد"),deleted:window.btLabel("في سلة الأجهزة"),deregistered:window.btLabel("أُلغي التسجيل")};
  const status=r=>r.device_state||(r.revoked?'frozen':'active');
  const p=panel(window.btLabel("إدارة الأجهزة"));
  p.append(node('p',window.btLabel("التجميد والحذف القابل للاستعادة يوقفان الوصول. إلغاء تسجيل الجهاز يحرر ربطه ويُبقي الحساب ورقم الجوال قائمين."),'cc-muted'));
  grid(rows,[[window.btLabel("الحساب"),r=>r.email],[window.btLabel("الجوال"),r=>r.phone],[window.btLabel("النوع"),r=>r.is_primary?window.btLabel("مالك أساسي"):r.role],
    [window.btLabel("الجهاز"),r=>r.label||r.device_id.slice(0,12)],[window.btLabel("الإصدار"),r=>r.version],[window.btLabel("آخر اتصال"),r=>date(r.last_seen)],
    [window.btLabel("الحالة"),r=>pill(states[status(r)])]],r=>{
    const data={user_id:r.user_id,device_id:r.device_id};
    const state=status(r);
    if(state==='deregistered')return node('span',window.btLabel("متاح للتسجيل من جديد"),'cc-muted');
    const action=(label,prompt,name)=>btn(label,()=>confirmAction(prompt,name,data));
    if(!r.device_state)return rowActions(state==='frozen'?
      action(window.btLabel("فك التجميد"),window.btLabel("استعادة هذا الجهاز؟"),'device_restore'):
      action(window.btLabel("تجميد الجهاز"),window.btLabel("تجميد وصول هذا الجهاز؟"),'device_revoke'));
    const options=[
      state==='active'?action(window.btLabel("تجميد الجهاز"),window.btLabel("تجميد وصول هذا الجهاز؟"),'device_revoke'):
        action(state==='frozen'?window.btLabel("فك التجميد"):window.btLabel("استعادة من السلة"),
          r.previous_state==='frozen'?window.btLabel("استعادة الجهاز إلى حالة التجميد؟"):window.btLabel("استعادة هذا الجهاز؟"),'device_restore'),
      action(window.btLabel("إلغاء تسجيل الجهاز"),window.btLabel("إلغاء ربط هذا الجهاز وإتاحة تسجيله من جديد؟ سيظل الحساب ورقم الجوال قائمين."),'device_deregister')
    ];
    if(state!=='deleted')options.splice(1,0,action(window.btLabel("نقل إلى سلة الأجهزة"),window.btLabel("حذف الجهاز إلى السلة القابلة للاستعادة؟"),'device_delete'));
    return rowActions(...options);
  },p);
 },
 async vip(){if(window.GoMemberAdmin?.grade>0&&window.GoMemberAdmin.grade<4)return delegatedVip();const rows=await read('vip');grid(rows,[[window.btLabel("الحساب"),r=>r.email],[window.btLabel("الحالة"),r=>pill(r.status==='approved'&&Date.parse(r.expires_at)<=Date.now()?'expired':r.status)],[window.btLabel("الحصة الإضافية"),r=>r.added_quota],[window.btLabel("تاريخ الطلب"),r=>date(r.requested_at)],[window.btLabel("الانتهاء"),r=>date(r.expires_at)]],r=>{
 if(r.status==='pending'){const bonus=node('input');bonus.type='number';bonus.min=1;bonus.max=1000000;bonus.value=100;bonus.setAttribute('aria-label',window.btLabel("الحصة الإضافية"));const days=node('input');days.type='number';days.min=1;days.max=365;days.value=30;days.setAttribute('aria-label',window.btLabel("المدة بالأيام"));
 const d=node('div');d.append(bonus,days,rowActions(btn(window.btLabel("قبول"),()=>confirmAction(window.btLabel("تفعيل VIP بالرصيد والمدة المحددين؟"),'vip_decide',{user_id:r.user_id,approve:true,bonus:Number(bonus.value),days:Number(days.value)})),btn(window.btLabel("رفض"),()=>confirmAction(window.btLabel("رفض طلب VIP؟"),'vip_decide',{user_id:r.user_id,approve:false}))));return d;}
 return r.status==='approved'?rowActions(btn(window.btLabel("إلغاء الاشتراك"),()=>confirmAction(window.btLabel("إلغاء اشتراك VIP؟"),'vip_revoke',{user_id:r.user_id}))):node('span','—');});},
 async 'provider-keys'(){
 if(currentAal()!=='aal2'){
   const english=document.documentElement.lang==='en';
   const gate=panel(english?'Provider access':window.btLabel("إدارة مفاتيح المزوّدين"));
   gate.append(btn(english?'Verify in two steps':window.btLabel("التحقق بخطوتين"),async()=>{
     await ensureAdminMfa();
     if(currentAal()!=='aal2')await enrollAdminMfa();
     if(currentAal()==='aal2')await show(true);
   }));
   return;
 }
 const api=body=>request('/functions/v1/office-run',{token:session?.access_token,body});
 const [data,users]=await Promise.all([api({action:'provider-keys-list',includeGrants:true}),read('users')]);
 const p=panel(window.btLabel("مفاتيح المزوّدين"));
 p.append(node('p',window.btLabel("اختر المزوّد واحفظ مفتاحه. للمزوّدين الداعمين، اختر «ربط ببوابة Render» عند الحفظ أو من الاتصال المحفوظ."),'cc-muted'));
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
 const [providerField,byProvider]=field(window.btLabel("المزوّد"),'select','',[]),details=node('div');
 p.append(providerField,details);
 const displayName=provider=>provider.label||({openrouter:'OpenRouter',groq:'Groq',google:'Gemini',cloudflare:'Cloudflare'}[provider.id]||provider.id);
 const names=new Map(availableUsers.map(u=>[u.id,u.email]));
 function showProvider(provider){
  selectedCredentialProvider=provider.id;
  details.replaceChildren(node('h4',displayName(provider)));
  if(provider.manual){
   const entry=node('form','','cc-form');
   const [labelField,label]=field(window.btLabel("اسم الاتصال (اختياري)"),'text');label.maxLength=80;
   const [keyField,key]=field(window.btLabel("مفتاح API"),'password');key.required=true;key.maxLength=1024;key.dir='ltr';key.autocomplete='off';
   const [accountField,account]=field(window.btLabel("معرّف حساب Cloudflare"),'text');account.required=Boolean(provider.accountId);account.maxLength=32;account.dir='ltr';
   const save=node('button',window.btLabel("حفظ مفتاح API"));save.type='submit';
   const [renderField,renderLink]=field(window.btLabel("ربط ببوابة Render"),'checkbox');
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
     message(provider.render&&renderLink.checked?window.btLabel("تم حفظ المفتاح. بوابة Render هتستلمه في التحديث القادم.")
       :result.verified?window.btLabel("تم التحقق من المفتاح وحفظه."):window.btLabel("تم حفظ المفتاح مشفّرًا. تشغيل نماذجه يحتاج دعم المسار واعتماد النموذج."));
     if(entry.isConnected)await show(true);
    }catch(error){if(entry.isConnected)message(error.message,true);}
    finally{save.disabled=false;byProvider.disabled=false;busyAction=false;}
   };
   details.append(entry);
   if(!provider.runnable&&!provider.render)details.append(node('p',window.btLabel("حفظ المفتاح يربطه بحسابك. تشغيل النماذج يحتاج مسارًا معتمدًا."), 'cc-muted'));
   if(provider.keyless)details.append(node('p',window.btLabel("المفتاح اختياري للمسارات التي تدعم الاستخدام بدون حساب."),'cc-muted'));
  }
  if(provider.oauth||(!provider.manual&&provider.id==='openrouter'&&provider.runnable)){
   const [caption,label]=field(window.btLabel("اسم الاتصال (اختياري)"),'text');label.maxLength=80;details.append(caption);
   details.append(btn(window.btLabel("ربط حساب جديد"),async()=>{
    const popup=window.open('about:blank','_blank');
    if(!popup)throw Error(window.btLabel("اسمح بفتح نافذة الربط في المتصفح."));
    const account=session?.user?.id;
    const current=()=>status.isConnected && account && session?.user?.id===account;
    byProvider.disabled=true;
    try{
     lastDirty=true;
     const result=await api({action:'provider-key-oauth-start',provider:provider.id,label:label.value});
     if(!current()){popup.close();return;}
     const target=new URL(result.url);
     if(target.origin!=='https://openrouter.ai'||target.pathname!=='/auth'||target.username||target.password||
        !result.keyId||target.searchParams.get('state')!==result.keyId)throw Error(window.btLabel("رابط التفويض غير صالح"));
     popup.opener=null;popup.location.href=target.href;
     status.textContent=window.btLabel("أكمل الموافقة في نافذة OpenRouter. بنحدّث مفاتيحك تلقائيًا.");
     // Android destroys the popup after handing authorization to the browser.
     for(let attempt=0;attempt<100;attempt++){
      await new Promise(resolve=>setTimeout(resolve,3000));
      if(!current())return;
      const answer=await api({action:'provider-key-oauth-status',keyId:result.keyId});
      if(!current())return;
      if(answer.connected){lastDirty=false;await show(true);return;}
     }
     status.textContent=window.btLabel("لو انتهيت من الموافقة، حدّث الصفحة لعرض الاتصال.");
    }catch(err){popup.close();throw err;}finally{byProvider.disabled=false;if(current())lastDirty=false;}
   }));
  }
  const status=node('p','','cc-muted');details.append(status);
  const mine=data.mine.filter(k=>k.provider===provider.id);
  for(const key of mine){
   const group=node('div','','cc-panel');
   group.append(node('h4',key.label));
   if(provider.manual&&data.canReplace===true){
    const fold=node('details');
    fold.append(node('summary',window.btLabel("استبدال المفتاح")));
    const [newField,replacement]=field(window.btLabel("المفتاح الجديد"),'password');
    replacement.autocomplete='new-password';replacement.maxLength=1024;replacement.dir='ltr';
    const [idField,accountInput]=field(window.btLabel("معرّف حساب Cloudflare"),'text');
    if(provider.accountId)fold.append(idField);
    fold.append(newField,btn(window.btLabel("حفظ البديل"),async()=>{
     if(!replacement.value.trim())throw Error(window.btLabel("أدخل المفتاح الجديد."));
     if(!await confirmChange(window.btLabel("استبدال المفتاح مع إبقاء صلاحيات الاستخدام الحالية؟")))return;
     try{
      const result=await api({action:'provider-key-replace',provider:provider.id,keyId:key.id,key:replacement.value,
        ...(provider.accountId?{accountId:accountInput.value}:{})});
      fold.open=false;
      message(result.verified?window.btLabel("تم التحقق واستبدال المفتاح."):window.btLabel("تم الاستبدال دون تحقق من المزوّد."));
     }finally{replacement.value='';accountInput.value='';}
    }));
    group.append(fold);
   }
   if(provider.render){
     const state=node('p',key.render_enabled?window.btLabel("الربط مفعّل. افحص الحالة للتأكد من استلام المفتاح."):window.btLabel("الربط غير مفعّل."),'cc-muted');
     state.setAttribute('role','status');
     group.append(state,btn(key.render_enabled?window.btLabel("إيقاف الربط ببوابة Render"):window.btLabel("ربط ببوابة Render"),async()=>{
       await api({action:'provider-key-render-link',keyId:key.id,enabled:!key.render_enabled});
       message(key.render_enabled?window.btLabel("اتوقف الربط. Render هيطبّق الإيقاف في التحديث القادم."):window.btLabel("اتفعّل الربط. Render هتستلم المفتاح في التحديث القادم."));
       await show(true);
     }),btn(window.btLabel("فحص حالة Render"),async()=>{
       const result=await api({action:'provider-key-render-status'});
       const imported=result.keys?.find(row=>row.id===key.id);
       state.textContent=imported
         ?imported.status==='healthy'?window.btLabel("Render استلم المفتاح والمزوّد قبله."):key.render_enabled?window.btLabel("Render استلم المفتاح. فحص المزوّد لسه ما أكدش صلاحيته."):window.btLabel("Render لسه بيطبّق إيقاف الربط.")
         :key.render_enabled?window.btLabel("Render لسه ما استلمش المفتاح. افحص بعد التحديث القادم."):window.btLabel("المفتاح غير مستخدم في Render.");
     }));
   }
   if(provider.check)group.append(btn(window.btLabel("فحص المفتاح"),async()=>{
    await api({action:'provider-key-check',keyId:key.id});message(window.btLabel("المزوّد قبل المفتاح."));
   }));
   const callAndUpdate=async(action,userId)=>{await api({action,keyId:key.id,userId});await show(true);};
   if(provider.runnable&&data.canReplace===true){
    const [caption,pick]=field(window.btLabel("امنح مستخدمًا صلاحية الاستخدام"),'select','',userOptions(availableUsers));
    group.append(caption,btn(window.btLabel("منح صلاحية"),async()=>{if(!pick.value)throw Error(window.btLabel("اختر المستخدم أولًا."));await callAndUpdate('provider-key-grant',pick.value);}));
   }
   for(const grant of data.grants.filter(g=>g.keyId===key.id)){
    group.append(rowActions(node('span',names.get(grant.userId)||grant.userId),
      btn(window.btLabel("سحب الصلاحية"),()=>callAndUpdate('provider-key-revoke',grant.userId))));
   }
   group.append(btn(window.btLabel("إزالة الاتصال"),async()=>{if(await confirmChange(window.btLabel("إزالة الاتصال وسحب صلاحيات استخدامه؟")))await callAndUpdate('provider-key-remove');}));
   details.append(group);
  }
  if(!mine.length)details.append(node('p',window.btLabel("لا توجد اتصالات لهذا المزوّد."),'cc-muted'));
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
 async models(){if(window.GoMemberAdmin?.grade>0&&window.GoMemberAdmin.grade<4)return delegatedCatalog('model');
 const owner=session?.user?.id;
 if(!owner)return;
 let registryUnavailable=false;
 const rows=await read('models').catch(()=>{registryUnavailable=true;return [];});
 if(session?.user?.id!==owner)return;
 const callGateway=async body=>{
   const token=session?.user?.id===owner?session.access_token:null;
   if(!token)throw Error(window.btLabel("سجّل الدخول من جديد."));
   const response=await fetch(server+'/functions/v1/office-run',{redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',method:'POST',headers:{apikey:publicKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(['freellm-test','gateway-managed-publish','gateway-managed-models'].includes(body.action)?95000:30000)});
   const result=await response.json();
   if(!response.ok)throw Object.assign(Error(result.message||window.btLabel("تعذر الاتصال")),{status:response.status});
   return result;
 };
 mountModelRoutine(callGateway,owner);
 mountManagedModels(callGateway,owner);
 if(registryUnavailable)root.append(node('p',window.btLabel("تعذر تحديث سجل النماذج المفعّلة. يمكنك مراجعة كتالوج المزوّدين أدناه."),'cc-muted'));const p=panel(window.btLabel("إضافة أو تعديل نموذج"));
 p.append(node('p',window.btLabel("الكتالوج في التطبيق فارغ إلى أن يتم نشر نموذج من هنا. تأكد من مجانية النموذج وإتاحته لدى المزوّد."),'cc-muted'));
 const category=[['text',window.btLabel("نصوص")],['image',window.btLabel("صور")],['video',window.btLabel("فيديو")],['audio',window.btLabel("صوت")],['animation',window.btLabel("أنيميشن")],['cartoon',window.btLabel("كرتون")],['tracking',window.btLabel("متابعة الأعمال")]];
 const input=form(p,[['id',window.btLabel("معرّف النموذج"),'text',''],['provider',window.btLabel("المزوّد"),'text','OpenRouter'],['label',window.btLabel("الاسم الظاهر"),'text',''],['category',window.btLabel("التصنيف"),'select','text',category],['free_verified',window.btLabel("تم التأكد من أن النموذج مجاني"),'checkbox',false],['enabled',window.btLabel("إتاحته في التطبيق"),'checkbox',false],['vip_only',window.btLabel("خاص بمشتركي VIP"),'checkbox',false]],async v=>{if(!v.id||!v.label||!v.provider)throw Error(window.btLabel("أكمل بيانات النموذج."));if(rows.some(m=>m.id===v.id&&m.provider!==v.provider))throw Error(window.btLabel("معرّف النموذج مستخدم لدى مزوّد آخر."));await mutate('model_save',v);});
 const gateway=panel(window.btLabel("بوابة FreeLLMAPI الشخصية"));
 const labelStatus={ready:window.btLabel("جاهز"),needsKey:window.btLabel("يحتاج مفتاح أو تفعيل"),exhausted:window.btLabel("الحصة مستنفدة"),unknown:window.btLabel("غير معروف")};
 mountModelCatalog(gateway,owner,'freellm-catalog',window.btLabel("تحديث الكتالوج وحالة الاستخدام"),callGateway,
   [[window.btLabel("النموذج"),r=>r.name],[window.btLabel("المعرّف"),r=>r.id],[window.btLabel("المزوّدون"),r=>r.platforms?.length?r.platforms.join('، '):r.upstream],[window.btLabel("التصنيف"),r=>r.category],[window.btLabel("الحالة"),r=>pill(labelStatus[r.status]||window.btLabel("غير معروف"))],[window.btLabel("اعتماد مجاني"),r=>r.approved?window.btLabel("معتمد"):window.btLabel("غير معتمد")]],
   (r,fresh,setStatus)=>{
     const choose=btn(window.btLabel("اختيار"),()=>{
       if(registryUnavailable)throw Error(window.btLabel("حدّث سجل النماذج أولًا للتحقق من المعرّف."));
       if(rows.some(m=>m.id===r.id&&m.provider!=='FreeLLMAPI'))throw Error(window.btLabel("المعرّف مستخدم بالفعل لدى مزوّد آخر. لن يتم استبداله."));
       input.id.value=r.id;input.label.value=r.name;input.provider.value='FreeLLMAPI';input.category.value=['text','image','audio','video'].includes(r.category)?r.category:'text';
       input.free_verified.checked=Boolean(r.approved);input.enabled.checked=false;input.vip_only.checked=false;p.scrollIntoView({behavior:'smooth'});lastDirty=true;
     });
     const test=btn(window.btLabel("اختبار وإتاحة"),async()=>{
       if(busyAction)return;
       busyAction=true;
       try{
         const answer=await callGateway({action:'freellm-test',model:r.id,publish:true});
         setStatus(r.name+' • '+(answer.published?window.btLabel("نجح الفحص وتمت الإتاحة"):window.btLabel("فشل الفحص")));
       }finally{busyAction=false;}
     });
     choose.disabled=!fresh||registryUnavailable;
     test.disabled=!fresh||!r.approved||r.status!=='ready'||r.id.startsWith('managed/');
     return rowActions(choose,test);
   });
 const search=panel(window.btLabel("استكشاف النماذج المجانية على OpenRouter"));
 mountModelCatalog(search,owner,'openrouter-catalog',window.btLabel("جلب الكتالوج المجاني"),callGateway,
   [[window.btLabel("النموذج"),r=>r.name],[window.btLabel("المعرّف"),r=>r.id],[window.btLabel("المخرجات"),r=>r.output]],(r,fresh)=>{
     const choose=btn(window.btLabel("اختيار"),()=>{
       if(registryUnavailable)throw Error(window.btLabel("حدّث سجل النماذج أولًا للتحقق من المعرّف."));
       input.id.value=r.id;input.label.value=r.name;input.provider.value='OpenRouter';input.category.value=r.output.includes('image')?'image':'text';input.free_verified.checked=true;input.enabled.checked=false;input.vip_only.checked=false;lastDirty=true;
     });
     choose.disabled=!fresh||registryUnavailable;
     return choose;
   });
 grid(rows,[[window.btLabel("النموذج"),r=>r.label],[window.btLabel("المزوّد"),r=>r.provider],[window.btLabel("التصنيف"),r=>r.category],[window.btLabel("الظهور"),r=>pill(r.control_published&&r.enabled&&!r.retired_at?window.btLabel("مفعّل"):window.btLabel("غير منشور"))],[window.btLabel("الفحص"),r=>r.healthy===true?pill('healthy'):r.healthy===false?pill('failed'):window.btLabel("غير مختبر")]],r=>rowActions(btn(window.btLabel("تعديل"),()=>{for(const k of ['id','provider','label','category'])input[k].value=r[k];input.free_verified.checked=r.free_verified;input.enabled.checked=r.enabled&&r.control_published;input.vip_only.checked=r.control_vip_only;p.scrollIntoView({behavior:'smooth'});lastDirty=true;}),btn(window.btLabel("إزالة من التطبيق"),()=>confirmAction(window.btLabel("إيقاف النموذج وإخفاؤه مع الحفاظ على السجل؟"),'model_disable',{id:r.id}))))},
 async social(){const d=await read('social');const p=panel(window.btLabel("الاتصالات المسجلة"));grid(d.connections||[],[[window.btLabel("المنصة"),r=>r.provider],[window.btLabel("الحسابات المرتبطة"),r=>r.connected_accounts]],null,p);const h=panel(window.btLabel("سجل النشر"));grid(d.publications||[],[[window.btLabel("المستخدم"),r=>r.email],[window.btLabel("المنصة"),r=>r.provider],[window.btLabel("العنوان"),r=>r.title],[window.btLabel("الحالة"),r=>pill(r.status)],[window.btLabel("آخر تحديث"),r=>date(r.updated_at)]],null,h);},
 async releases(){if(window.GoMemberAdmin?.grade>0&&window.GoMemberAdmin.grade<4)return delegatedCatalog('release');const rows=await read('releases');const p=panel(window.btLabel("إدارة الإصدار وموعد الإتاحة"));p.append(node('p',window.btLabel("أدخل رابط APK موقّع ومتاح عبر HTTPS. النشر العام يتزامن مع موقع التنزيلات تلقائيًا؛ VIP يظهر له الإصدار في الموعد المحدد."),'cc-muted'));
 const input=form(p,[['version',window.btLabel("الإصدار"),'text',''],['build',window.btLabel("رقم البناء"),'number',''],['url',window.btLabel("رابط APK"),'url',''],['vip_at',window.btLabel("إتاحة VIP"),'datetime-local',dateLocal()],['public_at',window.btLabel("إتاحة للجميع"),'datetime-local',dateLocal()],['sha256',window.btLabel("بصمة SHA-256 (اختياري)"),'text',''],['notes',window.btLabel("ملاحظات التحديث"),'textarea',''],['listed',window.btLabel("منشور / مجدول"),'checkbox',false]],async v=>{if(!safeUrl(v.url)||!v.version||Number(v.build)<1)throw Error(window.btLabel("أدخل الإصدار ورابط التحميل ورقم البناء."));v.build=Number(v.build);v.vip_at=new Date(v.vip_at).toISOString();v.public_at=new Date(v.public_at).toISOString();if(Date.parse(v.public_at)<Date.parse(v.vip_at))throw Error(window.btLabel("تاريخ الإتاحة العامة يجب ألا يسبق VIP."));await mutate('release_save',v);});
 const uploadPanel=panel(window.btLabel("رفع APK رسمي إلى التخزين العام"));
 uploadPanel.append(node('p',window.btLabel("الملف المرفوع هنا يصبح عامًا لمن لديه الرابط. لا تستخدم هذا الخيار للنسخ السرية أو المخصّصة لـ VIP فقط. بعد رفعه، احفظ بيانات الإصدار من النموذج أعلاه."),'cc-muted'));
 const [fileLabel,apk]=field(window.btLabel("ملف APK موقّع"),'file');apk.accept='.apk,application/vnd.android.package-archive';uploadPanel.append(fileLabel);
 uploadPanel.append(btn(window.btLabel("رفع APK عام وحساب البصمة"),async()=>{
   const file=apk.files[0];if(!file||!file.name.toLowerCase().endsWith('.apk')||file.size>52428800)throw Error(window.btLabel("اختر APK حتى 50 MiB."));
   if(!await confirmChange(window.btLabel("رفع هذا الملف إلى تخزين عام؟")))return;
   const name=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
   const path=crypto.randomUUID()+'/'+name;
   const response=await fetch(server+'/storage/v1/object/go-public-apks/'+path,{redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',method:'POST',headers:{apikey:publicKey,Authorization:'Bearer '+session.access_token,'Content-Type':'application/vnd.android.package-archive','x-upsert':'false'},body:file});
   if(!response.ok)throw Error(window.btLabel("تعذر رفع APK (HTTP ")+response.status+').');
   const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
   input.sha256.value=[...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
   input.url.value=server+'/storage/v1/object/public/go-public-apks/'+path;
   lastDirty=true;p.scrollIntoView({behavior:'smooth'});message(window.btLabel("تم رفع APK. احفظ الإصدار لتحديث صفحة التنزيلات."));
 }));
 grid(rows,[[window.btLabel("الإصدار"),r=>r.version],[window.btLabel("البناء"),r=>r.build],['VIP',r=>date(r.vip_at)],[window.btLabel("عام"),r=>date(r.public_at)],[window.btLabel("الحالة"),r=>pill(r.listed?window.btLabel("مفعّل"):window.btLabel("مخفي"))]],r=>rowActions(btn(window.btLabel("تعديل"),()=>{for(const k of ['version','build','sha256','notes'])input[k].value=r[k]||'';input.url.value=r.release_url;input.vip_at.value=dateLocal(r.vip_at);input.public_at.value=dateLocal(r.public_at);input.listed.checked=r.listed;p.scrollIntoView({behavior:'smooth'});lastDirty=true;}),btn(window.btLabel("إخفاء"),()=>confirmAction(window.btLabel("إخفاء الإصدار من قوائم التنزيل؟"),'release_hide',{version:r.version}))));},
 async downloads(){const d=await setting('downloads_save');const p=panel(window.btLabel("إعدادات موقع التنزيلات"));const s=d.control_downloads||{};form(p,[['title',window.btLabel("العنوان"),'text',s.title||'GO~FREE'],['description',window.btLabel("الوصف"),'textarea',s.description||''],['enabled',window.btLabel("إتاحة التنزيلات"),'checkbox',s.enabled!==false]],v=>setting('downloads_save',v));const a=node('a',window.btLabel("فتح الموقع المنشور"));a.href='https://portal.test.invalid/go-free-downloads/';a.target='_blank';a.rel='noopener';p.append(a,node('p',window.btLabel("يتم تغيير قائمة الإصدارات من تبويب الإصدارات. الموقع العام لن يعرض الإصدارات غير المنشورة أو المخصصة لـ VIP قبل تاريخ الإتاحة العامة."),'cc-muted'));},
 async 'operation-quotas'(){
   const quotaRequest=(body={})=>request('/rest/v1/rpc/go_app_operation_admin',{token:session?.access_token,body});
   const [users,policies]=await Promise.all([request('/rest/v1/rpc/bt_quota_users',{token:session?.access_token,body:{}}),quotaRequest()]);
   const host=panel(window.btLabel("حدود العمليات"));
   host.append(node('p',window.btLabel("عملية لكل طلب نموذج أو إرسال مهمة، وعملية لكل منصة يبدأ النشر عليها. يُحتسب التشغيل المجدول وقت الإرسال."),'cc-muted'));
   const quotas=new Map(policies.map(row=>[row.user_id,row]));
   const labels=[['limited',window.btLabel("محدود")],['unlimited',window.btLabel("بدون حد")],['closed',window.btLabel("مغلق")]];
   grid(users.filter(user=>user.role==='user'),[
     [window.btLabel("المستخدم"),user=>user.email],
     [window.btLabel("الوضع"),user=>labels.find(([value])=>value===quotas.get(user.id)?.mode)?.[1]||window.btLabel("الإعداد السابق")],
     [window.btLabel("المستهلك"),user=>quotas.get(user.id)?.used??'—'],
     [window.btLabel("المتبقي"),user=>{
       const quota=quotas.get(user.id);
       if(quota?.mode==='closed')return 0;
       if(quota?.mode==='limited')return Math.max(0,quota.operation_limit-quota.used);
       return quota?.mode==='unlimited'?window.btLabel("بدون حد"):'—';
     }],
   ],user=>{
     const quota=quotas.get(user.id);
     const cell=document.createDocumentFragment();
     if(window.GoMemberAdmin?.grade>0&&window.GoMemberAdmin.grade<4&&!window.GoMemberAdmin.licenseActions.includes('quota_write'))return cell;
     const editor=trialFold(cell,window.btLabel("تعديل الحصة"));
     const values=form(editor,[
       ['mode',window.btLabel("وضع العمليات"),'select',quota?.mode||'',quota?labels:[['',window.btLabel("اختر وضع العمليات")],...labels]],
       ['limit',window.btLabel("إجمالي العمليات المسموح بها"),'number',quota?.operation_limit],
     ],async ({mode,limit},fields)=>{
       if(!mode||!fields.mode.checkValidity()||(mode==='limited'&&(!limit||!fields.limit.checkValidity())))
         throw Error(window.btLabel("اختر وضع العمليات وأدخل حدًا صحيحًا عند اختيار محدود."));
       const en=document.documentElement.lang==='en';
       const describe=(m,n)=>m==='limited'?(en?'Limit ':window.btLabel("حد "))+n:m==='closed'?(en?'Closed':window.btLabel("مغلق")):m==='unlimited'?(en?'Unlimited':window.btLabel("بدون حد")):(en?'Previous setting':window.btLabel("الإعداد السابق"));
       const used=quota?.used??0;
       const warn=mode==='closed'||(mode==='limited'&&Number(limit)<=used);
       const question=[en?'Confirm operation quota change':window.btLabel("تأكيد تغيير حصة العمليات"),user.email||user.id,
         (en?'Current: ':window.btLabel("الحالي: "))+describe(quota?.mode,quota?.operation_limit),
         (en?'New: ':window.btLabel("الجديد: "))+describe(mode,limit),(en?'Used: ':window.btLabel("المستهلك: "))+used,
         warn?(en?'New operations will be blocked.':window.btLabel("سيتم منع العمليات الجديدة.")):''].join('\n');
       if(!await confirmChange(question))return false;
       try{return await quotaRequest({p_user:user.id,p_mode:mode,p_limit:mode==='limited'?Number(limit):null,p_revision:quota?.revision??0,p_used:used})}
       catch(err){if(err.message==='quota_refresh_required')throw Error(en?'Quota or usage changed. Refresh and review before saving.':window.btLabel("تغيّرت الحصة أو الاستهلاك. حدّث الصفحة وراجع القيم قبل الحفظ."));throw err}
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
 async backups(){return delegatedBackup();},
 async library(){const rows=await read('library');root.append(node('p',window.btLabel("هذه إحصائيات المستودع السحابي فقط. الملفات المحلية والبيانات الشخصية لا تُعرض للإدارة."),'cc-muted'));grid(rows,[[window.btLabel("الحساب"),r=>r.email],[window.btLabel("عدد النتائج المشتركة"),r=>r.results]]);},
 async settings(){const d=await setting('features_save');const p=panel(window.btLabel("إظهار الأقسام في التطبيق"));const names={manus:'Manus',muse:'Muse',flow:'Google Flow',office:window.btLabel("الاستوديو"),repository:window.btLabel("المستودع"),publish:window.btLabel("النشر والمتابعة")};form(p,Object.entries(names).map(([key,label])=>[key,label,'checkbox',d.control_features?.[key]!==false]),v=>setting('features_save',v));},
 async support(){
   const en=document.documentElement.lang==='en',t=(ar,eng)=>en?eng:ar;

   const guides=panel(t('إعداد العميل ونقل الخدمة','Customer setup and service migration'));
   showCustomerOwnership(guides);
   guides.append(node('p',t('إرشاد تشغيلي للمالك والمتحكمين. اطلب من العميل مشاركة حالة الخطوة ومعرّف المشروع غير السري فقط. لا تطلب كلمة مرور أو مفتاح API في تذكرة الدعم.','Ask the customer for the current step and non-secret project ID only. Never ask for a password or API key in a support ticket.'),'cc-muted'));
   const guideRows=[
     ['قبل البدء | Before setup',[
       window.btLabel("تحقق من بيانات العميل، الإصدار المختار، عدد الأجهزة، والخدمات التي يحتاجها. سجّل الخدمات التي أنشأها العميل بنفسه ولا تنشئ موردًا قبل تحديد الحساب والمالك والتكلفة المحتملة."),
       'Confirm the customer, selected edition, device allowance, and required services. Record which services the customer owns; do not provision anything before confirming account ownership and possible cost.'
     ]],
     ['تسجيل الدخول والإشعارات | Sign-in and notifications',[
       window.btLabel("يُنشئ العميل مشروع Firebase في حسابه، ويضبط وسائل تسجيل الدخول والإشعارات المطلوبة. سجّل معرّف المشروع فقط، ثم تحقق من إعداد التطبيق وربط الخدمة من شاشة إعداد العميل."),
       'The customer creates a Firebase project in their account and configures the needed sign-in and notification methods. Record only the project ID, then verify the app configuration and connection in customer setup.'
     ]],
     ['قاعدة البيانات والوظائف | Database and functions',[
       window.btLabel("يُنشئ العميل مشروع Supabase في حسابه. لا تستخدم مفتاح الخدمة السرّي داخل التطبيق؛ استخدم المفتاح العام المخصص للعميل، وطبّق migrations المعتمدة بعد مراجعة المشروع المستهدف والنسخ الاحتياطي."),
       'The customer creates a Supabase project in their account. Never place a service-role secret in the app; use the customer-facing public key, and apply approved migrations only after confirming the target project and backup.'
     ]],
     ['الاستضافة | Hosting',[
       window.btLabel("تأكد أن حساب الاستضافة ومساحة العمل للعميل. اختبر المفتاح بصلاحية القراءة أولًا، ثم اعرض الموارد والتكلفة والخطة قبل أي إنشاء أو ترقية. يُحفظ مفتاح الإدارة في خزنة الجهاز ولا يُرسل في محادثات الدعم."),
       'Confirm the hosting account and workspace belong to the customer. Verify the key with read-only access first, then show resources, cost, and plan before creation or upgrade. Store the management key in the device vault; never send it in support chats.'
     ]],
     ['ربط ZAM | Pairing ZAM',[
       window.btLabel("ثبّت ZAM على جهاز العميل، اربطه أول مرة برمز QR، ثم عيّن كلمة مرور للربط. حدّد مشروعًا مصرحًا به ومجلد إخراج يختاره العميل، وتحقق من اتصال التطبيقات المطلوبة قبل تشغيل أي مهمة."),
       'Install ZAM on the customer device, pair once with a QR code, then set a pairing password. Select an authorized project and a customer-chosen output folder; confirm required apps are connected before running a task.'
     ]],
     ['نقل قاعدة البيانات | Database migration',[
       window.btLabel("قبل انتهاء مورد مؤقت، صدّر نسخة سليمة إلى مكان يملكه العميل. أنشئ المورد البديل في حسابه، استعد النسخة وتحقق من الحسابات وعدد السجلات والتشغيل على البديل قبل تحويل الاتصال. احصل على موافقة العميل، ثم حوّل الاتصال واختبره. عند الفشل أعد الاتصال السابق. احتفظ بالمورد القديم حتى نجاح النقل وتأكيد العميل."),
       'Before a temporary resource expires, export a valid backup to customer-owned storage. Create the replacement in the customer account, restore the backup and verify accounts, record counts and operations on the replacement before switching. Get customer approval, switch and test. Restore the previous connection on failure. Keep the original until migration succeeds and the customer confirms.'
     ]],
     ['استلام طلب الدعم | Support intake',[
       window.btLabel("اطلب اسم الخطوة، وقت ظهور المشكلة، نوع الجهاز، معرّف المشروع غير السري، ونص الخطأ بعد إخفاء أي بيانات اعتماد. لا تطلب تصوير شاشة يظهر كلمة مرور أو رمز تحقق."),
       'Ask for the step name, time of failure, device type, non-secret project ID, and error text with credentials removed. Do not request screenshots containing passwords or verification codes.'
     ]]
   ];
   for(const [title,lines] of guideRows){
     const details=node('details','','cc-panel'),summary=node('summary',t(...title.split(' | '))),body=node('div');
     body.append(node('p',t(...lines)));details.append(summary,body);guides.append(details);
   }

   const member=window.GoMemberAdmin;
   const delegated=member?.grade>0&&member.grade<4;
   const allowed=action=>!delegated||member.licenseActions.includes('support_'+action);
   const ticketRequest=(name,body)=>request('/rest/v1/rpc/'+name,{token:session?.access_token,body});
   const changeTicket=async(r,action,prompt)=>{
     if(!await confirmChange(prompt))return;
     const saved=await ticketRequest('bt_ticket_action',{p_id:r.id,p_action:action});
     if(!saved)message(t('تغيّرت حالة البلاغ.','Ticket state changed.'),true);
     await show(true);
   };
   let rows;
   const routing=new Map();
   try{rows=await ticketRequest('bt_ticket_queue',{});}
   catch{guides.append(node('p',t('تعذر عرض البلاغات. تحقق من الاتصال وصلاحيات البلاغات وبيانات العملاء والتحقق بخطوتين.','Check connection, ticket and customer access, and two-step verification.'),'cc-error'));return;}
   for(const row of rows)routing.set(String(row.id),row.escalated);
   let cursor=rows.length===100 ? rows.at(-1).id : null;
   const history=[];
   if(!delegated){
     try{
       for(const item of await read('support')){
         if(item.status!=='open'&&!routing.has(String(item.id)))history.push(item);
       }
       if(history.length){
         const tickets=await ticketRequest('bt_support_routing',{});
         for(const item of tickets)if(!routing.has(String(item.ticket)))routing.set(String(item.ticket),item.escalated);
       }
     }catch{root.append(node('p',t('تعذر تحميل بعض بيانات البلاغات السابقة.','Some ticket history is unavailable.'),'cc-error'));}
   }
   const listed=new Set([...rows,...history].map(item=>String(item.id)));
   rows.push(...history);
   const routed=r=>routing.get(String(r.id));
   const repaintTickets=grid(rows,[[t('رقم البلاغ','Ticket'),r=>'#'+r.id],[t('المستخدم','Customer'),r=>r.email],
     [t('الطلب','Request'),r=>r.message],[t('الأولوية','Priority'),r=>r.priority?'VIP':t('عادي','Normal')],
     [t('المسؤول','Assigned to'),r=>routed(r)===undefined?'—':routed(r)?t('المالك الأساسي','Primary owner'):t('فريق الدعم','Support team')],
     [t('الحالة','Status'),r=>pill(r.status==='open'?t('مفتوح','Open'):r.status==='closed'?t('مغلق','Closed'):r.status)],[t('التاريخ','Date'),r=>date(r.created_at)]],r=>{
       if(r.status!=='open')return node('span','—');
       const actions=rowActions();
       const closePrompt=t('إغلاق طلب الدعم؟','Close ticket?');
       if(allowed('close'))actions.append(btn(t('تم الحل','Resolve'),()=>delegated?changeTicket(r,'close',closePrompt):confirmAction(closePrompt,'support_close',{id:r.id})));
       if(allowed('escalate')&&routed(r)===false)actions.append(btn(t('تصعيد للمالك','Escalate to owner'),async()=>{
         if(delegated)return changeTicket(r,'escalate',t('تصعيد البلاغ للمالك الأساسي؟','Escalate to primary owner?'));
         if(!await confirmChange(t('تصعيد البلاغ للمالك الأساسي؟','Escalate this ticket to the primary owner?')))return;
         const saved=await request('/rest/v1/rpc/bt_support_escalate',{token:session?.access_token,body:{p_id:r.id}});
         if(!saved)message(t('تغيّرت حالة البلاغ.','Ticket state changed.'),true);
         await show(true);
       }));
       return actions;
     });
   if(cursor){
     const moreTickets=btn(t('تحميل بلاغات إضافية','Load more tickets'),async()=>{
       const batch=await ticketRequest('bt_ticket_after',{p_after:cursor});
       if(!moreTickets.isConnected)return;
       for(const item of batch){
         if(listed.has(String(item.id)))continue;
         listed.add(String(item.id));
         rows.splice(rows.length-history.length,0,item);
         routing.set(String(item.id),item.escalated);
       }
       if(batch.length<100)moreTickets.remove();
       else cursor=batch.at(-1).id;
       repaintTickets();
     });
     root.append(moreTickets);
   }
 },
 async audit(){const rows=await read('audit');const security=panel(window.btLabel("حماية حساب الإدارة"));security.append(node('p',window.btLabel("استخدم تطبيق مصادقة لتأمين الوصول إلى العمليات الإدارية."),'cc-muted'),btn(window.btLabel("تفعيل التحقق بخطوتين"),()=>enrollAdminMfa()));renderAuditRows(rows);}
};
async function delegatedCatalog(kind){
 const model=kind==='model', en=document.documentElement.lang==='en', t=(ar,eng)=>en?eng:ar;
 const can=op=>window.GoMemberAdmin.licenseActions.includes(kind+'_'+op);
 const original=session?.access_token;
 const call=async(op,data={})=>{
   if(!original||original!==session?.access_token||!can(op)||!can('read'))throw Error(t('حدّث صلاحيات الدخول','Refresh your permissions'));
   const r=await request('/rest/v1/rpc/bt_catalog_action',{token:original,body:{p_action:kind+'_'+op,p_data:data}});
   if(original!==session?.access_token)throw Error(t('تغيّرت الجلسة','Session changed'));
   return r;
 };
 const rows=await call('read');
 let editing=null,controls;
 const hide=model?'disable':'hide';
 if(can('save')){
  const p=panel(t('حفظ مسودة غير منشورة','Save an unpublished draft'));
  p.append(node('p',t('أخفِ العنصر المنشور قبل تعديله. الإتاحة تتطلب إذنًا منفصلًا.','Hide a published item before editing. Publishing needs separate permission.'),'cc-muted'));
  const fields=model?[
   ['id',t('معرّف النموذج','Model ID'),'text',''],['provider',t('المزوّد','Provider'),'text',''],['label',t('الاسم','Name'),'text',''],
   ['category',t('التصنيف','Category'),'select','text',['text','image','video','audio','animation','cartoon','tracking'].map((k,i)=>[k,en?k:[window.btLabel("نصوص"),window.btLabel("صور"),window.btLabel("فيديو"),window.btLabel("صوت"),window.btLabel("تحريك"),window.btLabel("كرتون"),window.btLabel("متابعة")][i]])],
   ['free_verified',t('تحققت من مجانية النموذج','Verified free usage'),'checkbox',false],['vip_only',t('للمشتركين فقط','VIP only'),'checkbox',false]
  ]:[['id',t('الإصدار','Version'),'text',''],['build',t('رقم البناء','Build'),'number',''],['url',t('رابط التنزيل','Download URL'),'url','https://'],
     ['vip_at',t('إتاحة المشتركين','VIP availability'),'datetime-local',dateLocal()],['public_at',t('الإتاحة العامة','Public availability'),'datetime-local',dateLocal()],
     ['sha256','SHA-256','text',''],['notes',t('ملاحظات','Notes'),'textarea','']];
  controls=form(p,fields,async v=>{
   if(editing)v.revision=editing.revision;
   if(!model){for(const key of ['vip_at','public_at'])v[key]=new Date(v[key]).toISOString()}
   if(!await confirmChange(t('حفظ مسودة باسم ','Save draft ')+v.id+'?'))return false;
   await call('save',v);
  },t('حفظ المسودة','Save draft'));
  p.append(btn(t('مسودة جديدة','New draft'),()=>{editing=null;controls.id.form.reset();controls.id.readOnly=false;if(model)controls.provider.readOnly=false;lastDirty=false;}));
 }
 const status=t('الحالة','Status');
 const columns=[[model?t('النموذج','Model'):t('الإصدار','Version'),r=>r.id],[status,r=>r.live?t('متاح أو مجدول','Listed or scheduled'):r.locked?t('أوقف التفعيل قبل التعديل','Disable before editing'):t('مخفي','Hidden')]];
 if(model)columns.push([t('الاسم','Name'),r=>r.label],[t('المزوّد','Provider'),r=>r.provider],[t('التصنيف','Category'),r=>r.category],['VIP',r=>r.vip_only?'✓':'—'],[t('مجاني','Free'),r=>r.free_verified?'✓':'—']);
 else columns.push([t('الرابط','URL'),r=>r.url],['SHA-256',r=>r.sha256||'—'],[t('رقم البناء','Build'),r=>String(r.build)],['VIP',r=>date(r.vip_at)],[t('عام','Public'),r=>date(r.public_at)],[t('ملاحظات','Notes'),r=>r.notes]);
 grid(rows,columns,r=>{
  const actions=[];
  if(!r.live&&!r.locked&&controls)actions.push(btn(t('تعديل','Edit'),()=>{
   editing=r;
   for(const [k,input] of Object.entries(controls)){
    if(input.type==='checkbox')input.checked=!!r[k];else input.value=k.endsWith('_at')?dateLocal(r[k]):r[k]??'';
   }
   controls.id.readOnly=true;if(model)controls.provider.readOnly=true;
   controls.id.focus();lastDirty=true;
  }));
  const op=r.live||r.locked?hide:'publish',label=r.live||r.locked?t('إخفاء','Hide'):t('إتاحة','Publish');
  if(can(op))actions.push(btn(label,async()=>{
   if(!await confirmChange(label+' · '+r.id+'?'))return;
   await call(op,{id:r.id,revision:r.revision});await show(true);
  }));
  return rowActions(...actions);
 });
}

async function delegatedVip(){
 const token=session?.access_token,en=document.documentElement.lang==='en',t=(a,b)=>en?b:a;
 const can=k=>window.GoMemberAdmin.customerRead&&window.GoMemberAdmin.licenseActions.includes('vip_'+k);
 async function call(op,data={}){
  if(!token||session?.access_token!==token||!can('read')||!can(op))throw Error(t('حدّث صلاحياتك','Refresh permissions'));
  const res=await request('/rest/v1/rpc/bt_vip_action',{token,body:{p_action:'vip_'+op,p_data:data}});
  if(token!==session?.access_token)throw Error(t('تغيّرت الجلسة','Session changed'));
  return res;
 }
 const rows=await call('read');
 grid(rows,[[t('الحساب','Account'),r=>r.email],[t('الحالة','Status'),r=>pill(r.status==='approved'&&Date.parse(r.expires_at)<=Date.now()?'expired':r.status)],[t('الحصة الإضافية','Bonus'),r=>r.bonus],[t('الانتهاء','Expires'),r=>date(r.expires_at)]],r=>{
  const box=node('div'),pending=r.status==='pending';
  function action(op,label,extra=()=>({})){
   if(can(op))box.append(btn(label,async()=>{
    const values=extra();
    if(!await confirmChange(label+' · '+r.email+(op==='approve'?' · '+values.bonus+' / '+values.days+t(' يوم',' days'):'')+'?'))return;
    await call(op,{user_id:r.user_id,revision:r.revision,...values});await show(true);
   }));
  }
  if(pending&&can('approve')){
   const number=(text,max,v)=>{const l=node('label',text),i=node('input');i.type='number';i.min=1;i.max=max;i.required=true;i.value=v;l.append(i);box.append(l);return i};
   const bonus=number(t('الحصة الإضافية','Bonus'),1000000,100),days=number(t('الأيام','Days'),365,30);
   action('approve',t('قبول','Approve'),()=>{if(!bonus.reportValidity()||!days.reportValidity())throw Error(t('راجع القيم','Check the values'));return {bonus:Number(bonus.value),days:Number(days.value)}});
  }
  if(pending)action('reject',t('رفض','Reject'));
  if(r.status==='approved')action('revoke',t('إلغاء الاشتراك','Revoke'));
  return box;
 });
}

async function delegatedEnroll(){
 const token=session?.access_token,en=document.documentElement.lang==='en',t=(a,b)=>en?b:a;
 const can=k=>window.GoMemberAdmin?.grade===4||!window.GoMemberAdmin?.grade&&legacyOwnerSession||window.GoMemberAdmin.customerRead&&window.GoMemberAdmin.licenseActions.includes('enroll_'+k);
 async function call(op,data={}){
  if(!token||session?.access_token!==token||!can('read')||!can(op))throw Error(t('حدّث صلاحياتك','Refresh permissions'));
  const res=await request('/rest/v1/rpc/bt_enroll_action',{token,body:{p_action:'enroll_'+op,p_data:data}});
  if(token!==session?.access_token)throw Error(t('تغيّرت الجلسة','Session changed'));
  return res;
 }
 const rows=await call('read');
 grid(rows,[[t('الحساب','Account'),r=>r.email],[t('آخر 8 خانات للجهاز','Device suffix'),r=>r.device_suffix],[t('وقت الطلب','Requested'),r=>new Date(r.requested_at).toLocaleString(en?'en-US':'ar-EG')],[t('الحالة','Status'),r=>pill(r.status)]],r=>{
  const box=node('div');
  if(r.status!=='pending')return box;
  for(const [op,label] of [['approve',t('قبول وربط الجهاز','Approve and link device')],['reject',t('رفض الطلب','Reject request')]]){
   if(can(op))box.append(btn(label,async()=>{
    if(!await confirmChange(label+' · '+r.email+' · …'+r.device_suffix+'?'))return;
    await call(op,{user_id:r.user_id,revision:r.revision});await show(true);
   }));
  }
  return box;
 });
}

async function delegatedBound(){
 const token=session?.access_token,en=document.documentElement.lang==='en',t=(a,b)=>en?b:a;
 const can=k=>window.GoMemberAdmin?.grade===4||!window.GoMemberAdmin?.grade&&legacyOwnerSession||window.GoMemberAdmin.customerRead&&window.GoMemberAdmin.licenseActions.includes('bound_'+k);
 async function call(op,data={}){
  if(!token||session?.access_token!==token||!can('read')||!can(op))throw Error(t('حدّث صلاحياتك','Refresh permissions'));
  const res=await request('/rest/v1/rpc/bt_bound_action',{token,body:{p_action:'bound_'+op,p_data:data}});
  if(token!==session?.access_token)throw Error(t('تغيّرت الجلسة','Session changed'));
  return res;
 }
 const rows=await call('read');
 grid(rows,[[t('الحساب','Account'),r=>r.email],[t('آخر 8 خانات للجهاز','Device suffix'),r=>r.device_suffix],[t('الحالة','Status'),r=>pill(t(({active:window.btLabel("نشط"),deleted:window.btLabel("محذوف"),frozen:window.btLabel("مجمد")})[r.status],r.status))]],r=>{
  const box=node('div');
  for(const [op,label] of [['revoke',t('تجميد','Freeze')],['delete',t('حذف','Delete')],['restore',t('استعادة','Restore')],['deregister',t('إلغاء التسجيل وتحرير المقعد','Deregister and release seat')]]){
   if(op==='revoke'&&r.status!=='active'||op==='delete'&&r.status==='deleted'||op==='restore'&&r.status==='active')continue;
   if(can(op))box.append(btn(label,async()=>{
    if(!await confirmChange(label+' · '+r.email+' · …'+r.device_suffix+'?'))return;
    await call(op,{user_id:r.user_id,revision:r.revision,status:r.status});await show(true);
   }));
  }
  return box;
 });
}

function mountTransfer(call,t){
 const owner=()=>window.GoMemberAdmin?.grade===4;
 if(!owner())return;
 const p=panel(t('نقل البيانات على هذا الكمبيوتر','Transfer on this computer'));
 const [wrap,key]=field(t('رمز الربط المؤقت','Temporary pairing code'),'password');
 key.autocomplete='off';key.maxLength=43;key.dir='ltr';
 const status=node('p'),actions=node('div','','cc-actions');
 status.setAttribute('role','status');
 p.append(node('p',t('في أداة النقل حدد المصدر والوجهة والملف واضغط «ربط مركز الإدارة». الصق الرمز خلال 15 دقيقة. راجع كل طلب على الكمبيوتر بعد موافقة العميل. التحويل يسري على التشغيل المحلي التالي فقط.','In Transfer set source, destination and archive, then select Pair admin. Paste the code within 15 minutes. Review each request locally after customer consent. Switching affects the next local launch only.')),wrap,actions,status);
 key.oninput=()=>lastDirty=!!key.value;
 const labels={
 status:t('فحص الحالة','Check status'),export:t('تصدير','Export'), 'finish-export':t('استكمال التصدير','Finish export'),
 restore:t('استعادة','Restore'),resume:t('استئناف الاستعادة','Resume restore'),verify:t('مطابقة البيانات','Verify data'),
 'issue-switch':t('طلب توقيع العميل','Request customer signature'),activate:t('تفعيل بتوقيع العميل','Activate with signature'),revert:t('الرجوع للمصدر','Revert to source')};
 const states={ready:t('جاهز','Ready'),pending:t('بانتظار الموافقة على الكمبيوتر','Waiting for local approval'),running:t('جارٍ التنفيذ','Running'),verified:t('نجح الإجراء','Action succeeded'),cancelled:t('أُلغي الطلب أو نقصت البيانات','Cancelled or incomplete fields'),failed:t('فشل، راجع أداة النقل','Failed, see Transfer')};
 async function run(action){
  if(busyAction||!owner()||!p.isConnected)return;
  if(!/^[\w-]{43}$/.test(key.value)){status.textContent=t('راجع رمز الربط','Check pairing code');return;}
  busyAction=true;key.disabled=true;
  try{
   await call('read');
   for(let i=0;i<300;i++){
    if(!owner()||!p.isConnected)return;
    const res=await fetch('http://127.0.0.1:18763/transfer',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json','X-BT-Session':key.value},body:JSON.stringify({action:i?'status':action})});
    if(!res.ok)throw Error();
    const data=await res.json();
    if(!Object.hasOwn(states,data.status)||data.action&&!Object.hasOwn(labels,data.action))throw Error();
    status.textContent=[labels[data.action],states[data.status],Number.isInteger(data.rows)&&t('جداول ','Tables ')+data.rows,Number.isInteger(data.files)&&t('ملفات ','Files ')+data.files].filter(Boolean).join(' • ');
    if(!['pending','running'].includes(data.status))return;
    await new Promise(resolve=>setTimeout(resolve,800));
   }
   throw Error();
  }catch{status.textContent=t('راجع صلاحياتك والاتصال بأداة النقل. افحص الحالة قبل إعادة المحاولة.','Check permissions and the Transfer connection. Check status before retrying.');}
  finally{busyAction=false;key.disabled=false;}
 }
 for(const [id,label] of Object.entries(labels)){
  const b=btn(label,()=>run(id));b.dataset.transfer=id;actions.append(b);
 }
 actions.append(btn(t('مسح الرمز','Clear code'),()=>{if(!busyAction){key.value='';lastDirty=false;status.textContent='';}}));
}
async function delegatedBackup(){
 const token=session?.access_token,en=document.documentElement.lang==='en',t=(a,b)=>en?b:a;
 const can=k=>window.GoMemberAdmin?.grade===4||(!window.GoMemberAdmin?.grade&&legacyOwnerSession)||(window.GoMemberAdmin?.customerRead&&window.GoMemberAdmin.licenseActions.includes('backup_'+k));
 const guard=k=>{if(!token||session?.access_token!==token||!can('read')||!can(k))throw Error(t('حدّث صلاحياتك','Refresh permissions'));};
 async function call(op,data={}){
  const grant=op==='prepare'?'assign':op;
  guard(grant);
  const res=await request('/rest/v1/rpc/bt_backup_action',{token,body:{p_action:'backup_'+op,p_data:data}});
  guard(grant);
  return res;
 }
 const {items:rows,targets}=await call('read');
 mountTransfer(async()=>{
  guard('read');
  const access=await request('/rest/v1/rpc/go_member_admin_access',{token,body:{}});
  if(access?.grade!==4||access.requires_mfa)throw Error();
  await call('read');
 },t);
 if(can('assign')){
  const p=panel(t('تخصيص نسخة مشفرة','Assign encrypted backup'));
  p.append(node('p',t('اختر ملف MFM مشفّرًا حتى 32 ميجابايت. كلمة المرور تبقى مع العميل.','Select an encrypted MFM file up to 32 MiB. Only the customer needs the password.')));
  const controls=form(p,[['user_id',t('المستلم','Recipient'),'select','',[['',t('اختر حسابًا','Choose account')],...targets.map(r=>[r.id,r.email||r.id])]],['file',t('ملف النسخة','Backup file'),'file']],async v=>{
   const r=targets.find(x=>x.id===v.user_id),file=v.file;
   if(!r||!file||!file.size||file.size>33554432||!/[.]mfm$/i.test(file.name))throw Error(t('راجع الحساب والملف','Check recipient and file'));
   try{
    const packet=JSON.parse(await file.text());
    if(packet.version!==1||['salt','iv','data'].some(k=>typeof packet[k]!=='string')||atob(packet.salt).length!==16||atob(packet.iv).length!==12||atob(packet.data).length<16)throw Error();
   }catch{throw Error(t('صيغة النسخة غير صالحة','Invalid backup format'));}
   if(!await confirmChange(t('رفع النسخة وتخصيصها؟','Upload and assign?')+' · '+(r.email||r.id)+' · '+file.name))return false;
   const checkSelection=()=>{
    guard('assign');
    if(!controls.file.isConnected||controls.file.files[0]!==file||controls.user_id.value!==r.id)
     throw Error(t('تغيّر المستلم أو الملف. راجع الاختيار مجددًا.','Recipient or file changed. Review your selection again.'));
   };
   checkSelection();
   const {path}=await call('prepare',{user_id:r.id,name:file.name,size:file.size});
   checkSelection();
   if(!path.startsWith(r.id+'/')||!/^[/][0-9a-f-]{36}[.]mfm$/.test(path.slice(r.id.length)))throw Error(t('مسار غير صالح','Invalid path'));
   const response=await fetch(server+'/storage/v1/object/go-control-backups/'+path,{redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',method:'POST',headers:{apikey:publicKey,Authorization:'Bearer '+token,'Content-Type':'application/json','x-upsert':'false'},body:file});
   if(!response.ok)throw Error(t('تعذّر رفع الملف','Upload failed')+' HTTP '+response.status);
   try{checkSelection();await call('assign',{user_id:r.id,path});}catch{throw Error(t('اكتمل الرفع. راجع السجل للتأكد من التخصيص قبل إعادة المحاولة.','Uploaded. Check the assignment record before retrying.'));}
  },t('رفع وتخصيص','Upload and assign'));
  controls.file.accept='.mfm';
 }
 grid(rows,[[t('المستلم','Recipient'),r=>r.email||r.user_id],[t('الملف','File'),r=>r.name],[t('الحجم','Size'),r=>Math.ceil(r.size/1024)+' KiB'],[t('التاريخ','Date'),r=>new Date(r.created_at).toLocaleString(en?'en-US':'ar-EG')],[t('الإتاحة','Access'),r=>r.revoked?t('ملغاة','Revoked'):t('مفعلة','Active')]],r=>{
  const op=r.revoked?'restore':'revoke',label=r.revoked?t('إعادة الإتاحة','Restore access'):t('إلغاء الإتاحة','Revoke access');
  if(!can(op))return node('span');
  return btn(label,async()=>{
   if(!await confirmChange(label+' · '+(r.email||r.user_id)+' · '+r.name+'?'))return;
   await call(op,{id:r.id,user_id:r.user_id,revision:r.revision});await show(true);
  });
 });
}

function availableSections(){
 const grade=window.GoMemberAdmin?.grade||0;
 if(grade>0&&grade<4)return items().filter(([id])=>id==='operator-profile'||(id==='backups'&&window.GoMemberAdmin.customerRead&&window.GoMemberAdmin.licenseActions.includes('backup_read'))||(id==='devices'&&window.GoMemberAdmin.customerRead&&window.GoMemberAdmin.licenseActions.includes('bound_read'))||(id==='requests'&&window.GoMemberAdmin.customerRead&&window.GoMemberAdmin.licenseActions.includes('enroll_read'))||(id==='vip'&&window.GoMemberAdmin.customerRead&&window.GoMemberAdmin.licenseActions.includes('vip_read'))||(id==='releases'&&window.GoMemberAdmin.licenseActions.includes('release_read'))||(id==='models'&&window.GoMemberAdmin.licenseActions.includes('model_read'))||(id==='settings'&&window.GoMemberAdmin.licenseActions.includes('features_save'))||(id==='downloads'&&window.GoMemberAdmin.licenseActions.includes('downloads_save'))||(id==='members'&&window.GoMemberAdmin.customerRead===true)||
   (id==='operation-quotas'&&window.GoMemberAdmin.customerRead===true&&window.GoMemberAdmin.licenseActions.includes('quota_read'))||
   (id==='support'&&window.GoMemberAdmin.customerRead===true&&window.GoMemberAdmin?.licenseActions?.includes('support_read'))||
   (id==='services'&&window.GoMemberAdmin?.licenseActions?.includes('health_read'))||
   (id==='plans'&&window.GoMemberAdmin?.licenseActions?.includes('license_limits'))||
   (id==='licenses'&&window.GoMemberAdmin.customerRead===true&&window.GoMemberAdmin?.licenseActions?.includes('license_read')));
 const owner=grade===4||(grade===0&&legacyOwnerSession);
 if(!owner)return [];
 return items().filter(([id])=>id!=='operator-profile'&&(grade===4||!['policies','pricing','plans','services','ads'].includes(id))&&
   (grade===4||!['operators','telegram'].includes(id))&&(owner||!['bridge-accounts','licenses'].includes(id)));
}
function current(){
 const allowed=availableSections(), hash=location.hash.slice(1);
 return allowed.some(item=>item[0]===hash)?hash:allowed[0]?.[0];
}
function paintNav(){
 nav.replaceChildren(...availableSections().map(([id,icon,label])=>{
   const a=node('a',icon+'  '+label);a.href='#'+id;return a;
 }));
}
async function show(force=false){
 if(!session||accessPending||$('dashboard').hidden)return;
 if(loadingView){queuedView=true;return;}
 const next=current();if(!next)return;if(!force&&next===route)return;
 route=next;lastDirty=false;paintNav();
 const stamp=++loadSeq;loadingView=true;
 for(const a of nav.querySelectorAll('a'))a.setAttribute('aria-current',a.hash==='#'+next?'page':'false');
 for(const id of oldIds)$(id).hidden=id!==next||(id==='requests'&&window.GoMemberAdmin?.grade>0&&window.GoMemberAdmin.grade<4);
 root.hidden=next==='invite'||next==='members';
 if(root.hidden){
   if(next==='members'&&window.GoMemberAdmin?.grade)await GoMemberAdmin.showMembers();
   loadingView=false;
   if(queuedView){queuedView=false;setTimeout(()=>show(true),0);}
   return;
 }
 root.replaceChildren();
 const title=node('div','','center-title'),h=node('div');h.append(node('h2',items().find(i=>i[0]===next)[2]),node('p',window.btLabel("إدارة GO~FREE • بيانات مباشرة من الخادم"),'center-sub'));title.append(h,node('span',document.documentElement.lang==='en'?(sync?.connected()?'● Live connected':'● Periodic refresh'):(sync?.connected()?window.btLabel("● متصل لحظيًا"):window.btLabel("● تحديث دوري")),'cc-live'),btn(window.btLabel("تحديث"),()=>show(true)));root.append(title);
 try{await sections[next]?.();}catch(e){if(stamp===loadSeq)root.append(node('p',window.btLabel("تعذر تحميل هذا القسم: ")+(e.message||e),'cc-error'));}
 finally{if(stamp===loadSeq)loadingView=false;if(queuedView){queuedView=false;setTimeout(()=>show(true),0);}}
}
function refreshWouldInterrupt(){
 return document.hidden || busyAction || loadingView || lastDirty ||
   window.GoMemberAdmin?.reading() || document.querySelector('dialog[open]') ||
   document.querySelector('#dashboard').contains(document.activeElement) ||
   document.querySelector('#dashboard details[open]') || window.scrollY > 0;
}
for(const panel of [root,...oldIds.map(id=>$(id))]){
 panel.addEventListener('input',()=>{lastDirty=true;});
 panel.addEventListener('change',()=>{lastDirty=true;});
}
function startSync(){
 if(!session)return;
 sync?.stop();sync=GoControlSync({url:server,key:publicKey,getSession:()=>session,onChange:async()=>{
  if(!session||refreshWouldInterrupt())return;
  if(accessPending||(window.GoMemberAdmin?.grade>0 && window.GoMemberAdmin.grade<4)){
    const active=session;
    try{
      const access=await window.GoMemberAdmin.checkAccess();
      if(active!==session)return;
      if(!access?.grade)throw Error('member_admin_required');
      accessPending=false;
    }catch(error){
      if(active!==session)return;
      accessPending=true;
      window.GoMemberAdmin.clear();
      root.replaceChildren();
      nav.replaceChildren();
      for(const id of oldIds)$(id).hidden=true;
      message(error.message,true);
      return;
    }
    if(refreshWouldInterrupt())return;
    return show(true);
  }
  if(oldIds.includes(current())&&current()!=='members'&&!(current()==='requests'&&window.GoMemberAdmin?.grade>0&&window.GoMemberAdmin.grade<4)){await load(false,()=>!refreshWouldInterrupt()).catch(()=>{});}
  if(!refreshWouldInterrupt())await show(true);
 }});
}
paintNav();
window.addEventListener('hashchange',()=>show());
document.addEventListener('control-language-change',()=>{
 if(!lastDirty&&!busyAction&&!window.GoMemberAdmin?.reading()&&!document.querySelector('dialog[open]'))show(true);
});
document.addEventListener('control-dashboard-loaded',event=>{
 accessPending=false;
 legacyOwnerSession=Boolean(event.detail)&&!window.GoMemberAdmin?.grade;
 if(!sync&&session)startSync();
 setTimeout(()=>show(true),0);
});
const previousSignout=$('signout').onclick;$('signout').onclick=async()=>{sync?.stop();sync=null;window.GoMemberAdmin?.clear();catalogViews.clear();legacyOwnerSession=false;accessPending=false;root.replaceChildren();route='';await previousSignout();};
})()
