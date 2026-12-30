/* Membership and delegated administration. Server checks every action independently. */
(() => {
  'use strict';
  const labels = () => ({active:local('نشط','Active'),frozen:local('مجمّد','Frozen'),deleted:local('في سلة الحذف','In trash'),cancelled:local('العضوية ملغاة','Membership cancelled')});
  const local=(ar,en)=>document.documentElement.lang==='en'?en:ar;
  const errors = () => ({
    member_admin_required:local('صلاحية المتحكم غير متاحة لهذا الإجراء.','You do not have permission for this action.'),
    protected_member:local('هذا الحساب محمي من التغيير.','This account is protected.'),
    twin_accounts_must_be_active_members:local('التوأمة متاحة بين حسابَي مستخدمين نشطين.','Only two active members can be linked.'),
    unlink_existing_twin_first:local('فك التوأمة الحالية قبل اختيار حساب آخر.','Unlink the current accounts first.'),
    restore_before_freeze:local('استعد الحساب من سلة الحذف أولًا.','Restore the account from trash first.'),
    register_again_required:local('الحساب يحتاج إلى تسجيل جديد بعد إلغاء العضوية.','The member must register again after cancellation.'),
    self_registration_member_required:local('إلغاء العضوية للتسجيل من جديد متاح لحسابات التسجيل الذاتي.','Only self-registered accounts can be cancelled for re-registration.'),
    invalid_telegram_configuration:local('راجع رمز البوت ومعرّف المحادثة الخاصة.','Check the bot token and private chat ID.'),
    telegram_not_enabled:local('احفظ إعدادات تليجرام وفعّلها أولًا.','Save and enable Telegram settings first.'),
    wait_before_telegram_test:local('انتظر ٣٠ ثانية قبل إعادة الاختبار.','Wait 30 seconds before testing again.')
  });
  const el = (tag,value='',style='') => element(tag,value,style);
  const api = (name,body={}) => request('/rest/v1/rpc/'+name,{token:session?.access_token,body});
  const list = (q='',start=0) => api('go_member_admin_list',{p_query:q,p_offset:start});
  let access = null;
  let loadId = 0;
  let changing = false;
  const reading = () => changing || Boolean(document.querySelector('#gm-admin [data-dirty=true]'));
  function errorText(error) { if(error.message==='customer_read_required')return document.documentElement.lang==='en'?'Customer data access requires permission and two-step verification.':window.btLabel("عرض بيانات العملاء يتطلب صلاحية مستقلة والتحقق بخطوتين."); return errors()[error.message] || error.message || local('تعذر تنفيذ الطلب.','Request failed.'); }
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
  function edit(host,fields,submit,label=local('حفظ','Save')) {
    const f=el('form','','cc-form');
    const controls=Object.fromEntries(fields.map(spec=>[spec[0],field(f,...spec)]));
    const b=el('button',label);b.type='submit';f.append(b);host.append(f);
    const actor=session;
    const current=()=>actor===session && host.contains(f);
    f.oninput=f.onchange=()=>f.dataset.dirty='true';
    f.onsubmit=async event=>{
      event.preventDefault();
      if(changing||!current())return;
      changing=true;b.disabled=true;
      try{
        const data=Object.fromEntries(Object.entries(controls).map(([key,input])=>[key,input.type==='checkbox'?input.checked:input.value.trim()]));
        if((await submit(data,current))===false||actor!==session)return;
        delete f.dataset.dirty;
        message(local('تم حفظ التغيير.','Changes saved.'));
      }catch(error){if(actor===session)message(errorText(error),true);}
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
    access=data;
    if (initial && navigator.userAgent.includes(' BTAdmin/')) {
      api('bt_admin_download_allowed').then(ok=>{
        if(ok===true && session?.user?.id===active?.user?.id && session?.access_token) location.href='btadmin://check';
      }).catch(()=>{});
    }
    return data;
  }
  function picker(source) {
    return new Promise(resolve=>{
      const dialog=el('dialog','','cc-card'), search=el('input'),results=el('div'),footer=el('div','','cc-actions');
      let picked=null,sequence=0,start=0;
      search.type='search';search.placeholder=local('ابحث ببريد أو جوال الحساب الثاني','Search by email or phone');search.setAttribute('aria-label',search.placeholder);
      const next=control(local('الصفحة التالية','Next page'),()=>{start+=50;return draw();});
      const previous=control(local('الصفحة السابقة','Previous page'),()=>{start=Math.max(0,start-50);return draw();});
      async function draw(){
        const render=++sequence;
        results.replaceChildren(el('p',local('جاري تحميل الحسابات…','Loading accounts…'),'cc-muted'));
        try{
          const rows=await list(search.value,start);
          if(render!==sequence||!dialog.open)return;
          const eligible=rows.slice(0,50).filter(row=>row.id!==source.id&&row.role==='user'&&row.membership_state==='active'&&!row.operator_grade&&!row.paired_user);
          results.replaceChildren();
          if(!eligible.length)results.append(el('p',local('لا توجد حسابات مؤهلة في الصفحة الحالية.','No eligible accounts on this page.'),'cc-muted'));
          for(const row of eligible)results.append(control([row.email,row.phone].filter(Boolean).join(' · ')||row.id,()=>{picked=row;dialog.close();}));
          next.hidden=rows.length<=50;previous.hidden=start===0;
        }catch(error){if(render===sequence&&dialog.open)results.replaceChildren(el('p',errorText(error),'cc-error'));}
      }
      let timer;
      search.oninput=()=>{clearTimeout(timer);start=0;timer=setTimeout(draw,220);};
      footer.append(previous,next,control(local('إلغاء','Cancel'),()=>dialog.close()));
      dialog.append(el('h2',local('اختيار حساب للتوأمة','Select an account to link')),search,results,footer);
      dialog.onclose=()=>{clearTimeout(timer);dialog.remove();resolve(picked);};
      document.body.append(dialog);dialog.showModal();void draw();
    });
  }
  const descriptions = () => ({
    freeze:local('تجميد الحساب وإيقاف الوصول للتطبيق؟','Freeze this account and block app access?'),
    restore:local('استعادة الحساب من حالته الحالية؟','Restore this account?'),
    delete:local('نقل الحساب إلى سلة الحذف القابلة للاستعادة؟','Move this account to recoverable trash?'),
    cancel:local('إلغاء العضوية وتحرير التسجيل؟ الحساب القديم يظل في السجل، وتُلغى المجموعة والحصة والباكب المخصّص له.','Cancel membership and allow re-registration? The old record will remain, but its group assignment, quota and backup allocation will be cancelled.'),
    unpair:local('فك توأمة الحسابين وإيقاف الاستفادة المشتركة؟','Unlink these accounts and end shared benefits?')
  });
  async function change(row,action){
    const partner=action==='pair'?await picker(row):null;
    if(action==='pair'&&!partner)return;
    const prompt=partner?local('توأمة ','Link ')+(row.email||row.id)+local(' مع ',' with ')+(partner.email||partner.id)+local('؟','?'):
      descriptions()[action]+' '+(row.email||row.id);
    if(!await confirmChange(prompt))return;
    changing=true;
    try{
      await api('go_member_admin_change',{p_user:row.id,p_action:action,p_partner:partner?.id||null});
      message(local('تم تحديث الحساب.','Account updated.'));
      await showMembers();
    }finally{changing=false;}
  }
  function renderMember(host,row){
    const box=detail(host,(row.email||row.phone||row.id)+' · '+(labels()[row.membership_state]||row.membership_state));
    box.dataset.memberId=row.id;
    const details=el('dl','','cc-member-details');
    for(const [key,value] of [
      [local('البريد','Email'),row.email],[local('الجوال','Phone'),row.phone],[local('الدور','Role'),({user:local('مستخدم','Member'),primary:local('مالك أساسي','Primary owner'),owner:local('مالك','Owner')})[row.role]],
      [local('تاريخ التسجيل','Registered'),row.registered_at?date(row.registered_at):null],[local('آخر دخول','Last sign-in'),row.last_sign_in_at?date(row.last_sign_in_at):null],
      [local('الجهاز','Device'),row.device_active?local('مرتبط','Linked'):local('غير مرتبط','Not linked')],[local('التوأمة','Linked account'),row.paired_email||row.paired_user]
    ]) details.append(el('dt',key),el('dd',value||'—'));
    box.append(details);
    if(row.contact_only)box.append(el('p',local('البريد والجوال مسجّلان كبيانات تواصل. لم يُتحقق منهما في التسجيل المباشر.','Email and phone are unverified contact details from direct registration.'),'cc-muted'));
    if(row.membership_state==='cancelled'||row.role!=='user')return;
    const actions=el('div','','cc-actions');
    const add=(label,action)=>{
      if(access.grade!==4 && ['owner','primary'].includes(access.delegation) &&
         !(Array.isArray(access.member_actions)&&access.member_actions.includes(action)))return;
      actions.append(control(label,()=>change(row,action)));
    };
    if(access.grade>=2){
      if(row.membership_state==='active')add(local('تجميد الحساب','Freeze account'),'freeze');
      else if(row.membership_state==='frozen')add(local('فك التجميد','Unfreeze account'),'restore');
      else if(row.membership_state==='deleted'&&access.grade===4)add(local('استعادة من الحذف','Restore from trash'),'restore');
    }
    if(access.grade>=3&&row.membership_state==='active'){
      if(row.paired_user)add(local('فك التوأمة','Unlink accounts'),'unpair');
      else if(!row.operator_grade)add(local('توأمة مع حساب آخر','Link another account'),'pair');
    }
    if(access.grade===4){
      if(row.membership_state!=='deleted')add(local('نقل إلى سلة الحذف','Move to trash'),'delete');
      add(local('إلغاء العضوية للتسجيل من جديد','Cancel membership for re-registration'),'cancel');
    }
    if(actions.childElementCount)box.append(actions);
  }
  async function showMembers() {
    const host=$('member-list'), active=session, stamp=++loadId;
    try{
      const rows=await list(query,offset);
      if(!access||active!==session||stamp!==loadId)return;
      const open=new Set([...host.querySelectorAll('details[open]')].map(card=>card.dataset.memberId));
      host.replaceChildren();
      for(const row of rows.slice(0,50))renderMember(host,row);
      for(const card of host.querySelectorAll('details'))card.open=open.has(card.dataset.memberId);
      if(!rows.length)host.append(el('p',local('لا توجد حسابات مطابقة.','No matching accounts.')));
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
      const reason=!email?local('لا يوجد بريد','Missing email'):
        row.role!=='user'?local('حساب مالك','Owner account'):
        row.membership_state!=='active'?(document.documentElement.lang==='en'?({frozen:'Frozen',deleted:'In trash',cancelled:'Cancelled'}[row.membership_state]||'Inactive account'):labels()[row.membership_state]||local('حساب غير نشط','Inactive account')):
        row.contact_only?local('بريد تواصل فقط','Contact email only'):
        assigned.has(email)&&email!==ownEmail?local('مضاف كمتحكم بالفعل','Already a controller'):'';
      return {email,row,reason,label:[row.email,row.phone].filter(Boolean).join(' · ')||row.id};
    });
    choices.sort((a,b)=>Number(Boolean(a.reason))-Number(Boolean(b.reason))||a.label.localeCompare(b.label,'ar'));
    select.replaceChildren(new Option(local('اختر حسابًا من مركز التحكم','Choose an account from the control center'),''));
    for(const {email,row,reason,label} of choices){
      const option=new Option(label+(reason?' — '+reason:''),reason?'unavailable:'+row.id:email);
      option.disabled=Boolean(reason);
      select.add(option);
    }
    if(ownEmail&&![...select.options].some(option=>option.value===ownEmail)){
      select.add(new Option(operator.email+local(' — الحساب الحالي',' — Current account'),ownEmail),1);
    }
    select.value=current;
  }
  async function operators(host) {
    const rows=await api('go_control_operator_list');
    const grades = [
      ['1',local('١ · متابعة المستخدمين','1 · View members')],
      ['2',local('٢ · متابعة وتجميد وفك تجميد','2 · View, freeze and restore members')],
      ['3',local('٣ · إدارة الأعضاء والتوأمة','3 · Manage members and linked accounts')]
    ];
    const delegations = [
      ['grade',local('صلاحيات حسب الدرجة','Grade-based access')],
      ['owner',local('مالك مفوّض بصلاحيات محددة','Delegated owner with selected permissions')],
      ['primary',local('مالك أساسي مفوّض بصلاحيات محددة','Delegated primary owner with selected permissions')]
    ];
    const memberActionFields = [
      ['action_freeze',local('تجميد الحساب','Freeze account'),'freeze'],
      ['action_restore',local('استعادة الحساب','Restore account'),'restore'],
      ['action_pair',local('إنشاء التوأمة','Link accounts'),'pair'],
      ['action_unpair',local('فك التوأمة','Unlink accounts'),'unpair']
    ];
    const licenseActionFields = [
      ['license_read',local('مشاهدة التراخيص والأجهزة','View licenses and devices'),'license_read'],
      ['license_set',local('إسناد الخطط وتعديلها','Assign and edit plans'),'license_set'],
      ['license_pause',local('تعليق الترخيص مع صلاحية إسناد الخطط','Pause license with plan assignment'),'license_pause'],
      ['license_revoke',local('إلغاء الترخيص مع صلاحية إسناد الخطط','Revoke license with plan assignment'),'license_revoke'],
      ['license_resume',local('إعادة تفعيل الترخيص مع صلاحية إسناد الخطط','Reactivate license with plan assignment'),'license_resume'],
      ['support_read',local('عرض البلاغات المفتوحة (يتطلب عرض بيانات العملاء)','View open tickets (requires customer data access)'),'support_read'],
      ['quota_read',local('عرض حصص العمليات (يتطلب بيانات العملاء)','View operation quotas (requires customer data)'),'quota_read'],
      ['quota_write',local('تعديل حصص العمليات (يتطلب عرض الحصص)','Edit operation quotas (requires quota access)'),'quota_write'],
      ['support_escalate',local('تصعيد البلاغ للمالك (يتطلب عرض البلاغات)','Escalate to owner (requires ticket access)'),'support_escalate'],
      ['support_close',local('إغلاق البلاغ (يتطلب عرض البلاغات)','Resolve ticket (requires ticket access)'),'support_close'],
      ['health_read',local('عرض قياسات الخدمات والتكلفة لكل الحسابات','View service metrics and costs for all accounts'),'health_read'],
      ['health_review',local('تسجيل مراجعة التنبيهات (يتطلب عرض القياسات)','Acknowledge alerts (requires metrics access)'),'health_review'],
      ['license_limits',local('عرض وتعديل حدود الخطط','View and edit plan limits'),'license_limits'],
      ['license_policy',local('تعديل مدة التجربة','Change trial duration'),'license_policy'],
      ['license_device',document.documentElement.lang==='en'?'Review device requests':window.btLabel("عرض طلبات الأجهزة"),'license_device'],
      ['license_approve',document.documentElement.lang==='en'?'Approve within device limit':window.btLabel("قبول جهاز ضمن حد الخطة"),'license_approve'],
      ['license_reject',document.documentElement.lang==='en'?'Reject device request':window.btLabel("رفض طلب جهاز"),'license_reject'],
      ['license_remove',document.documentElement.lang==='en'?'Remove device':window.btLabel("إزالة جهاز"),'license_remove'],
      ['license_restore',document.documentElement.lang==='en'?'Restore device':window.btLabel("استعادة جهاز"),'license_restore'],
      ['downloads_save',local('تعديل صفحة التنزيلات','Edit downloads page'),'downloads_save'],
      ['features_save',local('تعديل ظهور أقسام التطبيق','Edit app section visibility'),'features_save'],
      ['model_read',local('عرض سجل النماذج','View model registry'),'model_read'],
      ['model_save',local('حفظ مسودة نموذج','Save model draft'),'model_save'],
      ['model_publish',local('إتاحة نموذج مجاني','Enable a free model'),'model_publish'],
      ['model_disable',local('إخفاء نموذج','Hide a model'),'model_disable'],
      ['release_read',local('عرض سجل الإصدارات','View release registry'),'release_read'],
      ['release_save',local('حفظ مسودة إصدار','Save release draft'),'release_save'],
      ['release_publish',local('إتاحة إصدار أو جدولته','List or schedule release'),'release_publish'],
      ['release_hide',local('إخفاء إصدار','Hide a release'),'release_hide'],
      ['vip_read',local('عرض الاشتراكات','View subscriptions'),'vip_read'],
      ['vip_approve',local('قبول اشتراك','Approve subscription'),'vip_approve'],
      ['vip_reject',local('رفض طلب اشتراك','Reject subscription'),'vip_reject'],
      ['vip_revoke',local('إلغاء اشتراك','Revoke subscription'),'vip_revoke'],
      ['enroll_read',local('عرض طلبات التسجيل','View enrollment requests'),'enroll_read'],
      ['enroll_approve',local('قبول وربط الجهاز','Approve and link device'),'enroll_approve'],
      ['enroll_reject',local('رفض طلب التسجيل','Reject enrollment'),'enroll_reject'],
      ['bound_read',local('عرض الأجهزة المرتبطة','View linked devices'),'bound_read'],
      ['bound_revoke',local('تجميد الجهاز','Freeze device'),'bound_revoke'],
      ['bound_delete',local('حذف الجهاز','Delete device'),'bound_delete'],
      ['bound_restore',local('استعادة الجهاز','Restore device'),'bound_restore'],
      ['bound_deregister',local('إلغاء تسجيل الجهاز وتحرير مقعده','Deregister and release seat'),'bound_deregister'],
      ['backup_read',local('عرض سجل النسخ','View backup records'),'backup_read'],
      ['backup_assign',local('رفع نسخة وتخصيصها','Upload and assign backup'),'backup_assign'],
      ['backup_revoke',local('إلغاء إتاحة نسخة','Revoke backup access'),'backup_revoke'],
      ['backup_restore',local('إعادة إتاحة نسخة','Restore backup access'),'backup_restore'],
      ['license_enforcement',local('تشغيل أو إيقاف إنفاذ الترخيص','Enable or disable license enforcement'),'license_enforcement']
    ];
    const assigned=new Set(rows.map(operator=>operator.email.toLowerCase()));
    const help=el('p',local('اختر حسابًا من مركز التحكم وحدّد درجته. المتحكم يستخدم بريده المؤكّد وكلمة مروره الخاصة، ويفعّل تطبيق المصادقة عند أول دخول.','Select an account and its access level. Controllers use their verified email and password and set up an authenticator at first sign-in.'),'cc-muted');
    const invite=new URL(location.pathname,location.origin);invite.searchParams.set('register','1');
    const link=el('a',local('رابط تسجيل المتحكم','Controller registration link'));link.href=invite.href;
    const accountStatus=el('p','','cc-muted');
    accountStatus.setAttribute('role','status');
    const retry=control(local('إعادة تحميل الحسابات','Reload accounts'),loadChoices);
    retry.hidden=true;
    host.append(help,link,accountStatus,retry);
    const forms=[];
    for(const operator of [null,...rows]){
      const card=detail(host,operator?operator.email+' · '+(operator.enabled?local('مفعّل','Enabled'):local('موقوف','Disabled')):local('إضافة متحكم','Add controller'));
      if(operator)card.append(el('p',operator.user_id?local('مرتبط بحساب مؤكّد','Verified account linked'):local('في انتظار تأكيد البريد والدخول','Waiting for email confirmation and sign-in'),'cc-muted'));
      const email=operator?.email?.toLowerCase()||'';
      const en=document.documentElement.lang==='en';
      const presets={
        observer:[],
        support:['customerRead','action_freeze','action_restore'],
        licensing:['license_read','customerRead']
      };
      const fields=[
        ['preset',en?'Permission template':window.btLabel("قالب الصلاحيات"),'select','custom',[
          ['custom',en?'Custom':window.btLabel("مخصص")],['observer',en?'Observer':window.btLabel("متابعة فقط")],
          ['support',en?'Member support':window.btLabel("دعم الأعضاء")],['licensing',en?'License and customer review':window.btLabel("مراجعة التراخيص وبيانات العملاء")]
        ]],
        ['email',local('حساب المتحكم','Controller account'),'select',email,operator?[[email,operator.email]]:[['',local('جاري تحميل الحسابات…','Loading accounts…')]]],
        ['name',local('الاسم الظاهر','Display name'),'text',operator?.display_name||''],
        ['phone',local('جوال التواصل اختياريًا بصيغة +20…','Contact phone (optional, e.g. +20…)'),'tel',operator?.contact_phone||''],
        ['delegation',local('نوع الصلاحية','Access type'),'select',operator?.delegation||'grade',delegations],
        ['grade',local('درجة التحكم','Access level'),'select',String(operator?.grade||1),grades],
        ...memberActionFields.map(([key,label,action])=>[key,label,'checkbox',(operator?.member_actions||[]).includes(action)]),
        ...licenseActionFields.map(([key,label,action])=>[key,label,'checkbox',(operator?.license_actions||[]).includes(action)]),
        ['customerRead',document.documentElement.lang==='en'?'View customer data':window.btLabel("عرض بيانات العملاء"),'checkbox',operator?.customer_read===true],
        ['download',document.documentElement.lang==='en'?'Download admin APK':window.btLabel("تنزيل تطبيق الإدارة"),'checkbox',operator?.admin_download===true],
        ['enabled',local('السماح بالدخول للإدارة','Allow access to administration'),'checkbox',operator?.enabled??true]
      ];
      const inputs=edit(card,fields,async (values,current)=>{
        if(!values.email)throw Error(local('اختر حساب المتحكم أولًا.','Select a controller account first.'));
        if(operator&&selectedEmail!==values.email)throw Error(local('أعد اختيار الحساب','Select the account again'));
        const lines=[local('تأكيد تعديل صلاحيات','Confirm access change for')+' '+values.email,
          values.enabled?local('الدخول مفعّل','Access enabled'):local('الدخول موقوف','Access disabled'),
          inputs.delegation.selectedOptions[0].text];
        if(operator&&values.email!==email)lines.push(local('استبدال حساب المتحكم السابق','Replacing previous controller')+' '+email);
        if(values.delegation==='grade')lines.push(inputs.grade.selectedOptions[0].text);
        for(const [state,label] of [[true,local('إضافة','Grant')],[false,local('إزالة','Remove')]]){
          const diff=permissions.filter(key=>values[key]===state&&initial[key]!==state);
          if(diff.length)lines.push(label+' — '+diff.map(k=>titles[k]).join(en?', ':'، '));
        }
        if(hint.textContent)lines.push(hint.textContent);
        if(!await confirmChange(lines.join('\n'))||!current())return false;
        const memberActions=memberActionFields.filter(([key])=>values[key]).map(([, ,action])=>action);
        const licenseActions=licenseActionFields.filter(([key])=>values[key]).map(([, ,action])=>action);
        await api('bt_save_operator_access',{p_customer_read:values.customerRead,p_download:values.download,p_id:operator?.id||null,p_email:values.email,p_name:values.name,p_phone:values.phone,
          p_grade:Number(values.grade),p_enabled:values.enabled,p_delegation:values.delegation,p_member_actions:memberActions,p_license_actions:licenseActions});
        if(current())await renderExtra(host,'operators');
      });
      inputs.email.required=true;inputs.name.maxLength=80;
      // Group controls visually without adding a bulk privilege toggle.
      const form=inputs.email.form;
      const group=(name,title,keys)=>{
        const box=el('fieldset','','permission-section');
        box.dataset.section=name;
        box.append(el('legend',title));
        for(const key of keys)box.append(inputs[key].parentElement);
        form.insertBefore(box,form.querySelector('button[type=submit]'));
      };
      group('general',en?'Section access':window.btLabel("دخول الأقسام"),['enabled','customerRead','license_read']);
      group('members',en?'Member actions':window.btLabel("إجراءات الأعضاء"),memberActionFields.map(([key])=>key));
      group('licenses',en?'Licenses, services and support':window.btLabel("التراخيص والخدمات والدعم"),licenseActionFields.slice(1).filter(([key])=>!['downloads_save','features_save'].includes(key)&&!/^(model|release|vip|enroll|bound|backup)_/.test(key)).map(([key])=>key));
      group('catalog',en?'Models and releases':window.btLabel("النماذج والإصدارات"),licenseActionFields.map(([k])=>k).filter(k=>/^(model|release)_/.test(k)));
      group('vip',en?'VIP subscriptions':window.btLabel("اشتراكات VIP"),licenseActionFields.map(([k])=>k).filter(k=>k.startsWith('vip_')));
      group('enroll',en?'Enrollment requests':window.btLabel("طلبات التسجيل"),licenseActionFields.map(([k])=>k).filter(k=>k.startsWith('enroll_')));
      group('bound',en?'Linked devices':window.btLabel("الأجهزة المرتبطة"),licenseActionFields.map(([k])=>k).filter(k=>k.startsWith('bound_')));
      group('backup',en?'Backups':window.btLabel("النسخ الاحتياطية"),licenseActionFields.map(([k])=>k).filter(k=>k.startsWith('backup_')));
      group('distribution',en?'Distribution':window.btLabel("توزيع التطبيق"),['download','downloads_save','features_save']);
      const hint=el('p','','cc-muted');
      hint.setAttribute('role','status');
      card.append(hint);
      const actions=[...memberActionFields,...licenseActionFields].map(([key])=>key);
      const permissions=[...actions,'customerRead','download'];
      const titles=Object.fromEntries(fields.map(([key,text])=>[key,text]));
      const snapshot=()=>Object.fromEntries(permissions.map(key=>[key,inputs[key].checked]));
      const drafts=new Map();
      let mode=inputs.delegation.value;
      function switchMode(next){
        if(next===mode)return;
        drafts.set(mode,{grade:inputs.grade.value,checked:snapshot()});
        const saved=drafts.get(next);
        inputs.grade.value=saved?.grade||'1';
        for(const key of permissions)inputs[key].checked=saved?.checked[key]===true;
        mode=inputs.delegation.value=next;
      }
      function syncDelegatedControls(){
        const gradeOnly=mode==='grade';
        inputs.grade.disabled=!gradeOnly;
        for(const key of actions){
          inputs[key].disabled=gradeOnly;
          if(gradeOnly)inputs[key].checked=key.startsWith('action_') &&
            Number(inputs.grade.value)>=(['action_pair','action_unpair'].includes(key)?3:2);
        }
        if(!gradeOnly)inputs.grade.value=inputs.action_pair.checked||inputs.action_unpair.checked?'3':
          inputs.action_freeze.checked||inputs.action_restore.checked?'2':'1';
        const checked=snapshot();
        const missing=new Set();
        const need=(...keys)=>{for(const key of keys)if(!checked[key])missing.add(titles[key]);};
        for(const key of permissions.filter(key=>checked[key])){
          if(/^(action_|support_|quota_)/.test(key))need('customerRead');
          if(key.startsWith('license_')&&key!=='license_limits')need('license_read','customerRead');
          if(/^license_(approve|reject)$/.test(key))need('license_device');
          if(/^license_(pause|resume|revoke)$/.test(key))need('license_set');
          if(/^(model|release)_/.test(key)&&!key.endsWith('_read'))need(key.split('_')[0]+'_read');
          if(key.startsWith('vip_'))need('customerRead','vip_read');
          if(key.startsWith('enroll_'))need('customerRead','enroll_read');
          if(key.startsWith('bound_'))need('customerRead','bound_read');
          if(key.startsWith('backup_'))need('customerRead','backup_read');
          if(key==='quota_write')need('quota_read');
          if(key==='health_review')need('health_read');
          if(/^support_(close|escalate)$/.test(key))need('support_read');
        }
        hint.textContent=missing.size?local('لاستخدام الاختيارات من لوحة الإدارة ستحتاج أيضًا إلى ','To use these selections in the dashboard you also need ')+
          Array.from(missing).join(en?', ':'، ')+local('. لم تُضف تلقائيًا.','. No permissions were added automatically.'):'';
      }
      inputs.preset.onchange=()=>{
        const grants=presets[inputs.preset.value];
        if(!grants)return;
        if(mode==='grade')switchMode('owner');
        for(const key of permissions)inputs[key].checked=grants.includes(key);
        syncDelegatedControls();
      };
      for(const key of [...permissions,'delegation','grade'])inputs[key].addEventListener('change',()=>{
        inputs.preset.value='custom';
        switchMode(inputs.delegation.value);
        syncDelegatedControls();
      });
      syncDelegatedControls();
      let initial=snapshot();
      let selectedEmail=email;
      inputs.email.addEventListener('change',()=>{
        if(!operator||selectedEmail===inputs.email.value)return;
        selectedEmail=inputs.email.value;
        drafts.clear();
        inputs.preset.value='custom';
        mode=inputs.delegation.value='grade';
        inputs.grade.value='1';
        inputs.enabled.checked=false;
        inputs.name.value=inputs.phone.value='';
        for(const key of permissions)inputs[key].checked=false;
        syncDelegatedControls();
        initial=snapshot();
      });
      card.append(el('p',local('اختيارات التجميد والاستعادة والتوأمة والترخيص تُفحص على الخادم. صلاحيات الترخيص لا تعمل إلا للمالك المفوّض أو المالك الأساسي المفوّض، وتظل محمية بالتحقق بخطوتين.','The server checks account freezes, restores, linking and licensing. License permissions require a delegated owner or delegated primary owner and two-step verification.'),'cc-muted'));
      forms.push({select:inputs.email,operator});
    }
    await loadChoices();
    async function loadChoices(){
      accountStatus.textContent=local('جاري تحميل حسابات مركز التحكم…','Loading control center accounts…');
      retry.hidden=true;
      try{
        const members=await allControllerAccounts();
        if(!host.contains(accountStatus))return;
        for(const {select,operator} of forms)controllerOptions(select,members,operator,assigned);
        const canAdd=[...forms[0].select.options].some(option=>option.value&&!option.disabled);
        accountStatus.textContent=canAdd?'':local('لا توجد حسابات مؤهلة لإضافة متحكم جديد.','No eligible accounts for a new controller.');
      }catch(error){
        if(!host.contains(accountStatus))return;
        forms[0].select.options[0].textContent=local('تعذّر تحميل الحسابات','Could not load accounts');
        accountStatus.textContent=local('تعذّر تحميل حسابات مركز التحكم. ','Could not load control center accounts. ')+errorText(error);
        retry.hidden=false;
      }
    }
  }
  async function telegram(host){
    const active=session;
    const config=await api('go_member_telegram_admin',{p_action:'read'});
    if(active!==session)return;
    host.append(el('p',local('افتح محادثة خاصة مع بوت الإشعارات واضغط بدء. احفظ رمز البوت ومعرّف محادثتك هنا، ثم أرسل اختبارًا. التنبيه يقودك لبيانات العضو في الإدارة.','Start a private chat with the notification bot. Save its token and your chat ID here, then send a test. Notifications link to the member record in the dashboard.'),'cc-muted'));
    const last=el('p',config.last_test?.sent_at?local('وصل اختبار الإرسال إلى تليجرام.','Telegram received the test notification.'):config.last_test?.last_error?local('تعذر تسليم الاختبار. راجع الرمز ومعرّف المحادثة.','Test delivery failed. Check the token and chat ID.'):config.last_test?local('الاختبار في انتظار نتيجة التسليم.','Test delivery is pending.'):local('لم يُرسل اختبار بعد.','No test sent yet.'),'cc-muted');
    last.setAttribute('role','status');
    host.append(el('p',local('حالة الربط: ','Connection · ')+(config.enabled?local('مفعّل','Enabled'):local('متوقف','Disabled'))+local(' · أُرسل ',' · Sent ')+config.sent+local(' · في الانتظار ',' · Pending ')+config.waiting,'cc-muted'),last);
    const inputs=edit(host,[['token',local('رمز البوت الجديد','New bot token'),'password',''],['chat_id',local('معرّف محادثتك الخاصة','Private chat ID'),'text',config.chat_id||''],
      ['enabled',local('إرسال إشعار عند تسجيل عضو جديد','Notify on member registration'),'checkbox',config.enabled]],async (values,current)=>{
      const prompt=values.enabled
        ?local('تفعيل إرسال بيانات تسجيل الأعضاء إلى المحادثة ','Enable registration alerts with member contact data for chat ')+values.chat_id+'?'
        :local('حفظ الإعدادات وإيقاف تنبيهات التسجيل؟','Save settings and disable registration alerts?');
      if(!await confirmChange(prompt)||!current())return false;
      await api('go_member_telegram_admin',{p_action:'save',p_data:values});
      inputs.token.value='';
      if(current())await renderExtra(host,'telegram');
    });
    inputs.token.autocomplete='new-password';
    if(config.configured)inputs.token.placeholder=local('اتركه فارغًا لاستخدام الرمز المحفوظ','Leave blank to use the saved token');
    inputs.chat_id.inputMode='numeric';inputs.chat_id.dir='ltr';
    if(config.enabled)host.append(control(local('إرسال إشعار اختبار','Send test notification'),async()=>{
      const current=()=>active===session&&host.contains(inputs.token);
      if(!current())return;
      if(inputs.token.form.dataset.dirty)throw Error(local('احفظ تغييراتك قبل إرسال الاختبار.','Save your changes before sending a test.'));
      if(!await confirmChange(local('إرسال اختبار ومعالجة التنبيهات المعلّقة إلى المحادثة ','Send a test and process pending notifications for chat ')+config.chat_id+'?')||!current())return;
      await api('go_member_telegram_admin',{p_action:'test'});
      if(!current())return;
      await renderExtra(host,'telegram');
      message(local('تم إدراج اختبار الإشعار. حدّث الصفحة بعد دقيقة لمراجعة التسليم.','Test queued. Refresh in a minute to check delivery.'));
    }));
  }
  async function renderExtra(host,section){
    if(!access)return;
    host.replaceChildren();
    if((section==='operators'&&access.grade===4)||(section==='operator-profile'&&access.grade<4)){
      const en=document.documentElement.lang==='en';
      const allowed=await api('bt_admin_download_allowed').catch(()=>false);
      if(allowed===true && navigator.userAgent.includes(' BTAdminPrivate/')){
        host.append(node('p',en?'Install approved updates from the private admin website using Android’s installer.':'ثبّت التحديث المعتمد من موقع الإدارة الخاص باستخدام مثبّت أندرويد.','cc-muted'));
      }else if(allowed===true)host.append(control(en?'Download admin APK':window.btLabel("تنزيل تطبيق الإدارة"),async()=>{
        const token=session?.access_token;
        if(!token)throw Error(en?'Sign in again':window.btLabel("سجّل الدخول مجددًا"));
        if(token!==session?.access_token||await api('bt_admin_download_allowed')!==true||token!==session?.access_token)
          throw Error(en?'Download permission changed':window.btLabel("تغيّرت صلاحية التنزيل"));
        const response=await fetch(server+'/storage/v1/object/authenticated/bt-admin-private/BT-Admin.apk',{
          cache:'no-store',redirect:'error',signal:AbortSignal.timeout(120000),headers:{apikey:publicKey,Authorization:'Bearer '+token}});
        if(!response.ok)throw Error(en?'Release unavailable or access denied':window.btLabel("الإصدار غير متاح أو صلاحية التنزيل غير كافية"));
        const file=await response.blob();
        if(token!==session?.access_token)return;
        const signature=new Uint8Array(await file.slice(0,4).arrayBuffer());
        if(signature.length!==4||!signature.every((v,i)=>v===[80,75,3,4][i]))
          throw Error(en?'Invalid installation file':window.btLabel("ملف التثبيت غير صالح"));
        if(token!==session?.access_token||await api('bt_admin_download_allowed')!==true||token!==session?.access_token)
          throw Error(en?'Download permission changed':window.btLabel("تغيّرت صلاحية التنزيل"));
        const a=document.createElement('a');
        a.href=URL.createObjectURL(file);a.download='BT-Admin.apk';document.body.append(a);
        a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      }));
    }
    if(section==='operators'&&access.grade===4)return operators(host);
    if(section==='telegram'&&access.grade===4)return telegram(host);
    if(section==='operator-profile'&&access.grade<4){
      edit(host,[['name',local('اسم المتحكم','Controller name'),'text',access.display_name||''],['phone',local('جوال التواصل اختياريًا بصيغة +20…','Contact phone (optional, e.g. +20…)'),'tel',access.contact_phone||'']],async values=>{
        await api('go_control_operator_profile',{p_name:values.name,p_phone:values.phone});
        access={...access,display_name:values.name,contact_phone:values.phone};
      });
    }
  }
  window.GoMemberAdmin={checkAccess,showMembers,renderExtra,reading,
    get grade(){return access?.grade||0;},
    get customerRead(){return access?.customer_read===true;},
    get licenseActions(){return Array.isArray(access?.license_actions)?access.license_actions:[];},
    clear(){access=null;loadId++;}
  };
})();
