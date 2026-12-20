'use strict';

const server = 'https://dtdxwznechiffhkerufr.supabase.co';
const publicKey = 'sb_publishable_t44zBq7sX_vbgl06eD-x-g_6rTiRHar';
const roles = {user: 'مستخدم', owner: 'مالك', primary: 'مالك أساسي'};
const $ = id => document.getElementById(id);
let session;
let offset = 0;
let query = '';
let loading = false;
let loadId = 0;

function message(text, error = false) {
  const box = $('status');
  box.hidden = !text;
  box.dataset.error = String(error);
  box.textContent = text;
}

function view(name) {
  for (const id of ['login', 'register', 'temporary', 'finish', 'confirm-phone', 'activated', 'dashboard']) $(id).hidden = id !== name;
  $('signout').hidden = name !== 'dashboard';
}

async function request(path, {body, token, method = 'POST'} = {}) {
  const response = await fetch(server + path, {
    method,
    headers: {
      apikey: publicKey,
      'Content-Type': 'application/json',
      ...(token ? {Authorization: 'Bearer ' + token} : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(result?.message || result?.msg || result?.error_description || 'request_failed');
    error.status = response.status;
    error.code = result?.code;
    throw error;
  }
  return result;
}

const rpc = (name, body) => request('/rest/v1/rpc/go_web_admin_' + name, {body, token: session?.access_token});
const errors = {
  member_admin_required: 'هذا الحساب غير مضاف كمالك أو متحكم. تأكد من البريد وصلاحية الوصول.',
  primary_owner_required: 'هذه اللوحة متاحة للمالك الأساسي ببريد مؤكّد.',
  owner_device_required: 'فعّل حساب المالك الأساسي في التطبيق أولًا، ثم أعد محاولة حفظ الدعوة.',
  protected_owner: 'هذا الحساب محمي من تغيير الدور أو الإيقاف من اللوحة.',
  already_active: 'هذا البريد مرتبط بحساب مفعّل. عدّل صلاحياته من قسم المستخدمين.',
  verified_email_required: 'يجب تأكيد البريد قبل منح صلاحية المالك.',
  request_unavailable: 'الطلب غير متاح أو سبق التعامل معه.',
  account_unavailable: 'الحساب غير متاح.',
  invalid_credentials: 'راجع البريد وكلمة المرور.',
  email_not_confirmed: 'أكّد بريدك الإلكتروني أولًا.',
  invalid_invite_phone: 'اكتب رقم الهاتف مع مفتاح الدولة، مثل +20.',
  invite_phone_in_use: 'رقم الهاتف مرتبط بحساب أو دعوة أخرى.',
  invite_phone_mismatch: 'الرقم مختلف عن الرقم المسجّل في الدعوة. راجع الرقم مع المالك.',
  invitation_unavailable: 'الدعوة غير متاحة أو انتهت صلاحيتها. تواصل مع المالك.',
  invalid_temporary_code: 'كلمة المرور المؤقتة غير صحيحة، أو انتهت، أو استُخدمت بالفعل.',
  signup_disabled: 'إنشاء الحسابات بالبريد مغلق في إعدادات Supabase.',
};

function showError(error) {
  const translated = errors[error.message] || errors[error.code];
  if (translated) return message(translated, true);
  if (error.code === 'PGRST202' || error.code === '42501') return message('وظائف لوحة الإدارة تحتاج إلى تثبيت في Supabase.', true);
  if (error.status === 401) {
    session = null;
    if (setupSession) {
      setupSession = undefined;
      const temporary = new URLSearchParams(location.search).has('setup');
      view(temporary ? 'temporary' : 'register');
      return message('انتهت جلسة التأكيد. افتح أحدث رسالة من بريدك.', true);
    }
    view('login');
    return message('انتهت الجلسة. سجّل الدخول مرة أخرى.', true);
  }
  if (error.status === 429) return message('محاولات كثيرة. انتظر قليلًا ثم حاول مجددًا.', true);
  message('تعذّر إكمال العملية. أعد المحاولة.', true);
}

function element(tag, value = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function button(label, fn, className = '') {
  const node = element('button', label, className);
  node.type = 'button';
  node.addEventListener('click', fn);
  return node;
}

function date(value) {
  return new Date(value).toLocaleString('ar');
}

function confirmChange(text) {
  const dialog = $('confirm');
  $('confirm-text').textContent = text;
  dialog.returnValue = 'no';
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), {once: true}));
}

async function change(control, text, action) {
  if (control.disabled) return;
  control.disabled = true;
  try {
    if (!await confirmChange(text)) return;
    message('');
    await action();
    await load();
    message('تم حفظ التغيير.');
  } catch (error) { showError(error); }
  finally { control.disabled = false; }
}

function renderRequests(data) {
  const list = $('request-list');
  list.replaceChildren();
  const requests = [
    ...data.device_requests.map(row => ({...row, kind: 'device', label: 'تفعيل جهاز'})),
    ...data.access_requests.map(row => ({...row, kind: 'access', label: 'طلب وصول'})),
  ].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  if (!requests.length) list.append(element('p', 'لا توجد طلبات معلقة.'));
  for (const row of requests) {
    const item = element('article', '', 'item');
    item.append(element('bdi', row.email || row.phone || 'بدون بريد'), element('p', row.label + ' · ' + date(row.created_at)));
    const controls = element('div', '', 'row');
    for (const approve of [true, false]) {
      const label = approve ? 'قبول الطلب' : 'رفض الطلب';
      controls.append(button(label, event => change(event.currentTarget, label + ' — ' + (row.email || row.phone),
        () => rpc('decide', {p_kind: row.kind, p_id: String(row.id), p_approve: approve})), approve ? '' : 'secondary'));
    }
    item.append(controls);
    list.append(item);
  }
}

function renderInvitations(rows) {
  const list = $('invitation-list');
  list.replaceChildren();
  for (const row of rows) {
    const item = element('div', '', 'item');
    const status = row.accepted ? 'تم قبول الدعوة' : Date.parse(row.expires_at) > Date.now() ? 'في انتظار التسجيل' : 'انتهت الدعوة';
    item.append(element('bdi', row.email), element('p', roles[row.role] + ' · ' + status));
    list.append(item);
  }
}

function labelFor(title, field, className = '') {
  const label = element('label', title, className);
  label.append(field);
  return label;
}

function renderAccounts(rows) {
  $('prev').disabled = offset === 0;
  $('next').disabled = rows.length <= 50;
  const list = $('member-list');
  list.replaceChildren();
  if (!rows.length) list.append(element('p', 'لا توجد حسابات مطابقة.'));
  for (const row of rows.slice(0, 50)) {
    const item = element('article', '', 'member item');
    const heading = element('div', '', 'item-head');
    heading.append(element('bdi', row.email || 'بدون بريد'), element('small',
      [roles[row.role], row.suspended ? 'موقوف' : row.device_active ? 'الجهاز مفعّل' : 'الجهاز غير مفعّل',
        row.verified ? 'بريد مؤكّد' : 'بريد غير مؤكّد'].join(' · ')));
    item.append(heading);
    if (row.role_locked) item.append(element('small', 'الدور وحالة الحساب محميان.'));
    if (!row.role_locked || row.role !== 'primary') {
      const props = element('div', '', 'row');
      const role = element('select');
      for (const [value, name] of Object.entries(roles)) {
        const option = element('option', name);
        option.value = value;
        role.append(option);
      }
      role.value = row.role;
      role.disabled = row.role_locked;
      const limit = element('input');
      limit.type = 'number';
      limit.step = '1';
      limit.min = '0';
      limit.max = '2147483647';
      limit.value = row.operation_limit;
      const suspended = element('input');
      suspended.type = 'checkbox';
      suspended.checked = row.suspended;
      suspended.disabled = row.role_locked;
      const updateLimit = () => { limit.disabled = role.value === 'primary'; };
      role.onchange = updateLimit;
      updateLimit();
      props.append(labelFor('الدور', role), labelFor('حد العمليات', limit), labelFor('إيقاف الحساب', suspended, 'check'));
      props.append(button('حفظ', event => {
        if (!limit.disabled && (!limit.value || !limit.checkValidity())) return limit.reportValidity();
        const values = {p_user: row.id, p_role: role.value, p_suspended: suspended.checked,
          p_limit: limit.disabled ? 0 : Number(limit.value)};
        change(event.currentTarget, 'حفظ الصلاحيات لحساب ' + (row.email || row.id), () => rpc('update', values));
      }));
      item.append(props);
    }
    list.append(item);
  }
}

async function load(initial = false) {
  const id = ++loadId;
  const active = session;
  loading = true;
  try {
    const access=await window.GoMemberAdmin?.checkAccess(initial);
    if(id!==loadId||(!initial&&active!==session))return;
    const data=!access||access.grade===4?await rpc('dashboard',{p_query:query,p_offset:offset}):null;
    if (id !== loadId || (!initial&&active!==session)) return;
    if(data){
      renderRequests(data);
      renderInvitations(data.invitations);
    }
    if(!access)renderAccounts(data.accounts);
    if (initial) {
      $('identity').textContent = session.user?.email || '';
      view('dashboard');
    }
    if(access&&location.hash==='#members')await window.GoMemberAdmin.showMembers();
    if(initial||!access||data)document.dispatchEvent(new CustomEvent('control-dashboard-loaded',{detail:data}));
  } finally { if (id === loadId) loading = false; }
}

function submit(formId, fn) {
  $(formId).addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitter = event.submitter || form.querySelector('button');
    if (submitter.disabled) return;
    submitter.disabled = true;
    message('');
    try { await fn(Object.fromEntries(new FormData(form)), form); }
    catch (error) { showError(error); }
    finally { submitter.disabled = false; }
  });
}

function currentAal(){
  try{const token=session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');return JSON.parse(atob(token.padEnd(Math.ceil(token.length/4)*4,'='))).aal||'aal1';}
  catch{return 'aal1';}
}
function normalizeVerificationCode(value) {
  return value.trim()
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/[\s\u200e\u200f\u061c]/g, '');
}
function authenticatorQrSource(value){
  if(typeof value!=='string')return '';
  let markup=value.trim();
  const data=markup.match(/^data:image\/svg\+xml([^,]*),([\s\S]*)$/i);
  if(data){
    try{
      markup=/;base64(?:;|$)/i.test(data[1])?atob(data[2]):
        data[2].trimStart().startsWith('<')?data[2]:decodeURIComponent(data[2]);
    }catch{return '';}
  }
  const document=new DOMParser().parseFromString(markup,'image/svg+xml');
  const svg=document.documentElement;
  if(svg.localName!=='svg'||svg.namespaceURI!=='http://www.w3.org/2000/svg'||
    document.getElementsByTagName('parsererror').length)return '';
  const width=Number(svg.getAttribute('width'));
  const height=Number(svg.getAttribute('height'));
  if(!svg.hasAttribute('viewBox')&&width>0&&height>0)svg.setAttribute('viewBox','0 0 '+width+' '+height);
  const background=document.createElementNS(svg.namespaceURI,'rect');
  background.setAttribute('width','100%');
  background.setAttribute('height','100%');
  background.setAttribute('fill','white');
  svg.prepend(background);
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
}
function otpDialog(title,{secret='',qr_code:qrCode}={},notice=''){
  const qrSource=authenticatorQrSource(qrCode);
  return new Promise(resolve=>{
    const modal=element('dialog','','item');
    const form=element('form'), actions=element('div','','cc-actions');
    const status=element('p','','cc-muted');
    status.setAttribute('role','status');
    status.textContent=notice;
    modal.append(element('h2',title));
    if(qrSource){
      const figure=element('figure','','mfa-qr');
      const image=element('img');
      image.alt='رمز QR لإعداد تطبيق المصادقة';
      image.width=192;image.height=192;
      image.src=qrSource;
      figure.append(image);
      modal.append(element('p','في Google Authenticator اضغط + ثم اختار مسح رمز QR. بعد المسح، أدخل رمز التحقق المكوّن من ٦ أرقام.'),figure);
    }
    if(secret){
      const setup=qrSource?element('details'):modal;
      if(qrSource)setup.append(element('summary','إدخال مفتاح الإعداد يدويًا'));
      else setup.append(element('p','انسخ مفتاح الإعداد إلى تطبيق المصادقة. بعد الإضافة، الصق الرمز المؤقت المكوّن من ٦ أرقام هنا.'));
      const key=element('input');
      key.type='text';key.dir='ltr';key.readOnly=true;key.value=secret;
      key.setAttribute('aria-label','مفتاح الإعداد');
      key.onclick=()=>key.select();
      setup.append(key,button('نسخ مفتاح الإعداد',async()=>{
        try{
          await navigator.clipboard.writeText(secret);
          status.textContent='تم نسخ مفتاح الإعداد.';
        }catch{
          key.focus();key.select();
          status.textContent='المفتاح محدد. استخدم أمر النسخ في جهازك.';
        }
      },'secondary'));
      if(qrSource)modal.append(setup);
    }
    const input=element('input');
    input.type='text';input.dir='ltr';input.inputMode='numeric';input.autocomplete='one-time-code';
    input.setAttribute('aria-label','رمز التحقق من ستة أرقام');
    input.placeholder='رمز التحقق من ستة أرقام';
    const codeError='أدخل الرمز المكوّن من ٦ أرقام من تطبيق المصادقة.';
    function acceptPaste(value){
      const digits=normalizeVerificationCode(value);
      if(/^\d{6}$/.test(digits)){
        input.value=digits;
        status.textContent='';
      }else status.textContent=codeError;
      input.focus();
    }
    input.addEventListener('paste',event=>{
      if(!event.clipboardData)return;
      event.preventDefault();
      acceptPaste(event.clipboardData.getData('text'));
    });
    input.addEventListener('input',()=>{status.textContent='';});
    const paste=button('لصق رمز التحقق',async()=>{
      try{acceptPaste(await navigator.clipboard.readText());}
      catch{
        input.focus();
        status.textContent='الصق الرمز في الخانة باستخدام أمر اللصق في جهازك.';
      }
    },'secondary');
    const ok=element('button','تحقق');
    const cancel=button('إلغاء',()=>modal.close(),'secondary');
    ok.type='submit';paste.type='button';cancel.type='button';
    actions.append(paste,ok,cancel);
    form.append(input,actions,status);
    form.onsubmit=event=>{
      event.preventDefault();
      const digits=normalizeVerificationCode(input.value);
      if(!/^\d{6}$/.test(digits)){status.textContent=codeError;input.focus();return;}
      resolve(digits);modal.close();
    };
    modal.append(form);
    modal.onclose=()=>{resolve(null);modal.remove();};
    document.body.append(modal);modal.showModal();input.focus();
  });
}
async function verifyFactor(factor,setup){
  const token=session.access_token;
  const path='/auth/v1/factors/'+encodeURIComponent(factor);
  let notice='';
  for(;;){
    const code=await otpDialog('التحقق بخطوتين',setup,notice);
    if(!code)throw new Error('تم إلغاء التحقق.');
    const challenge=await request(path+'/challenge',{token,body:{}});
    let result;
    try{
      result=await request(path+'/verify',{token,body:{challenge_id:challenge.id,code}});
    }catch(error){
      if(error.code!=='mfa_verification_failed'&&error.code!=='mfa_challenge_expired'&&error.message!=='Invalid TOTP code entered')throw error;
      notice='الرمز غير صحيح أو انتهت مدته. أدخل الرمز الحالي من نفس الحساب في تطبيق المصادقة.';
      continue;
    }
    if(!result?.access_token)throw new Error('تعذر تأكيد الرمز.');
    session={...session,...result,user:result.user||session.user};
    return;
  }
}
async function ensureAdminMfa(){
  if(currentAal()==='aal2')return;
  const u=await request('/auth/v1/user',{token:session.access_token,method:'GET'});
  const factor=(u?.factors||[]).find(f=>f.status==='verified'&&f.factor_type==='totp');
  if(factor)await verifyFactor(factor.id);
}
async function enrollAdminMfa(){
 const token=session.access_token;
 const u=await request('/auth/v1/user',{token,method:'GET'});
 const factors=(u?.factors||[]).filter(f=>f.factor_type==='totp');
 if(factors.some(f=>f.status==='verified'))throw new Error('التحقق بخطوتين مفعّل بالفعل.');
 const name='GO~FREE Control Center';
 for(const pending of factors.filter(f=>f.status==='unverified'&&f.friendly_name===name)){
   await request('/auth/v1/factors/'+encodeURIComponent(pending.id),{token,method:'DELETE'});
 }
 const factor=await request('/auth/v1/factors',{token,body:{factor_type:'totp',friendly_name:name}});
 if(!factor?.id||!factor.totp?.secret)throw new Error('تعذر إعداد تطبيق المصادقة.');
 await verifyFactor(factor.id,factor.totp);
 message('تم تفعيل التحقق بخطوتين.');
}
const loginPassword = $('login-password');
const toggleLoginPassword = $('toggle-login-password');
function setLoginPasswordVisible(visible) {
  if (!loginPassword || !toggleLoginPassword) return;
  loginPassword.type = visible ? 'text' : 'password';
  toggleLoginPassword.textContent = visible ? 'إخفاء' : 'إظهار';
}
if (loginPassword && toggleLoginPassword) {
  toggleLoginPassword.hidden = false;
  toggleLoginPassword.onclick = () => setLoginPasswordVisible(loginPassword.type === 'password');
  $('login-form').addEventListener('reset', () => setLoginPasswordVisible(false));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setLoginPasswordVisible(false);
  });
}
submit('login-form', async ({email, password}, form) => {
  setLoginPasswordVisible(false);
  session = await request('/auth/v1/token?grant_type=password', {body: {email: email.trim().toLowerCase(), password}});
  try { await ensureAdminMfa(); await load(true); }
  catch (error) { session = null; throw error; }
  finally { form.elements.password.value = ''; }
});

const registration = location.hostname === 'appassets.androidplatform.net'
  ? new URL('https://ggoalstudio.github.io/gofree-admin/') : new URL(location.pathname, location.origin);
registration.searchParams.set('register', '1');
$('register-link').value = registration.href;
const temporaryLink = new URL(registration);
temporaryLink.searchParams.set('temporary', '1');
const passwordReturn = new URL(registration);
passwordReturn.searchParams.set('setup', '1');
const codeFor = raw => raw.trim().toUpperCase();
const validCode = code => /^[A-F0-9]{8}(?:-[A-F0-9]{8}){3}$/.test(code);
const inviteCheck = (email, code) => request('/rest/v1/rpc/go_web_temporary_invite_available',
  {body: {p_email: email, p_code: code}});
let setupSession;

function invitationPhone(value) {
  let phone = value.trim().replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[\s()-]/g, '');
  if (phone.startsWith('00')) phone = '+' + phone.slice(2);
  if (/^01[0125][0-9]{8}$/.test(phone)) phone = '+20' + phone.slice(1);
  if (!/^\+[1-9][0-9]{6,14}$/.test(phone)) throw new Error('invalid_invite_phone');
  return phone;
}

function confirmInvitationPhone(token, phone, code, finish) {
  return request('/rest/v1/rpc/go_web_confirm_invite_phone', {
    token, body: {p_phone: phone, p_code: code, p_finish: finish},
  });
}

function finishInvitation(token, form) {
  setupSession = undefined;
  form.reset();
  request('/auth/v1/logout?scope=local', {token}).catch(() => {});
  showActivationComplete();
}

submit('confirm-phone-form', async ({phone}, form) => {
  if (!setupSession) return message('افتح أحدث رابط تأكيد البريد لإكمال التسجيل.', true);
  const {token} = setupSession;
  await confirmInvitationPhone(token, invitationPhone(phone), null, true);
  finishInvitation(token, form);
});

function makeTemporaryCode() {
  const values = crypto.getRandomValues(new Uint32Array(4));
  return [...values].map(word => word.toString(16).padStart(8, '0')).join('-').toUpperCase();
}

function clearTemporaryResult() {
  $('temporary-code').value = '';
  $('temporary-result').hidden = true;
}

submit('register-form', async ({email, password}, form) => {
  await request('/auth/v1/signup?redirect_to=' + encodeURIComponent(registration.href), {body: {email: email.trim().toLowerCase(), password}});
  form.reset();
  message('راجع بريدك وافتح رابط التأكيد لإكمال التسجيل.');
});

submit('temporary-form', async ({email, code}, form) => {
  const address = email.trim().toLowerCase();
  const temporary = codeFor(code);
  if (!validCode(temporary) || !await inviteCheck(address, temporary)) throw new Error('invalid_temporary_code');
  await request('/auth/v1/otp?redirect_to=' + encodeURIComponent(passwordReturn.href),
    {body: {email: address, create_user: true}});
  form.reset();
  message('افتح رسالة تأكيد البريد. الرابط هيفتح لك صفحة اختيار كلمة مرورك الشخصية.');
});

submit('finish-form', async ({code, password, confirmation, phone}, form) => {
  if (!setupSession) return message('افتح أحدث رابط تأكيد البريد لإكمال التسجيل.', true);
  if (password !== confirmation) return message('كلمتا المرور مختلفتان.', true);
  const temporary = codeFor(code);
  if (!validCode(temporary) || !await inviteCheck(setupSession.email, temporary)) throw new Error('invalid_temporary_code');
  if (codeFor(password) === temporary) return message('اختر كلمة مرور شخصية مختلفة عن المؤقتة.', true);
  const {token, requiresPhone} = setupSession;
  const number = requiresPhone ? invitationPhone(phone) : null;
  if (requiresPhone) await confirmInvitationPhone(token, number, temporary, false);
  await request('/auth/v1/user', {method: 'PUT', token, body: {password}});
  if (requiresPhone) await confirmInvitationPhone(token, number, temporary, true);
  else await request('/rest/v1/rpc/go_web_complete_temporary_invite', {token, body: {p_code: temporary}});
  finishInvitation(token, form);
});

submit('invite-form', async ({email, role, method, phone}, form) => {
  const number = invitationPhone(phone);
  if (!await confirmChange('حفظ دعوة لـ ' + email + ' بدور ' + roles[role])) return;
  clearTemporaryResult();
  const code = method === 'temporary' ? makeTemporaryCode() : null;
  await rpc('invite_phone', {p_email: email.trim(), p_role: role, p_phone: number, p_code: code});
  if (code) {
    $('temporary-code').value = code;
    $('temporary-result').hidden = false;
    message('تم حفظ الدعوة المؤقتة. انسخها الآن لمشاركتها مع المدعو.');
  } else {
    message('تم حفظ الدعوة. انسخ رابط التسجيل وشاركه مع الشخص المدعو.');
  }
  form.reset();
  await load();
});
$('copy-temporary').onclick = async () => {
  try {
    await navigator.clipboard.writeText(temporaryLink.href + '\n' + $('temporary-code').value);
    message('تم نسخ الرابط وكلمة المرور المؤقتة.');
  } catch {
    $('temporary-code').select();
    message('انسخ كلمة المرور من الحقل.');
  }
};
async function loadMembers(){
  if(window.GoMemberAdmin?.grade)return window.GoMemberAdmin.showMembers();
  return load();
}
submit('search-form', async ({query: text}) => { query = text.trim(); offset = 0; await loadMembers(); });
$('refresh').onclick = () => load().catch(showError);
$('prev').onclick = () => { if (!loading) { offset = Math.max(0, offset - 50); loadMembers().catch(showError); } };
$('next').onclick = () => { if (!loading) { offset += 50; loadMembers().catch(showError); } };
$('copy-link').onclick = async () => {
  try { await navigator.clipboard.writeText(registration.href); message('تم نسخ الرابط.'); }
  catch { $('register-link').select(); message('حدّد الرابط وانسخه من الحقل.'); }
};
$('signout').onclick = async () => {
  const token = session?.access_token;
  session = null;
  clearTemporaryResult();
  query = '';
  offset = 0;
  for (const id of ['member-list', 'request-list', 'invitation-list', 'identity']) $(id).replaceChildren();
  view('login');
  message('');
  if (token) await request('/auth/v1/logout?scope=local', {token}).catch(() => {});
};
$('show-register').onclick = () => { message(''); view('register'); };
$('show-login').onclick = () => { message(''); view('login'); };

$('show-temporary').onclick = () => { message(''); view('temporary'); };
$('temporary-back').onclick = () => { message(''); view('register'); };

function showActivationComplete() {
  const url = new URL(location.href);
  url.search = '?activated=1';
  url.hash = '';
  history.replaceState(null, '', url.pathname + url.search);
  message('');
  view('activated');
}

async function handleAuthReturn() {
  const params = new URLSearchParams(location.search);
  const authReturn = new URLSearchParams(location.hash.slice(1));
  if (authReturn.has('access_token') || authReturn.has('error')) {
    history.replaceState(null, '', location.pathname + location.search);
  }
  if (params.has('activated')) { showActivationComplete(); return; }
  if (params.has('temporary')) view('temporary');
  else if (params.has('register')) view('register');
  if (authReturn.has('error')) {
    message('تعذّر تأكيد البريد. افتح أحدث رسالة.', true);
    return;
  }
  const token = authReturn.get('access_token');
  const temporary = params.has('setup');
  if (temporary && !token) {
    view('temporary');
    message('أدخل بريدك وكلمة المرور المؤقتة لإرسال رابط تأكيد جديد.', true);
    return;
  }
  if (!token) return;
  view(temporary ? 'temporary' : 'register');
  setupSession = {token};
  const identity = await request('/auth/v1/user', {method: 'GET', token});
  if (!identity?.email || !identity.email_confirmed_at) throw new Error('verified_email_required');
  const requiresPhone = await request('/rest/v1/rpc/go_web_my_invite_phone', {token}).catch(error => {
    if (error.code === 'PGRST202') return false;
    throw error;
  });
  setupSession = {token, email: identity.email, requiresPhone};
  if (temporary) {
    $('finish-email').textContent = identity.email;
    $('finish-phone').hidden = !requiresPhone;
    $('finish-form').elements.phone.required = requiresPhone;
    view('finish');
  } else if (requiresPhone) {
    view('confirm-phone');
  } else {
    finishInvitation(token, $('register-form'));
  }
}
handleAuthReturn().catch(showError);
