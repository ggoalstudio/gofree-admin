(() => {
  const selector = 'input[type="password"]';
  const eye = '<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.6"/>';
  function update(input, visible) {
    const button = input.nextElementSibling;
    const ar = document.documentElement.lang.startsWith('ar');
    const label = visible ? (ar ? 'إخفاء كلمة السر' : 'Hide password') : (ar ? 'إظهار كلمة السر' : 'Show password');
    input.type = visible ? 'text' : 'password';
    button.innerHTML = eye + (visible ? '<path d="m4 4 16 16"/>' : '') + '</svg>';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(visible));
  }
  function enhance(input) {
    if (input.closest('.bt-password-field')) return;
    const row = document.createElement('span');
    const button = document.createElement('button');
    row.className = 'bt-password-field';
    button.className = 'bt-password-eye';
    button.type = 'button';
    input.before(row);
    row.append(input, button);
    update(input, false);
    button.addEventListener('click', () => update(input, input.type === 'password'));
  }
  function scan(root) {
    if (root.matches?.(selector)) enhance(root);
    root.querySelectorAll?.(selector).forEach(enhance);
  }
  scan(document);
  new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) scan(node);
  }).observe(document.body, {childList: true, subtree: true});
  function hide(root) {
    root.querySelectorAll('.bt-password-field > input[type="text"]').forEach(input => update(input, false));
  }
  document.addEventListener('submit', event => hide(event.target), true);
  document.addEventListener('reset', event => hide(event.target), true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(document); });
  new MutationObserver(() => {
    document.querySelectorAll('.bt-password-field > input').forEach(input => update(input, input.type === 'text'));
  }).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
})();
