// ========================================
// Инициализация приложения и роутер
// ========================================

import { api } from './api.js';

const appEl = document.getElementById('app');
const navLogin = document.getElementById('navLogin');

// Страницы (подключаются динамически)
const pages = {};

// Состояние приложения
const state = {
  currentPage: '',
  teacher: null,
  slots: [],
  booking: null,
  error: null,
  loading: false,
};

// Загрузить HTML страницы и вставить в основную область
async function loadPageHTML(pageName) {
  try {
    const response = await fetch('./pages/' + pageName + '.html');
    if (!response.ok) throw new Error('Страница не найдена');
    const html = await response.text();
    appEl.innerHTML = html;
  } catch (err) {
    appEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__title">Ошибка загрузки страницы</div>
        <p>Не удалось загрузить раздел.</p>
        <a href="#/" class="header__nav-link">На главную</a>
      </div>
    `;
    return false;
  }
  return true;
}

// Рендерить страницу по пути
async function renderPage(path) {
  // Убираем активный класс у всех страниц
  document.querySelectorAll('.page').forEach((page) => {
    page.classList.remove('page--active');
  });

  // Поддерживаемые маршруты публичной части
  if (path === '/' || path.startsWith('/teacher/')) {
    const slug = path.split('/teacher/')[1] || '';
    state.currentPage = 'teacher';
    const ok = await loadPageHTML('teacher');
    if (!ok) return;
    document.getElementById('page-teacher').classList.add('page--active');
    pages.teacher.render(slug);
    return;
  }

  if (path === '/cancel') {
    state.currentPage = 'cancel';
    const ok = await loadPageHTML('cancel');
    if (!ok) return;
    document.getElementById('page-cancel').classList.add('page--active');
    pages.cancel.render();
    return;
  }

  if (path === '/login') {
    state.currentPage = 'login';
    const ok = await loadPageHTML('login');
    if (!ok) return;
    document.getElementById('page-login').classList.add('page--active');
    pages.login.render();
    return;
  }

  if (path === '/register') {
    state.currentPage = 'register';
    const ok = await loadPageHTML('register');
    if (!ok) return;
    document.getElementById('page-register').classList.add('page--active');
    pages.register.render();
    return;
  }

  if (path === '/cabinet') {
    state.currentPage = 'cabinet';
    const ok = await loadPageHTML('cabinet');
    if (!ok) return;
    document.getElementById('page-cabinet').classList.add('page--active');
    pages.cabinet.render();
    return;
  }

  if (path === '/schedule') {
    state.currentPage = 'schedule';
    const ok = await loadPageHTML('schedule');
    if (!ok) return;
    document.getElementById('page-schedule').classList.add('page--active');
    pages.schedule.render();
    return;
  }

  if (path === '/bookings') {
    state.currentPage = 'bookings';
    const ok = await loadPageHTML('bookings');
    if (!ok) return;
    document.getElementById('page-bookings').classList.add('page--active');
    pages.bookings.render();
    return;
  }

  // Заглушка для неизвестного маршрута
  appEl.innerHTML = `
    <div class="empty-state">
      <div class="empty-state__title">Страница не найдена</div>
      <p>Запрошенный раздел недоступен.</p>
      <a href="#/" class="header__nav-link">На главную</a>
    </div>
  `;
}

// Инициализация роутера (hash-based)
function initRouter() {
  window.addEventListener('hashchange', () => {
    renderPage(getHashPath());
  });

  // Перехват кликов по ссылкам с hash
  document.body.addEventListener('click', (e) => {
    const link = e.target.closest('a[href]');
    if (!link) return;
    const href = link.getAttribute('href');
    if (href && href.startsWith('#')) {
      e.preventDefault();
      window.location.hash = href;
    }
  });

  // Первичный рендер
  renderPage(getHashPath());
}

// Извлечь путь из hash (без ведущей # и без query-параметров)
function getHashPath() {
  const hash = window.location.hash;
  if (!hash) return '/';
  const pathOnly = hash.slice(1).split('?')[0];
  return pathOnly || '/';
}

// Показать состояние загрузки
function setLoading(isLoading) {
  state.loading = isLoading;
  const loader = document.getElementById('globalLoader');
  if (loader) {
    loader.style.display = isLoading ? 'flex' : 'none';
  }
}

// Показать ошибку
function showError(message, code) {
  state.error = { message, code };
  let errEl = document.getElementById('globalError');
  if (!errEl) {
    errEl = document.createElement('div');
    errEl.id = 'globalError';
    errEl.style.display = 'none';
    appEl.prepend(errEl);
  }
  errEl.innerHTML = `
    <div class="error-message">
      ${message}
      ${code ? `<span class="error-message__code">${code}</span>` : ''}
    </div>
  `;
  errEl.style.display = 'block';
}

// Скрыть ошибку
function hideError() {
  state.error = null;
  const errEl = document.getElementById('globalError');
  if (errEl) errEl.style.display = 'none';
}

// Экспорт для использования в страницах
export const app = {
  state,
  pages,
  renderPage,
  initRouter,
  setLoading,
  showError,
  hideError,
  api,
};

// Запуск после загрузки DOM
document.addEventListener('DOMContentLoaded', async () => {
  // Вставляем глобальный индикатор загрузки и блок ошибок перед контентом
  appEl.insertAdjacentHTML(
    'afterbegin',
    `
    <div id="globalLoader" class="loading" style="display:none;">
      <div class="spinner"></div>
      <div>Загрузка...</div>
    </div>
    <div id="globalError" style="display:none;"></div>
    `
  );

  // Подключаем страницы после того, как объект app уже создан и экспортирован.
  // Это разрывает циклическую зависимость: app.js → teacher.js → app.js.
  await import('./teacher.js');
  await import('./cancel.js');
  await import('./login.js');
  await import('./register.js');
  await import('./cabinet.js');
  await import('./schedule.js');
  await import('./bookings.js');

  initRouter();
});

