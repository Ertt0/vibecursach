// ========================================
// Логика страницы преподавателя (публичная часть)
// Сценарии: С1 (просмотр слотов), С2 (запись), С3 (подтверждение)
// ========================================

import { app } from './app.js';
import { api } from './api.js';

// DOM элементы (инициализируются после загрузки HTML страницы)
let els = {};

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
    navigator.clipboard.writeText(url).then(() => {
      const originalText = els.copyLink.textContent;
      els.copyLink.textContent = 'Скопировано!';
      setTimeout(() => { els.copyLink.textContent = originalText; }, 1500);
    });
  });

  els.cancelBookingLink.addEventListener('click', (e) => {
    e.preventDefault();
    clearFormErrors();
    els.bookingForm.reset();
    els.bookingFormWrap.style.display = 'none';
    [els.card, els.slotsSection].forEach((el) => { if (el) el.style.display = 'block'; });
  });

  els.confirmationCloseBtn.addEventListener('click', () => {
    els.confirmationWrap.style.display = 'none';
    [els.card, els.slotsSection].forEach((el) => { if (el) el.style.display = 'block'; });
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

      const startDate = new Date(response.booking.start_at);
      const timeStr = startDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      const dateStr = startDate.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

      els.confirmationSubtitle.textContent = 'Вы записаны к ' + response.booking.teacher_name;
      els.confirmationDetail.textContent = dateStr + ', ' + timeStr;

      const cancelUrl = window.location.origin + window.location.pathname + '#/cancel?token=' + response.cancel_token;
      els.confirmationCancelLink.textContent = cancelUrl;
      els.confirmationCancelLink.style.cursor = 'pointer';
      els.confirmationCancelLink.addEventListener('click', () => {
        window.location.hash = '/cancel?token=' + response.cancel_token;
      });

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
    date: date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' }),
    time: date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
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
  const slugLink = window.location.origin + window.location.pathname;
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
    if (!slug) {
      app.showError('Не указан адрес преподавателя', 'NOT_FOUND');
      return;
    }
    setPageLoading(true);
    app.hideError();
    try {
      const [teacherData, slotsData] = await Promise.all([
        api.getTeacher(slug),
        api.getSlots(
  slug,
  new Date().toISOString().slice(0, 10),
  new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
),
      ]);
      initElements();
      initEventListeners();
      renderTeacherCard(teacherData);
      renderSlots(Array.isArray(slotsData) ? slotsData : slotsData.slots || []);
      [els.card, els.slotsSection].forEach((el) => { if (el) el.style.display = 'block'; });
    } catch (err) {
      if (err && err.code) {
        app.showError(err.message, err.code);
      } else {
        app.showError('Не удалось загрузить страницу преподавателя.', 'UNKNOWN_ERROR');
      }
    } finally {
      setPageLoading(false);
    }
  },
};

app.pages.teacher = teacher;

