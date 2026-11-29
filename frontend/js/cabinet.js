// ========================================
// Логика главной страницы кабинета преподавателя
// ========================================

import { app } from './app.js';
import { api, isAuthenticated } from './api.js';

let els = {};

function initElements() {
  els = {
    loader: document.getElementById('cabinetLoader'),
    error: document.getElementById('cabinetError'),
    content: document.getElementById('cabinetContent'),
    name: document.getElementById('cabinetName'),
    profileName: document.getElementById('cabinetProfileName'),
    email: document.getElementById('cabinetEmail'),
    publicLink: document.getElementById('cabinetPublicLink'),
    copyBtn: document.getElementById('cabinetCopyBtn'),
    logoutBtn: document.getElementById('cabinetLogoutBtn'),
  };
}

function initEventListeners() {
  if (!els.copyBtn) return;
  if (!els.logoutBtn) return;

  els.copyBtn.addEventListener('click', () => {
    const url = els.publicLink.value;
    if (!url) return;
    navigator.clipboard.writeText(url).then(() => {
      const originalText = els.copyBtn.textContent;
      els.copyBtn.textContent = 'Скопировано!';
      setTimeout(() => {
        els.copyBtn.textContent = originalText;
      }, 1500);
    });
  });

  els.logoutBtn.addEventListener('click', () => {
    api.logout();
    window.location.hash = '/login';
  });
}

function renderProfile(profile) {
  const fullName = profile.first_name + ' ' + profile.last_name;
  els.name.textContent = fullName;
  els.profileName.textContent = fullName;
  els.email.textContent = profile.email;

  const publicLink = window.location.origin + window.location.pathname + '#/teacher/' + profile.public_slug;
  els.publicLink.value = publicLink;
}

export const cabinet = {
  async render() {
    if (!isAuthenticated()) {
      app.hideError();
      window.location.hash = '/login';
      return;
    }

    initElements();
    initEventListeners();

    els.loader.style.display = 'flex';
    els.content.style.display = 'none';
    app.hideError();

    try {
      const profile = await api.getTeacherProfile();
      renderProfile(profile);
      els.loader.style.display = 'none';
      els.content.style.display = 'block';
    } catch (err) {
      els.loader.style.display = 'none';
      if (err && err.code) {
        if (err.code === 'UNAUTHORIZED') {
          app.hideError();
          window.location.hash = '/login';
          return;
        }
        app.showError(err.message, err.code);
      } else {
        app.showError('Не удалось загрузить профиль преподавателя.', 'UNKNOWN_ERROR');
      }
    }
  },
};

app.pages.cabinet = cabinet;
