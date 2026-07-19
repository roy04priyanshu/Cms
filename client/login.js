// NHPC CMS — Login Page Controller

document.addEventListener('DOMContentLoaded', () => {
  // If already authenticated, skip login
  if (getStoredToken()) {
    window.location.replace('index.html');
    return;
  }

  const form = document.getElementById('login-form');
  const usernameInput = document.getElementById('login-username');
  const passwordInput = document.getElementById('login-password');
  const toggleBtn = document.getElementById('toggle-password');
  const iconShow = document.getElementById('icon-eye-show');
  const iconHide = document.getElementById('icon-eye-hide');
  const loginBtn = document.getElementById('login-btn');
  const loginBtnText = document.getElementById('login-btn-text');
  const loginSpinner = document.getElementById('login-spinner');
  const errorBox = document.getElementById('login-error');
  const errorText = document.getElementById('login-error-text');

  // ── Password show/hide toggle ──────────────────────────────
  toggleBtn.addEventListener('click', () => {
    const isPassword = passwordInput.type === 'password';
    passwordInput.type = isPassword ? 'text' : 'password';
    iconShow.style.display = isPassword ? 'none' : 'block';
    iconHide.style.display = isPassword ? 'block' : 'none';
    toggleBtn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
  });

  // ── Clear inline errors on input ──────────────────────────
  usernameInput.addEventListener('input', () => clearFieldError('err-username'));
  passwordInput.addEventListener('input', () => clearFieldError('err-password'));

  // ── Form submission ────────────────────────────────────────
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();

    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    // Client-side validation
    let valid = true;
    if (!username) {
      showFieldError('err-username', 'Username is required.');
      valid = false;
    }
    if (!password) {
      showFieldError('err-password', 'Password is required.');
      valid = false;
    }
    if (!valid) return;

    // Show loading state
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      const data = await res.json();

      if (!res.ok) {
        showError(data.error || 'Login failed. Please try again.');
        return;
      }

      // Persist token based on "Remember me"
      const remember = document.getElementById('remember-me').checked;
      storeToken(data.token, remember);
      storeUser(data.user, remember);

      // Redirect to main app
      window.location.replace('index.html');

    } catch (err) {
      showError('Unable to connect to the server. Please try again.');
    } finally {
      setLoading(false);
    }
  });

  // ── Helpers ────────────────────────────────────────────────
  function setLoading(loading) {
    loginBtn.disabled = loading;
    loginBtnText.textContent = loading ? 'Signing in…' : 'Sign In';
    loginSpinner.style.display = loading ? 'inline-block' : 'none';
  }

  function showError(msg) {
    errorText.textContent = msg;
    errorBox.style.display = 'flex';
  }

  function hideError() {
    errorBox.style.display = 'none';
    errorText.textContent = '';
  }

  function showFieldError(id, msg) {
    const el = document.getElementById(id);
    if (el) el.textContent = msg;
  }

  function clearFieldError(id) {
    const el = document.getElementById(id);
    if (el) el.textContent = '';
  }
});

// ── Token storage helpers (shared with app.js via window) ────
function storeToken(token, remember) {
  if (remember) {
    localStorage.setItem('cms_token', token);
  } else {
    sessionStorage.setItem('cms_token', token);
  }
}

function storeUser(user, remember) {
  const serialised = JSON.stringify(user);
  if (remember) {
    localStorage.setItem('cms_user', serialised);
  } else {
    sessionStorage.setItem('cms_user', serialised);
  }
}

function getStoredToken() {
  return localStorage.getItem('cms_token') || sessionStorage.getItem('cms_token');
}
