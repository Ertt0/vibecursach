// ========================================
// Инициализация приложения и роутер
// ========================================

import { api, isAuthenticated } from './api.js?v=cabinet-2';

const appEl = document.getElementById('app');
const navLogin = document.getElementById('navLogin');

// Страницы (подключаются динамически)
const pages = {};
let navigation = 0;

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
async function loadPageHTML(pageName, revision) {
  try {
    const response = await fetch('./pages/' + pageName + '.html');
    if (!response.ok) throw new Error('Страница не найдена');
    const html = await response.text();
    if (revision !== navigation) return false;
    appEl.innerHTML = html;
  } catch (err) {
    if (revision !== navigation) return false;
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
  const revision = ++navigation;
  const authenticated = isAuthenticated();
  navLogin.href = authenticated ? '#/cabinet' : '#/login';
  navLogin.textContent = authenticated ? 'Кабинет' : 'Войти';

  // Убираем активный класс у всех страниц
  document.querySelectorAll('.page').forEach((page) => {
    page.classList.remove('page--active');
  });

  // Поддерживаемые маршруты публичной части
  if (path === '/') {
    state.currentPage = 'home';
    appEl.innerHTML = '<section class="page page--active"><p class="section-index">Tutor Booking</p><h1 class="cabinet__title">Время для знаний.</h1><p>Для записи откройте персональную ссылку, которую вам прислал преподаватель.</p><a href="#/login" class="text-link">Войти в кабинет преподавателя ↗</a></section>';
    const slug = sessionStorage.getItem('last_teacher_slug');
    if (slug) {
      const link = document.createElement('a');
      link.href = '#/teacher/' + encodeURIComponent(slug);
      link.className = 'text-link';
      link.style.display = 'block';
      link.textContent = 'Вернуться к преподавателю ↗';
      appEl.firstElementChild.append(link);
    }
    return;
  }
  if (path === '/' || path.startsWith('/teacher/')) {
    let slug = path.split('/teacher/')[1] || '';
    try { slug = decodeURIComponent(slug); } catch { /* API will reject an invalid slug. */ }
    state.currentPage = 'teacher';
    const ok = await loadPageHTML('teacher', revision);
    if (!ok) return;
    document.getElementById('page-teacher').classList.add('page--active');
    pages.teacher.render(slug);
    return;
  }

  if (path === '/cancel') {
    state.currentPage = 'cancel';
    const ok = await loadPageHTML('cancel', revision);
    if (!ok) return;
    document.getElementById('page-cancel').classList.add('page--active');
    pages.cancel.render();
    return;
  }

  if (path === '/login') {
    state.currentPage = 'login';
    const ok = await loadPageHTML('login', revision);
    if (!ok) return;
    document.getElementById('page-login').classList.add('page--active');
    pages.login.render();
    return;
  }

  if (path === '/register') {
    state.currentPage = 'register';
    const ok = await loadPageHTML('register', revision);
    if (!ok) return;
    document.getElementById('page-register').classList.add('page--active');
    pages.register.render();
    return;
  }

  if (path === '/cabinet') {
    state.currentPage = 'cabinet';
    const ok = await loadPageHTML('cabinet', revision);
    if (!ok) return;
    document.getElementById('page-cabinet').classList.add('page--active');
    pages.cabinet.render();
    return;
  }

  const privatePage = path.slice(1);
  if (['schedule', 'bookings', 'statistics'].includes(privatePage)) {
    state.currentPage = privatePage;
    if (!await loadPageHTML(privatePage, revision)) return;
    pages[privatePage].render();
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
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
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
  errEl.replaceChildren();
  const content = document.createElement('div');
  content.className = 'error-message';
  content.setAttribute('role', 'alert');
  content.textContent = message;
  if (code) {
    const label = document.createElement('span');
    label.className = 'error-message__code';
    label.textContent = code;
    content.append(label);
  }
  errEl.append(content);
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
  await import('./teacher.js?v=cabinet-2');
  await import('./cancel.js?v=cabinet-2');
  await import('./login.js?v=cabinet-2');
  await import('./register.js?v=cabinet-2');
  await import('./cabinet.js?v=cabinet-2');
  await import('./schedule.js?v=cabinet-2');
  await import('./bookings.js?v=cabinet-2');
  await import('./statistics.js?v=cabinet-2');

  initRouter();
});
