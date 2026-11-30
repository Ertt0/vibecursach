// ========================================
// Логика страницы регистрации преподавателя
// ========================================

import { app } from './app.js?v=cabinet-2';
import { api } from './api.js?v=cabinet-2';

let els = {};

function initElements() {
  els = {
    loader: document.getElementById('registerLoader'),
    error: document.getElementById('registerError'),
    form: document.getElementById('registerForm'),
    submitBtn: document.getElementById('registerSubmitBtn'),
    firstNameGroup: document.getElementById('regFirstNameGroup'),
    firstNameError: document.getElementById('regFirstNameError'),
    lastNameGroup: document.getElementById('regLastNameGroup'),
    lastNameError: document.getElementById('regLastNameError'),
    emailGroup: document.getElementById('regEmailGroup'),
    emailError: document.getElementById('regEmailError'),
    passwordGroup: document.getElementById('regPasswordGroup'),
    passwordError: document.getElementById('regPasswordError'),
    slugGroup: document.getElementById('regSlugGroup'),
    slugError: document.getElementById('regSlugError'),
    timezoneGroup: document.getElementById('regTimezoneGroup'),
    timezoneError: document.getElementById('regTimezoneError'),
    result: document.getElementById('registerResult'),
    resultTitle: document.getElementById('registerResultTitle'),
    resultMessage: document.getElementById('registerResultMessage'),
    resultClose: document.getElementById('registerResultClose'),
  };
}

function initEventListeners() {
  if (!els.form) return;
  if (!els.resultClose) return;

  els.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();
    app.hideError();

    const payload = {
      first_name: document.getElementById('regFirstName').value.trim(),
      last_name: document.getElementById('regLastName').value.trim(),
      email: document.getElementById('regEmail').value.trim(),
      password: document.getElementById('regPassword').value.trim(),
      public_slug: document.getElementById('regPublicSlug').value.trim(),
      timezone: document.getElementById('regTimezone').value.trim(),
    };

    let hasError = false;
    if (!payload.first_name) { showFieldError(els.firstNameGroup, els.firstNameError, 'Введите имя'); hasError = true; }
    if (!payload.last_name) { showFieldError(els.lastNameGroup, els.lastNameError, 'Введите фамилию'); hasError = true; }
    if (!payload.email) { showFieldError(els.emailGroup, els.emailError, 'Введите электронную почту'); hasError = true; }
    if (!payload.password) { showFieldError(els.passwordGroup, els.passwordError, 'Введите пароль'); hasError = true; }
    if (!payload.public_slug) { showFieldError(els.slugGroup, els.slugError, 'Введите публичную ссылку'); hasError = true; }
    if (!payload.timezone) { showFieldError(els.timezoneGroup, els.timezoneError, 'Введите часовой пояс'); hasError = true; }
    if (hasError) return;

    app.setLoading(true);
    els.submitBtn.disabled = true;

    try {
      await api.registerTeacher(payload);
      els.form.style.display = 'none';
      els.result.style.display = 'block';
      els.resultTitle.textContent = 'Регистрация завершена';
      els.resultMessage.textContent = 'Аккаунт создан. Теперь вы можете войти.';
      app.hideError();
    } catch (err) {
      if (err && err.code) {
        app.showError(err.message, err.code);
      } else {
        app.showError('Не удалось зарегистрироваться. Попробуйте ещё раз.', 'UNKNOWN_ERROR');
      }
    } finally {
      app.setLoading(false);
      els.submitBtn.disabled = false;
    }
  });

  els.resultClose.addEventListener('click', () => {
    els.result.style.display = 'none';
  });
}

function clearErrors() {
  [els.firstNameGroup, els.lastNameGroup, els.emailGroup, els.passwordGroup, els.slugGroup, els.timezoneGroup].forEach((g) => g.classList.remove('form-group--error'));
}

function showFieldError(groupEl, errorEl, message) {
  groupEl.classList.add('form-group--error');
  errorEl.textContent = message;
}

export const register = {
  render() {
    initElements();
    initEventListeners();
  },
};

app.pages.register = register;
