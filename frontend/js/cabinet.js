// ========================================
// Логика главной страницы кабинета преподавателя
// ========================================

import { app } from './app.js?v=cabinet-2';
import { api, isAuthenticated } from './api.js?v=cabinet-2';
import { teacherUrl, copyText } from './cabinet-ui.js?v=cabinet-2';

let els = {};

function initElements() {
  els = {
    loader: document.getElementById('cabinetLoader'),
    error: document.getElementById('cabinetError'),
    content: document.getElementById('cabinetContent'),
    name: document.getElementById('cabinetName'),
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
    copyText(els.copyBtn, url);
  });

  els.logoutBtn.addEventListener('click', () => {
    api.logout();
    window.location.hash = '/login';
  });
}

function renderProfile(profile) {
  els.name.textContent = profile.first_name + ' ' + profile.last_name;
  els.email.textContent = profile.email;

  const publicLink = teacherUrl(profile.public_slug);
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
    const root = document.getElementById('page-cabinet');
    initEventListeners();

    els.loader.style.display = 'flex';
    els.content.style.display = 'none';
    app.hideError();

    try {
      const profile = await api.getTeacherProfile();
      if (!root.isConnected) return;
      renderProfile(profile);
      els.loader.style.display = 'none';
      els.content.style.display = 'block';
    } catch (err) {
      if (!root.isConnected) return;
      els.loader.style.display = 'none';
      if (err && err.code) {
        if (err.status === 401) {
          api.logout();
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
