// ========================================
// Логика страницы входа преподавателя
// ========================================

import { app } from './app.js?v=auth-3';
import { api } from './api.js?v=auth-3';

let els = {};

function initElements() {
  els = {
    loader: document.getElementById('loginLoader'),
    error: document.getElementById('loginError'),
    form: document.getElementById('loginForm'),
    submitBtn: document.getElementById('loginSubmitBtn'),
    emailGroup: document.getElementById('emailGroup'),
    emailError: document.getElementById('loginEmailError'),
    passwordGroup: document.getElementById('passwordGroup'),
    passwordError: document.getElementById('loginPasswordError'),
  };
}

function initEventListeners() {
  if (!els.form) return;

  els.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();
    app.hideError();

    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;

    let hasError = false;
    if (!email) { showFieldError(els.emailGroup, els.emailError, 'Введите электронную почту'); hasError = true; }
    if (!password) { showFieldError(els.passwordGroup, els.passwordError, 'Введите пароль'); hasError = true; }
    if (hasError) return;

    app.setLoading(true);
    els.submitBtn.disabled = true;

    try {
      await api.loginTeacher({ email, password });
      app.hideError();
      window.location.hash = '/cabinet';
    } catch (err) {
      if (err && err.status === 401) {
        app.showError('Неверная почта или пароль. Проверьте данные и попробуйте ещё раз.');
      } else if (err && err.code) {
        app.showError(err.message, err.code);
      } else {
        app.showError('Не удалось выполнить вход. Попробуйте ещё раз.', 'UNKNOWN_ERROR');
      }
    } finally {
      app.setLoading(false);
      els.submitBtn.disabled = false;
    }
  });
}

function clearErrors() {
  [els.emailGroup, els.passwordGroup].forEach((g) => g.classList.remove('form-group--error'));
}

function showFieldError(groupEl, errorEl, message) {
  groupEl.classList.add('form-group--error');
  errorEl.textContent = message;
}

export const login = {
  render() {
    initElements();
    initEventListeners();
  },
};

app.pages.login = login;
