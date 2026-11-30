/* LifePilot — sign in / sign up (accounts live on the LifePilot server) */
(function () {
  document.querySelectorAll('[data-icon]').forEach(function (el) {
    el.innerHTML = ic(el.dataset.icon, Number(el.dataset.size) || 18);
  });

  var form = document.getElementById('authForm');
  var nameField = document.getElementById('nameField');
  var nameInput = document.getElementById('authName');
  var emailInput = document.getElementById('authEmail');
  var passwordInput = document.getElementById('authPassword');
  var submit = document.getElementById('authSubmit');
  var errorBox = document.getElementById('authError');
  var title = document.getElementById('authTitle');
  var sub = document.getElementById('authSub');
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.auth-tabs button'));
  var mode = 'login';

  Store.init().then(function (existing) {
    if (existing) location.replace('app.html');
  }).catch(function (err) {
    showError(err.message || 'Could not reach the LifePilot server. Check your connection and try again.');
  });

  function setMode(next) {
    mode = next;
    tabs.forEach(function (t) { t.classList.toggle('active', t.dataset.tab === next); });
    var signup = next === 'signup';
    nameField.style.display = signup ? 'block' : 'none';
    nameInput.required = signup;
    title.textContent = signup ? 'Create your space' : 'Welcome back';
    sub.textContent = signup
      ? 'One account for your documents, deadlines, bills and reminders.'
      : 'Log in to pick up where your responsibilities left off.';
    submit.textContent = signup ? 'Create account' : 'Log in';
    passwordInput.setAttribute('autocomplete', signup ? 'new-password' : 'current-password');
    showError('');
  }

  function showError(message) {
    if (!message) { errorBox.style.display = 'none'; errorBox.textContent = ''; return; }
    errorBox.style.display = 'flex';
    errorBox.innerHTML = '<span style="flex:none;margin-top:1px">' + ic('alert', 15) + '</span><span>' + Utils.esc(message) + '</span>';
    errorBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  tabs.forEach(function (t) {
    t.addEventListener('click', function () { setMode(t.dataset.tab); });
  });

  document.getElementById('pwToggle').addEventListener('click', function () {
    var showing = passwordInput.type === 'text';
    passwordInput.type = showing ? 'password' : 'text';
    this.innerHTML = ic(showing ? 'eye' : 'eyeOff', 16);
    this.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    showError('');
    var name = nameInput.value.trim();
    var email = emailInput.value.trim();
    var password = passwordInput.value;

    if (mode === 'signup' && name.length < 2) { showError('Please enter your full name.'); nameInput.focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { showError('Please enter a valid email address.'); emailInput.focus(); return; }
    if (password.length < 6) { showError('Password must be at least 6 characters.'); passwordInput.focus(); return; }

    submit.disabled = true;
    submit.textContent = mode === 'signup' ? 'Creating your space…' : 'Logging in…';
    try {
      if (mode === 'signup') await Store.signup({ name: name, email: email, password: password });
      else await Store.login({ email: email, password: password });
      location.href = 'app.html';
    } catch (err) {
      showError(err.message || 'Something went wrong. Please try again.');
      submit.disabled = false;
      submit.textContent = mode === 'signup' ? 'Create account' : 'Log in';
    }
  });

  var demoBtn = document.getElementById('demoBtn');
  async function startDemo() {
    demoBtn.disabled = true;
    demoBtn.textContent = 'Preparing your demo…';
    try {
      await Store.loginDemo();
      location.href = 'app.html';
    } catch (err) {
      showError(err.message || 'The demo could not be started. Please try again in a moment.');
      demoBtn.disabled = false;
      demoBtn.textContent = 'Explore the live demo with sample data';
    }
  }
  demoBtn.addEventListener('click', startDemo);

  var params = new URLSearchParams(location.search);
  if (params.get('demo') === '1') {
    startDemo();
  } else if (params.get('mode') === 'signup') {
    setMode('signup');
    nameInput.focus();
  } else {
    emailInput.focus();
  }
})();
