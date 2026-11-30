// ========================================
// Логика страницы преподавателя (публичная часть)
// Сценарии: С1 (просмотр слотов), С2 (запись), С3 (подтверждение)
// ========================================

import { app } from './app.js?v=cabinet-2';
import { api } from './api.js?v=cabinet-2';
import { teacherUrl, copyText } from './cabinet-ui.js?v=cabinet-2';

// DOM элементы (инициализируются после загрузки HTML страницы)
let els = {};
let teacherTimezone = 'UTC';

function getCalendarPeriod(timezone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date()).map(({ type, value }) => [type, value])
  );
  const dateFrom = `${parts.year}-${parts.month}-${parts.day}`;
  const end = new Date(`${dateFrom}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 30);
  return { dateFrom, dateTo: end.toISOString().slice(0, 10) };
}

function initElements() {
  els = {
    loader: document.getElementById('teacherLoader'),
    error: document.getElementById('teacherError'),
    card: document.getElementById('teacherCard'),
    name: document.getElementById('teacherName'),
    slug: document.getElementById('teacherSlug'),
    copyLink: document.getElementById('teacherCopyLink'),
    slotsSection: document.getElementById('slotsSection'),
    emptySlots: document.getElementById('emptySlots'),
    slotsList: document.getElementById('slotsList'),
    bookingFormWrap: document.getElementById('bookingFormWrap'),
    bookingForm: document.getElementById('bookingForm'),
    slotIdInput: document.getElementById('slotIdInput'),
    slotStartInput: document.getElementById('slotStartInput'),
    bookingSubmitBtn: document.getElementById('bookingSubmitBtn'),
    cancelBookingLink: document.getElementById('cancelBookingLink'),
    confirmationWrap: document.getElementById('confirmationWrap'),
    confirmationSubtitle: document.getElementById('confirmationSubtitle'),
    confirmationDetail: document.getElementById('confirmationDetail'),
    confirmationCancelLink: document.getElementById('confirmationCancelLink'),
    confirmationCloseBtn: document.getElementById('confirmationCloseBtn'),
    firstNameGroup: document.getElementById('firstNameGroup'),
    firstNameError: document.getElementById('firstNameError'),
    lastNameGroup: document.getElementById('lastNameGroup'),
    lastNameError: document.getElementById('lastNameError'),
    emailGroup: document.getElementById('emailGroup'),
    emailError: document.getElementById('emailError'),
  };
}

function initEventListeners() {
  els.copyLink.addEventListener('click', (e) => {
    e.preventDefault();
    const url = els.slug.textContent;
    copyText(els.copyLink, url);
  });

  els.cancelBookingLink.addEventListener('click', (e) => {
    e.preventDefault();
    clearFormErrors();
    els.bookingForm.reset();
    els.bookingFormWrap.style.display = 'none';
    [els.card, els.slotsSection].forEach((el) => { if (el) el.style.display = 'block'; });
  });

  els.confirmationCloseBtn.addEventListener('click', () => {
    app.renderPage(location.hash.slice(1).split('?')[0]);
  });

  els.bookingForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors();
    app.hideError();

    const firstName = document.getElementById('firstName').value.trim();
    const lastName = document.getElementById('lastName').value.trim();
    const email = document.getElementById('email').value.trim();
    const slotId = parseInt(els.slotIdInput.value, 10);

    let hasError = false;
    if (!firstName) { showFieldError(els.firstNameGroup, els.firstNameError, 'Введите имя'); hasError = true; }
    if (!lastName) { showFieldError(els.lastNameGroup, els.lastNameError, 'Введите фамилию'); hasError = true; }
    if (!email) { showFieldError(els.emailGroup, els.emailError, 'Введите электронную почту'); hasError = true; }
    else if (email.indexOf('@') === -1) { showFieldError(els.emailGroup, els.emailError, 'Введите корректный email'); hasError = true; }

    if (hasError) return;

    app.setLoading(true);
    els.bookingSubmitBtn.disabled = true;

    try {
      const response = await api.createBooking({
        slot_id: slotId,
        first_name: firstName,
        last_name: lastName,
        email: email,
      });

      els.bookingFormWrap.style.display = 'none';
      els.confirmationWrap.style.display = 'block';

      const { date: dateStr, time: timeStr } = formatSlotDateTime(response.starts_at);

      els.confirmationSubtitle.textContent = 'Вы записаны к ' + els.name.textContent;
      els.confirmationDetail.textContent = dateStr + ', ' + timeStr;

      const cancelUrl = window.location.origin + window.location.pathname + '#/cancel?token=' + response.cancel_token;
      els.confirmationCancelLink.textContent = cancelUrl;
      els.confirmationCancelLink.href = cancelUrl;

      app.hideError();
    } catch (err) {
      if (err && err.code) {
        app.showError(err.message, err.code);
      } else {
        app.showError('Произошла ошибка при записи. Попробуйте ещё раз.', 'UNKNOWN_ERROR');
      }
    } finally {
      app.setLoading(false);
      els.bookingSubmitBtn.disabled = false;
    }
  });
}

function formatSlotDateTime(isoString) {
  const date = new Date(isoString);
  return {
    date: date.toLocaleDateString('ru-RU', { timeZone: teacherTimezone, day: 'numeric', month: 'long', weekday: 'long' }),
    time: date.toLocaleTimeString('ru-RU', { timeZone: teacherTimezone, hour: '2-digit', minute: '2-digit' }),
  };
}

function clearFormErrors() {
  [els.firstNameGroup, els.lastNameGroup, els.emailGroup].forEach((g) => {
    g.classList.remove('form-group--error');
  });
}

function showFieldError(groupEl, errorEl, message) {
  groupEl.classList.add('form-group--error');
  errorEl.textContent = message;
}

function setPageLoading(isLoading) {
  if (els.loader) {
    els.loader.style.display = isLoading ? 'flex' : 'none';
  }

  if (isLoading) {
    [els.card, els.slotsSection, els.bookingFormWrap, els.confirmationWrap].forEach((el) => {
      if (el) el.style.display = 'none';
    });
  }
}

function renderTeacherCard(teacher) {
  els.name.textContent = teacher.first_name + ' ' + teacher.last_name;
  const slugLink = teacherUrl(teacher.public_slug);
  sessionStorage.setItem('last_teacher_slug', teacher.public_slug);
  els.slug.textContent = slugLink;
  els.copyLink.href = slugLink;
  els.card.style.display = 'block';
}

function renderSlots(slots) {
  els.slotsList.innerHTML = '';
  if (!slots || slots.length === 0) {
    els.emptySlots.style.display = 'block';
    return;
  }
  els.emptySlots.style.display = 'none';
  slots.forEach((slot) => {
    const { date, time } = formatSlotDateTime(slot.starts_at);
    const card = document.createElement('article');
    card.className = 'slot-card';
    card.innerHTML =
      '<div class="slot-card__time">' + time + '</div>' +
      '<div class="slot-card__date">' + date + '</div>' +
      '<button type="button" class="slot-card__btn" data-slot-id="' + slot.id + '" data-slot-start="' + slot.starts_at + '">' +
      'Записаться</button>';
    els.slotsList.appendChild(card);
  });
  els.slotsList.querySelectorAll('.slot-card__btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      els.slotIdInput.value = btn.dataset.slotId;
      els.slotStartInput.value = btn.dataset.slotStart;
      [els.card, els.slotsSection, els.confirmationWrap].forEach((el) => { if (el) el.style.display = 'none'; });
      els.bookingFormWrap.style.display = 'block';
      els.bookingForm.scrollIntoView({ behavior: 'smooth' });
    });
  });
}

export const teacher = {
  async render(slug) {
    initElements();
    const root = document.getElementById('page-teacher');
    if (!slug) {
      app.showError('Не указан адрес преподавателя', 'NOT_FOUND');
      return;
    }
    setPageLoading(true);
    app.hideError();
    try {
      const teacherData = await api.getTeacher(slug);
      const { dateFrom, dateTo } = getCalendarPeriod(teacherData.timezone);
      const slotsData = await api.getSlots(slug, dateFrom, dateTo);
      if (!root.isConnected) return;
      teacherTimezone = teacherData.timezone;
      initEventListeners();
      renderTeacherCard(teacherData);
      renderSlots(slotsData);
      [els.card, els.slotsSection].forEach((el) => { if (el) el.style.display = 'block'; });
    } catch (err) {
      if (!root.isConnected) return;
      if (err && err.code) {
        app.showError(err.message, err.code);
      } else {
        app.showError('Не удалось загрузить страницу преподавателя.', 'UNKNOWN_ERROR');
      }
    } finally {
      if (root.isConnected) setPageLoading(false);
    }
  },
};

app.pages.teacher = teacher;

