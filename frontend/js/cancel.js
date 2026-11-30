// ========================================
// Логика страницы отмены записи (сценарий С4)
// Внимание: в api-contract.md нет эндпоинта для получения записи по токену.
// Интерфейс отмены работает только с токеном из ссылки, без выдуманных сведений о записи.
// ========================================

import { app } from './app.js?v=cabinet-2';
import { api } from './api.js?v=cabinet-2';

// DOM элементы (инициализируются после загрузки HTML страницы)
let els = {};

function initElements() {
  els = {
    loader: document.getElementById('cancelLoader'),
    error: document.getElementById('cancelError'),
    confirmBtn: document.getElementById('cancelConfirmBtn'),
    result: document.getElementById('cancelResult'),
    resultTitle: document.getElementById('cancelResultTitle'),
    resultMessage: document.getElementById('cancelResultMessage'),
    resultClose: document.getElementById('cancelResultClose'),
  };
}

function initEventListeners() {
  if (!els.confirmBtn) return;
  if (!els.resultClose) return;

  els.confirmBtn.addEventListener('click', async () => {
    const token = getTokenFromUrl();
    if (!token) {
      app.showError('Токен отмены не найден в ссылке', 'INVALID_TOKEN');
      return;
    }

    els.confirmBtn.disabled = true;
    app.setLoading(true);
    app.hideError();

    try {
      const response = await api.cancelBooking(token);
      showResult(
        'Запись отменена',
        response.message || 'Ваша запись успешно отменена.'
      );
      document.querySelector('#page-cancel .cancel-page').hidden = true;
    } catch (err) {
      if (err && err.code) {
        app.showError(err.message, err.code);
      } else {
        app.showError('Не удалось отменить запись. Попробуйте ещё раз.', 'UNKNOWN_ERROR');
      }
    } finally {
      app.setLoading(false);
      els.confirmBtn.disabled = false;
    }
  });

  els.resultClose.addEventListener('click', () => {
    const slug = sessionStorage.getItem('last_teacher_slug');
    window.location.hash = slug ? '/teacher/' + encodeURIComponent(slug) : '/';
  });
}

// Чтение токена из query-параметров hash-маршрута (#/cancel?token=...)
function getTokenFromUrl() {
  const hash = window.location.hash;
  if (!hash) return '';
  // Убираем ведущий # и разделяем на путь и query-строку
  const hashWithoutHash = hash.slice(1);
  const [, queryString] = hashWithoutHash.split('?');
  if (!queryString) return '';
  const params = new URLSearchParams(queryString);
  const token = params.get('token') || '';
  return token;
}

// Показать результат отмены
function showResult(title, message) {
  els.result.style.display = 'block';
  els.resultTitle.textContent = title;
  els.resultMessage.textContent = message;
}

// Экспорт страницы
export const cancel = {
  render() {
    initElements();
    initEventListeners();

    const token = getTokenFromUrl();
    if (!token) {
      app.showError('Токен отмены не найден в ссылке', 'INVALID_TOKEN');
      return;
    }
    // Интерфейс отмены не запрашивает сведения о записи у бэкенда,
    // так как такого эндпоинта нет в api-contract.md.
  },
};

// Регистрация страницы в роутере
app.pages.cancel = cancel;
