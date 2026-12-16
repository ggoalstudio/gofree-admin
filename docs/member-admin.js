/* Membership and delegated administration. Server checks every action independently. */
(() => {
  'use strict';
  const labels = {active:'نشط',frozen:'مجمّد',deleted:'في سلة الحذف',cancelled:'العضوية ملغاة'};
  const grades = [
    ['1','١ · متابعة المستخدمين'],
    ['2','٢ · متابعة وتجميد وفك تجميد'],
    ['3','٣ · إدارة الأعضاء والتوأمة']
  ];
  const errors = {
    member_admin_required:'صلاحية المتحكم غير متاحة لهذا الإجراء.',
    protected_member:'هذا الحساب محمي من التغيير.',
    twin_accounts_must_be_active_members:'التوأمة متاحة بين حسابَي مستخدمين نشطين.',
    unlink_existing_twin_first:'فك التوأمة الحالية قبل اختيار حساب آخر.',
    restore_before_freeze:'استعد الحساب من سلة الحذف أولًا.',
    register_again_required:'الحساب يحتاج إلى تسجيل جديد بعد إلغاء العضوية.',
    self_registration_member_required:'إلغاء العضوية للتسجيل من جديد متاح لحسابات التسجيل الذاتي.',
    invalid_telegram_configuration:'راجع رمز البوت ومعرّف المحادثة الخاصة.',
    telegram_not_enabled:'احفظ إعدادات تليجرام وفعّلها أولًا.',
    wait_before_telegram_test:'انتظر ٣٠ ثانية قبل إعادة الاختبار.'
  };
  const el = (tag,value='',style='') => element(tag,value,style);
  const api = (name,body={}) => request('/rest/v1/rpc/'+name,{token:session?.access_token,body});
  const list = (q='',start=0) => api('go_member_admin_list',{p_query:q,p_offset:start});
  let access = null;
  let loadId = 0;
  let changing = false;
  const reading = () => changing || Boolean(document.querySelector('#gm-admin [data-dirty=true]'));
  function errorText(error) { return errors[error.message] || error.message || 'تعذر تنفيذ الطلب.'; }
  function control(text,handler) {
    const b=el('button',text,'secondary'); b.type='button';
    b.onclick=async()=>{
      if(b.disabled||changing)return;
      b.disabled=true;
      try { await handler(); } catch(error) { message(errorText(error),true); }
      finally { b.disabled=false; }
    };
    return b;
  }
  function detail(host,title) {
    const b=el('details','','cc-card');b.append(el('summary',title));host.append(b);return b;
  }
  function field(form,name,label,type='text',value='',options=[]) {
    const wrap=el('label',label), input=el(type==='select'?'select':'input');
    input.name=name;
    if(type==='select'){
      for(const [key,text] of options)input.add(new Option(text,key));
    }else input.type=type;
    if(type==='checkbox')input.checked=value;else input.value=value;
    if(type==='email'||type==='tel')input.dir='ltr';
    wrap.append(input);form.append(wrap);return input;
  }
  function edit(host,fields,submit,label='حفظ') {
    const f=el('form','','cc-form');
    const controls=Object.fromEntries(fields.map(spec=>[spec[0],field(f,...spec)]));
    const b=el('button',label);b.type='submit';f.append(b);host.append(f);
    f.oninput=()=>f.dataset.dirty='true';
    f.onsubmit=async event=>{
      event.preventDefault();
      if(changing)return;
      changing=true;b.disabled=true;
      try{
        const data=Object.fromEntries(Object.entries(controls).map(([key,input])=>[key,input.type==='checkbox'?input.checked:input.value.trim()]));
        await submit(data);
        delete f.dataset.dirty;
        message('تم حفظ التغيير.');
      }catch(error){message(errorText(error),true);}
      finally{changing=false;b.disabled=false;}
    };
    return controls;
  }
  async function checkAccess(initial=false) {
    const active=session;
    let data;
    try{data=await api('go_member_admin_access');}
    catch(error){
      // Older server versions still support the owner dashboard.
      if(error.status===404||error.code==='PGRST202'){access=null;return null;}
      throw error;
    }
    if(data.requires_mfa&&initial){await enrollAdminMfa();data=await api('go_member_admin_access');}
    if(!data.grade)throw Error('member_admin_required');
    if(session!==active&&!initial)return null;
    access=data;return data;
  }
  function picker(source) {
    return new Promise(resolve=>{
      const dialog=el('dialog','','cc-card'), search=el('input'),results=el('div'),footer=el('div','','cc-actions');
      let picked=null,sequence=0,start=0;
      search.type='search';search.placeholder='ابحث ببريد أو جوال الحساب الثاني';search.setAttribute('aria-label',search.placeholder);
      const next=control('الصفحة التالية',()=>{start+=50;return draw();});
      const previous=control('الصفحة السابقة',()=>{start=Math.max(0,start-50);return draw();});
      async function draw(){
        const render=++sequence;
        results.replaceChildren(el('p','جاري تحميل الحسابات…','cc-muted'));
        try{
          const rows=await list(search.value,start);
          if(render!==sequence||!dialog.open)return;
          const eligible=rows.slice(0,50).filter(row=>row.id!==source.id&&row.role==='user'&&row.membership_state==='active'&&!row.operator_grade&&!row.paired_user);
          results.replaceChildren();
          if(!eligible.length)results.append(el('p','لا توجد حسابات مؤهلة في الصفحة الحالية.','cc-muted'));
          for(const row of eligible)results.append(control([row.email,row.phone].filter(Boolean).join(' · ')||row.id,()=>{picked=row;dialog.close();}));
          next.hidden=rows.length<=50;previous.hidden=start===0;
        }catch(error){if(render===sequence&&dialog.open)results.replaceChildren(el('p',errorText(error),'cc-error'));}
      }
      let timer;
      search.oninput=()=>{clearTimeout(timer);start=0;timer=setTimeout(draw,220);};
      footer.append(previous,next,control('إلغاء',()=>dialog.close()));
      dialog.append(el('h2','اختيار حساب للتوأمة'),search,results,footer);
      dialog.onclose=()=>{clearTimeout(timer);dialog.remove();resolve(picked);};
      document.body.append(dialog);dialog.showModal();void draw();
    });
  }
  const descriptions = {
    freeze:'تجميد الحساب وإيقاف الوصول للتطبيق؟',
    restore:'استعادة الحساب من حالته الحالية؟',
    delete:'نقل الحساب إلى سلة الحذف القابلة للاستعادة؟',
    cancel:'إلغاء العضوية وتحرير التسجيل؟ الحساب القديم يظل في السجل، وتُلغى المجموعة والحصة والباكب المخصّص له.',
    unpair:'فك توأمة الحسابين وإيقاف الاستفادة المشتركة؟'
  };
  async function change(row,action){
    const partner=action==='pair'?await picker(row):null;
    if(action==='pair'&&!partner)return;
    const prompt=partner?'توأمة '+(row.email||row.id)+' مع '+(partner.email||partner.id)+'؟':
      descriptions[action]+' '+(row.email||row.id);
    if(!await confirmChange(prompt))return;
    changing=true;
    try{
      await api('go_member_admin_change',{p_user:row.id,p_action:action,p_partner:partner?.id||null});
      message('تم تحديث الحساب.');
      await showMembers();
    }finally{changing=false;}
  }
  function renderMember(host,row){
    const box=detail(host,(row.email||row.phone||row.id)+' · '+(labels[row.membership_state]||row.membership_state));
    const details=el('dl','','cc-member-details');
    for(const [key,value] of [
      ['البريد',row.email],['الجوال',row.phone],['الدور',({user:'مستخدم',primary:'مالك أساسي',owner:'مالك'})[row.role]],
      ['تاريخ التسجيل',row.registered_at?date(row.registered_at):null],['آخر دخول',row.last_sign_in_at?date(row.last_sign_in_at):null],
      ['الجهاز',row.device_active?'مرتبط':'غير مرتبط'],['التوأمة',row.paired_email||row.paired_user]
    ]) details.append(el('dt',key),el('dd',value||'—'));
    box.append(details);
    if(row.contact_only)box.append(el('p','البريد والجوال مسجّلان كبيانات تواصل. لم يُتحقق منهما في التسجيل المباشر.','cc-muted'));
    if(row.membership_state==='cancelled'||row.role!=='user')return;
    const actions=el('div','','cc-actions');
    const add=(label,action)=>actions.append(control(label,()=>change(row,action)));
    if(access.grade>=2){
      if(row.membership_state==='active')add('تجميد الحساب','freeze');
      else if(row.membership_state==='frozen')add('فك التجميد','restore');
      else if(row.membership_state==='deleted'&&access.grade===4)add('استعادة من الحذف','restore');
    }
    if(access.grade>=3&&row.membership_state==='active'){
      if(row.paired_user)add('فك التوأمة','unpair');
      else if(!row.operator_grade)add('توأمة مع حساب آخر','pair');
    }
    if(access.grade===4){
      if(row.membership_state!=='deleted')add('نقل إلى سلة الحذف','delete');
      add('إلغاء العضوية للتسجيل من جديد','cancel');
    }
    if(actions.childElementCount)box.append(actions);
  }
  async function showMembers() {
    const host=$('member-list'), active=session, stamp=++loadId;
    try{
      const rows=await list(query,offset);
      if(!access||active!==session||stamp!==loadId)return;
      const open=new Set([...host.querySelectorAll('details[open] > summary')].map(s=>s.textContent));
      host.replaceChildren();
      for(const row of rows.slice(0,50))renderMember(host,row);
      for(const card of host.querySelectorAll('details'))card.open=open.has(card.firstChild.textContent);
      if(!rows.length)host.append(el('p','لا توجد حسابات مطابقة.'));
      $('prev').disabled=offset===0;$('next').disabled=rows.length<=50;
    }catch(error){
      if(active===session&&stamp===loadId)host.replaceChildren(el('p',errorText(error),'cc-error'));
    }
  }
  async function allControllerAccounts() {
    const members=new Map();
    // The server returns 50 accounts and one lookahead row.
    for(let offset=0;;offset+=50){
      const rows=await list('',offset);
      for(const row of rows.slice(0,50))members.set(row.id,row);
      if(rows.length<=50)return [...members.values()];
    }
  }
  function controllerOptions(select,members,operator,assigned) {
    const current=select.value;
    const ownEmail=operator?.email?.toLowerCase();
    const choices=members.map(row=>{
      const email=row.email?.trim().toLowerCase();
      const reason=!email?'لا يوجد بريد':
        row.role!=='user'?'حساب مالك':
        row.membership_state!=='active'?(labels[row.membership_state]||'حساب غير نشط'):
        row.contact_only?'بريد تواصل فقط':
        assigned.has(email)&&email!==ownEmail?'مضاف كمتحكم بالفعل':'';
      return {email,row,reason,label:[row.email,row.phone].filter(Boolean).join(' · ')||row.id};
    });
    choices.sort((a,b)=>Number(Boolean(a.reason))-Number(Boolean(b.reason))||a.label.localeCompare(b.label,'ar'));
    select.replaceChildren(new Option('اختر حسابًا من مركز التحكم',''));
    for(const {email,row,reason,label} of choices){
      const option=new Option(label+(reason?' — '+reason:''),reason?'unavailable:'+row.id:email);
      option.disabled=Boolean(reason);
      select.add(option);
    }
    if(ownEmail&&![...select.options].some(option=>option.value===ownEmail)){
      select.add(new Option(operator.email+' — الحساب الحالي',ownEmail),1);
    }
    select.value=current;
  }
  async function operators(host) {
    const rows=await api('go_control_operator_list');
    const assigned=new Set(rows.map(operator=>operator.email.toLowerCase()));
    const help=el('p','اختر حسابًا من مركز التحكم وحدّد درجته. المتحكم يستخدم بريده المؤكّد وكلمة مروره الخاصة، ويفعّل تطبيق المصادقة عند أول دخول.','cc-muted');
    const invite=new URL(location.pathname,location.origin);invite.searchParams.set('register','1');
    const link=el('a','رابط تسجيل المتحكم');link.href=invite.href;
    const accountStatus=el('p','','cc-muted');
    accountStatus.setAttribute('role','status');
    const retry=control('إعادة تحميل الحسابات',loadChoices);
    retry.hidden=true;
    host.append(help,link,accountStatus,retry);
    const forms=[];
    for(const operator of [null,...rows]){
      const card=detail(host,operator?operator.email+' · '+(operator.enabled?'مفعّل':'موقوف'):'إضافة متحكم');
      if(operator)card.append(el('p',operator.user_id?'مرتبط بحساب مؤكّد':'في انتظار تأكيد البريد والدخول','cc-muted'));
      const email=operator?.email?.toLowerCase()||'';
      const fields=[
        ['email','حساب المتحكم','select',email,operator?[[email,operator.email]]:[['','جاري تحميل الحسابات…']]],
        ['name','الاسم الظاهر','text',operator?.display_name||''],
        ['phone','جوال التواصل اختياريًا بصيغة +20…','tel',operator?.contact_phone||''],
        ['grade','درجة التحكم','select',String(operator?.grade||1),grades],
        ['enabled','السماح بالدخول للإدارة','checkbox',operator?.enabled??true]
      ];
      const inputs=edit(card,fields,async values=>{
        if(!values.email)throw Error('اختر حساب المتحكم أولًا.');
        if(!await confirmChange('حفظ المتحكم ودرجة صلاحياته؟'))return;
        await api('go_control_operator_save',{p_id:operator?.id||null,p_email:values.email,p_name:values.name,p_phone:values.phone,
          p_grade:Number(values.grade),p_enabled:values.enabled});
        await renderExtra(host,'operators');
      });
      inputs.email.required=true;inputs.name.maxLength=80;
      forms.push({select:inputs.email,operator});
    }
    await loadChoices();
    async function loadChoices(){
      accountStatus.textContent='جاري تحميل حسابات مركز التحكم…';
      retry.hidden=true;
      try{
        const members=await allControllerAccounts();
        if(!host.contains(accountStatus))return;
        for(const {select,operator} of forms)controllerOptions(select,members,operator,assigned);
        const canAdd=[...forms[0].select.options].some(option=>option.value&&!option.disabled);
        accountStatus.textContent=canAdd?'':'لا توجد حسابات مؤهلة لإضافة متحكم جديد.';
      }catch(error){
        if(!host.contains(accountStatus))return;
        forms[0].select.options[0].textContent='تعذّر تحميل الحسابات';
        accountStatus.textContent='تعذّر تحميل حسابات مركز التحكم. '+errorText(error);
        retry.hidden=false;
      }
    }
  }
  async function telegram(host){
    const config=await api('go_member_telegram_admin',{p_action:'read'});
    host.append(el('p','افتح محادثة خاصة مع بوت الإشعارات واضغط بدء. احفظ رمز البوت ومعرّف محادثتك هنا، ثم أرسل اختبارًا. التنبيه يقودك لبيانات العضو في الإدارة.','cc-muted'));
    const last=el('p',config.last_test?.sent_at?'وصل اختبار الإرسال إلى تليجرام.':config.last_test?.last_error?'تعذر تسليم الاختبار. راجع الرمز ومعرّف المحادثة.':config.last_test?'الاختبار في انتظار نتيجة التسليم.':'لم يُرسل اختبار بعد.','cc-muted');
    last.setAttribute('role','status');
    host.append(el('p','حالة الربط: '+(config.enabled?'مفعّل':'متوقف')+' · أُرسل '+config.sent+' · في الانتظار '+config.waiting,'cc-muted'),last);
    const inputs=edit(host,[['token','رمز البوت الجديد','password',''],['chat_id','معرّف محادثتك الخاصة','text',config.chat_id||''],
      ['enabled','إرسال إشعار عند تسجيل عضو جديد','checkbox',config.enabled]],async values=>{
      await api('go_member_telegram_admin',{p_action:'save',p_data:values});
      await renderExtra(host,'telegram');
    });
    inputs.token.autocomplete='new-password';
    if(config.configured)inputs.token.placeholder='اتركه فارغًا لاستخدام الرمز المحفوظ';
    inputs.chat_id.inputMode='numeric';inputs.chat_id.dir='ltr';
    if(config.enabled)host.append(control('إرسال إشعار اختبار',async()=>{
      await api('go_member_telegram_admin',{p_action:'test'});
      await renderExtra(host,'telegram');
      message('تم إدراج اختبار الإشعار. حدّث الصفحة بعد دقيقة لمراجعة التسليم.');
    }));
  }
  async function renderExtra(host,section){
    if(!access)return;
    host.replaceChildren();
    if(section==='operators'&&access.grade===4)return operators(host);
    if(section==='telegram'&&access.grade===4)return telegram(host);
    if(section==='operator-profile'&&access.grade<4){
      edit(host,[['name','اسم المتحكم','text',access.display_name||''],['phone','جوال التواصل اختياريًا بصيغة +20…','tel',access.contact_phone||'']],async values=>{
        await api('go_control_operator_profile',{p_name:values.name,p_phone:values.phone});
        access={...access,display_name:values.name,contact_phone:values.phone};
      });
    }
  }
  window.GoMemberAdmin={checkAccess,showMembers,renderExtra,reading,
    get grade(){return access?.grade||0;},
    clear(){access=null;loadId++;}
  };
})();
