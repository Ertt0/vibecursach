// ========================================
// Логика страницы входа преподавателя
// ========================================

import { app } from './app.js';
import { api } from './api.js';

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
    result: document.getElementById('loginResult'),
    resultTitle: document.getElementById('loginResultTitle'),
    resultMessage: document.getElementById('loginResultMessage'),
    resultClose: document.getElementById('loginResultClose'),
  };
}

function initEventListeners() {
  if (!els.form) return;
  if (!els.resultClose) return;

  els.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();
    app.hideError();

    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value.trim();

    let hasError = false;
    if (!email) { showFieldError(els.emailGroup, els.emailError, 'Введите электронную почту'); hasError = true; }
    if (!password) { showFieldError(els.passwordGroup, els.passwordError, 'Введите пароль'); hasError = true; }
    if (hasError) return;

    app.setLoading(true);
    els.submitBtn.disabled = true;

    try {
      const response = await api.loginTeacher({ email, password });
      els.form.style.display = 'none';
      els.result.style.display = 'block';
      els.resultTitle.textContent = 'Вход выполнен';
      els.resultMessage.textContent = 'Вы успешно вошли в кабинет преподавателя.';
      app.hideError();

      // Перенаправление в кабинет преподавателя
      setTimeout(() => {
        window.location.hash = '/cabinet';
      }, 1500);
    } catch (err) {
      if (err && err.code) {
        app.showError(err.message, err.code);
      } else {
        app.showError('Не удалось выполнить вход. Попробуйте ещё раз.', 'UNKNOWN_ERROR');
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
