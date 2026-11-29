// ========================================
// Логика страницы списка занятий преподавателя
// ========================================

import { app } from './app.js';
import { api, isAuthenticated } from './api.js';

let els = {};
let currentBookings = [];

function initElements() {
  els = {
    loader: document.getElementById('bookingsLoader'),
    error: document.getElementById('bookingsError'),
    content: document.getElementById('bookingsContent'),
    list: document.getElementById('bookingsList'),
    empty: document.getElementById('bookingsEmpty'),
  };
}

function initEventListeners() {
  // События на кнопки навешиваются динамически при рендере
}

export const bookings = {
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
      const today = new Date();
      const dateFrom = today.toISOString().split('T')[0];
      const dateTo = new Date(today.getTime() + 14 * 24 * 60 * 60 * 1000)
        .toISOString()
        .split('T')[0];

      await loadBookings(dateFrom, dateTo);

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
        app.showError('Не удалось загрузить страницу занятий.', 'UNKNOWN_ERROR');
      }
    }
  },
};

app.pages.bookings = bookings;


function renderBookings(bookings) {
  currentBookings = bookings;
  els.list.innerHTML = '';

  if (!bookings || bookings.length === 0) {
    els.empty.style.display = 'block';
    return;
  }

  els.empty.style.display = 'none';

  bookings.forEach((booking) => {
    const card = document.createElement('article');
    card.className = 'bookings__card';

    const startDate = new Date(booking.starts_at);
    const endDate = new Date(booking.ends_at);
    const startStr = startDate.toLocaleString('ru-RU', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    const endStr = endDate.toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const statusText = {
      booked: 'Записан',
      cancelled: 'Отменено',
      attended: 'Посещено',
      no_show: 'Не явился',
    }[booking.status] || booking.status;

    const statusClass = `status-${booking.status}`;

    card.innerHTML = `
      <div class="bookings__card-info">
        <div class="bookings__card-name">
          ${booking.first_name} ${booking.last_name}
        </div>
        <div class="bookings__card-email">
          ${booking.email}
        </div>
        <div class="bookings__card-time">
          ${startStr} – ${endStr}
        </div>
      </div>
      <div class="bookings__card-actions">
        <div class="bookings__card-status ${statusClass}">
          ${statusText}
        </div>
        <div class="bookings__card-buttons">
          ${booking.status === 'booked'
            ? `
            <button type="button" class="bookings__btn bookings__btn-cancel" data-booking-id="${booking.id}">
              Отменить
            </button>
            <button type="button" class="bookings__btn bookings__btn-attend" data-booking-id="${booking.id}">
              Посещено
            </button>
            <button type="button" class="bookings__btn bookings__btn-no-show" data-booking-id="${booking.id}">
              Не явился
            </button>
            `
            : ''
          }
        </div>
      </div>
    `;

    els.list.appendChild(card);
  });

  // Обработчики кнопок отмены
  els.list.querySelectorAll('.bookings__btn-cancel').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const bookingId = parseInt(btn.dataset.bookingId, 10);
      if (!confirm('Вы уверены, что хотите отменить это занятие?')) return;

      btn.disabled = true;
      btn.textContent = 'Отмена...';
      app.hideError();

      try {
        await api.cancelBookingByTeacher(bookingId, 'Отменено преподавателем');
        const updated = currentBookings.map((b) =>
          b.id === bookingId ? { ...b, status: 'cancelled' } : b
        );
        renderBookings(updated);
      } catch (err) {
        if (err && err.code) {
          app.showError(err.message, err.code);
        } else {
          app.showError('Не удалось отменить занятие. Попробуйте ещё раз.', 'UNKNOWN_ERROR');
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Отменить';
      }
    });
  });

  // Обработчики кнопки «Посещено»
  els.list.querySelectorAll('.bookings__btn-attend').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const bookingId = parseInt(btn.dataset.bookingId, 10);
      btn.disabled = true;
      btn.textContent = '...';
      app.hideError();

      try {
        await api.updateBookingStatus(bookingId, 'attended');
        const updated = currentBookings.map((b) =>
          b.id === bookingId ? { ...b, status: 'attended' } : b
        );
        renderBookings(updated);
      } catch (err) {
        if (err && err.code) {
          app.showError(err.message, err.code);
        } else {
          app.showError('Не удалось обновить статус. Попробуйте ещё раз.', 'UNKNOWN_ERROR');
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Посещено';
      }
    });
  });

  // Обработчики кнопки «Не явился»
  els.list.querySelectorAll('.bookings__btn-no-show').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const bookingId = parseInt(btn.dataset.bookingId, 10);
      btn.disabled = true;
      btn.textContent = '...';
      app.hideError();

      try {
        await api.updateBookingStatus(bookingId, 'no_show');
        const updated = currentBookings.map((b) =>
          b.id === bookingId ? { ...b, status: 'no_show' } : b
        );
        renderBookings(updated);
      } catch (err) {
        if (err && err.code) {
          app.showError(err.message, err.code);
        } else {
          app.showError('Не удалось обновить статус. Попробуйте ещё раз.', 'UNKNOWN_ERROR');
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Не явился';
      }
    });
  });
}

async function loadBookings(dateFrom, dateTo) {
  try {
    const bookings = await api.getTeacherBookings(dateFrom, dateTo);
    renderBookings(Array.isArray(bookings) ? bookings : []);
  } catch (err) {
    if (err && err.code) {
      app.showError(err.message, err.code);
    } else {
      app.showError('Не удалось загрузить записи.', 'UNKNOWN_ERROR');
    }
  }
}
