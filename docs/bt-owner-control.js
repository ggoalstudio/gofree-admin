'use strict';

if (location.hostname === 'appassets.androidplatform.net') {
  document.documentElement.classList.add('control-app');
  document.title = 'BT-System | GO~FREE Control';
  $('brand').textContent = 'G~F»Control';
  $('show-register').textContent = 'افتح صفحة تسجيل المدعوين';
  $('show-register').onclick = () => { location.href = registration.href; };
}

if (window.ControlBridge && location.hostname === 'appassets.androidplatform.net') {
  const bridge = window.ControlBridge;
  const calls = new Map();
  let nextCall = 1;
  let enrolled = false;
  function native(action, token, values = {}) {
    return new Promise((resolve, reject) => {
      const id = nextCall++;
      const timer = setTimeout(() => {
        calls.delete(id);
        reject(new Error('unavailable'));
      }, 45000);
      calls.set(id, {resolve, reject, timer});
      bridge.postMessage(JSON.stringify({id, action, token, ...values}));
    });
  }
  bridge.onmessage = event => {
    const {id, value, error} = JSON.parse(event.data);
    const call = calls.get(id);
    if (!call) return;
    clearTimeout(call.timer);
    calls.delete(id);
    if (error) call.reject(new Error(error));
    else call.resolve(value);
  };

  const fingerprint = $('unlock-fingerprint');
  const setting = $('fingerprint-setting');

  async function refreshFingerprint() {
    const status = await native('status');
    enrolled = status === 'enrolled';
    fingerprint.hidden = !enrolled;
    setting.hidden = status === 'unavailable';
    setting.textContent = enrolled ? window.btLabel("إلغاء الدخول بالبصمة") : window.btLabel("تفعيل الدخول بالبصمة");
  }

  function biometricError(error) {
    if (error.message === 'cancelled') return;
    if (error.message === 'reset') message(window.btLabel("ادخل بكلمة المرور ثم فعّل البصمة مرة أخرى."), true);
    else if (error.message === 'unavailable') message(window.btLabel("البصمة غير متاحة حاليًا على هذا الهاتف."), true);
    else showError(error);
  }

  setting.onclick = async () => {
    if (!session?.refresh_token) return;
    setting.disabled = true;
    try {
      if (enrolled) {
        await native('clear');
        message(window.btLabel("تم إلغاء الدخول بالبصمة."));
      } else {
        await native('enable', session.refresh_token);
        message(window.btLabel("تم تفعيل الدخول بالبصمة على هذا الهاتف."));
      }
    } catch (error) { biometricError(error); }
    finally { setting.disabled = false; await refreshFingerprint().catch(() => {}); }
  };

  fingerprint.onclick = async () => {
    if (fingerprint.disabled || session) return;
    fingerprint.disabled = true;
    $('login-form').querySelector('button').disabled = true;
    message('');
    try {
      const refresh = await native('unlock');
      session = await request('/auth/v1/token?grant_type=refresh_token', {body: {refresh_token: refresh}});
      try { await native('rotate', session.refresh_token); }
      catch { await native('clear').catch(() => {}); }
      await ensureAdminMfa();
      await load(true);
    } catch (error) {
      session = null;
      await native('discard').catch(() => {});
      if ([400, 401].includes(error.status) || error.message === 'primary_owner_required') {
        await native('clear').catch(() => {});
        message(window.btLabel("انتهت صلاحية الدخول بالبصمة. سجّل الدخول بكلمة المرور."), true);
      } else biometricError(error);
    } finally {
      fingerprint.disabled = false;
      $('login-form').querySelector('button').disabled = false;
      await refreshFingerprint().catch(() => {});
    }
  };

  let lastPending;
  let polling = false;
  function showPending(data) {
    const ids = [...data.device_requests.map(row => 'd:' + row.id),
      ...data.access_requests.map(row => 'a:' + row.id)].sort();
    const fingerprint = ids.join(',');
    if (fingerprint === lastPending) return;
    lastPending = fingerprint;
    native('pendingRequests', undefined, {count: ids.length}).catch(() => {});
  }

  document.addEventListener('control-dashboard-loaded', event => {
    native('notificationPermission').catch(() => {});
    showPending(event.detail);
  });
  async function checkRequests() {
    if (!session || document.hidden || polling) return;
    const active = session;
    polling = true;
    try {
      const data = await rpc('dashboard', {});
      if (session === active && !document.hidden) showPending(data);
    } catch { /* The next visible poll or a manual refresh can recover. */ }
    finally { polling = false; }
  }
  window.controlRefreshRequests = () => { if (session) load().catch(showError); };
  document.addEventListener('visibilitychange', checkRequests);
  setInterval(checkRequests, 45000);

  const signOut = $('signout').onclick;
  $('signout').onclick = async () => {
    await native('clear').catch(() => {});
    await signOut();
    lastPending = undefined;
    await native('pendingRequests', undefined, {count: 0}).catch(() => {});
    await refreshFingerprint().catch(() => {});
  };
  $('copy-link').onclick = async () => {
    try { await native('copyRegistration'); message(window.btLabel("تم نسخ الرابط.")); }
    catch { $('register-link').select(); message(window.btLabel("حدّد الرابط وانسخه من الحقل.")); }
  };
  refreshFingerprint().catch(() => {});
}
