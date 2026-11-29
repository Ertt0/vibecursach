// ========================================
// Логика страницы управления расписанием преподавателя
// ========================================

import { app } from './app.js';
import { api, isAuthenticated } from './api.js';

let els = {};
let currentSlots = [];

function initElements() {
  els = {
    loader: document.getElementById('scheduleLoader'),
    error: document.getElementById('scheduleError'),
    content: document.getElementById('scheduleContent'),
    form: document.getElementById('scheduleRulesForm'),
    saveBtn: document.getElementById('scheduleSaveBtn'),
    generateForm: document.getElementById('scheduleGenerateForm'),
    generateBtn: document.getElementById('scheduleGenerateBtn'),
    slotsList: document.getElementById('scheduleSlotsList'),
    slotsEmpty: document.getElementById('scheduleSlotsEmpty'),
    rulesResult: document.getElementById('scheduleRulesResult'),
    rulesMessage: document.getElementById('scheduleRulesMessage'),
    rulesClose: document.getElementById('scheduleRulesClose'),
    generateResult: document.getElementById('scheduleGenerateResult'),
    generateMessage: document.getElementById('scheduleGenerateMessage'),
    generateClose: document.getElementById('scheduleGenerateClose'),
  };
}

function initEventListeners() {
  if (!els.form) return;
  if (!els.generateForm) return;

  els.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    app.hideError();

    const weekdayInputs = els.form.querySelectorAll('input[name="weekday"]:checked');
    const rules = Array.from(weekdayInputs).map((input) => ({
      weekday: parseInt(input.value, 10),
      start_time: document.getElementById('scheduleStartTime').value,
      end_time: document.getElementById('scheduleEndTime').value,
      duration_minutes: parseInt(document.getElementById('scheduleDuration').value, 10),
    }));

    els.saveBtn.disabled = true;
    els.saveBtn.textContent = 'Сохранение...';

    try {
      await api.saveScheduleRules(rules);
      els.rulesMessage.textContent = 'Недельный шаблон сохранён.';
      els.rulesResult.style.display = 'block';
    } catch (err) {
      if (err && err.code) {
        app.showError(err.message, err.code);
      } else {
        app.showError('Не удалось сохранить расписание. Попробуйте ещё раз.', 'UNKNOWN_ERROR');
      }
    } finally {
      els.saveBtn.disabled = false;
      els.saveBtn.textContent = 'Сохранить расписание';
    }
  });

  els.generateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    app.hideError();

    const dateFrom = document.getElementById('scheduleDateFrom').value;
    const dateTo = document.getElementById('scheduleDateTo').value;

    els.generateBtn.disabled = true;
    els.generateBtn.textContent = 'Генерация...';

    try {
      const response = await api.generateSlots(dateFrom, dateTo);
      els.generateMessage.textContent = response.message || 'Слоты созданы.';
      els.generateResult.style.display = 'block';
      await loadSlots(dateFrom, dateTo);
    } catch (err) {
      if (err && err.code) {
        app.showError(err.message, err.code);
      } else {
        app.showError('Не удалось сгенерировать слоты. Попробуйте ещё раз.', 'UNKNOWN_ERROR');
      }
    } finally {
      els.generateBtn.disabled = false;
      els.generateBtn.textContent = 'Сгенерировать слоты';
    }
  });

  els.rulesClose.addEventListener('click', () => {
    els.rulesResult.style.display = 'none';
  });

  els.generateClose.addEventListener('click', () => {
    els.generateResult.style.display = 'none';
  });
}

function renderRules(weeklyRules) {
  const weekdaySet = new Set(weeklyRules.map((r) => r.weekday));
  document.querySelectorAll('input[name="weekday"]').forEach((cb) => {
    cb.checked = weekdaySet.has(parseInt(cb.value, 10));
  });

  if (weeklyRules.length > 0) {
    const first = weeklyRules[0];
    document.getElementById('scheduleStartTime').value = first.start_time;
    document.getElementById('scheduleEndTime').value = first.end_time;
    document.getElementById('scheduleDuration').value = first.duration_minutes;
  }
}

function renderSlots(slots) {
  currentSlots = slots;
  els.slotsList.innerHTML = '';

  if (!slots || slots.length === 0) {
    els.slotsEmpty.style.display = 'block';
    return;
  }

  els.slotsEmpty.style.display = 'none';

  slots.forEach((slot) => {
    const card = document.createElement('article');
    card.className = 'schedule__slot-card';

    const startDate = new Date(slot.starts_at);
    const endDate = new Date(slot.ends_at);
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

    const isBlocked = slot.status === 'blocked';
    const isBooked = slot.is_booked === true;

    card.innerHTML = `
      <div class="schedule__slot-time">${startStr} – ${endStr}</div>
      <div class="schedule__slot-status ${isBlocked ? 'status-blocked' : isBooked ? 'status-booked' : 'status-open'}">
        ${isBlocked ? 'Заблокирован' : isBooked ? 'Занят' : 'Свободен'}
      </div>
      ${!isBlocked && !isBooked
        ? '<button type="button" class="schedule__slot-block-btn" data-slot-id="' + slot.id + '">Заблокировать</button>'
        : ''
      }
    `;

    els.slotsList.appendChild(card);
  });

  els.slotsList.querySelectorAll('.schedule__slot-block-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const slotId = parseInt(btn.dataset.slotId, 10);
      app.hideError();

      btn.disabled = true;
      btn.textContent = 'Блокировка...';

      try {
        const updated = await api.blockSlot(slotId);
        const idx = currentSlots.findIndex((s) => s.id === updated.id);
        if (idx !== -1) {
          currentSlots[idx] = updated;
          renderSlots(currentSlots);
        }
      } catch (err) {
        if (err && err.code) {
          app.showError(err.message, err.code);
        } else {
          app.showError('Не удалось заблокировать слот. Попробуйте ещё раз.', 'UNKNOWN_ERROR');
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Заблокировать';
      }
    });
  });
}

async function loadRules() {
  try {
    const data = await api.getScheduleRules();
    const rules = data.rules || [];
    renderRules(rules);
  } catch (err) {
    if (err && err.code) {
      app.showError(err.message, err.code);
    } else {
      app.showError('Не удалось загрузить расписание.', 'UNKNOWN_ERROR');
    }
  }
}

async function loadSlots(dateFrom, dateTo) {
  try {
    const slots = await api.getTeacherSlots(dateFrom, dateTo);
    renderSlots(Array.isArray(slots) ? slots : []);
  } catch (err) {
    if (err && err.code) {
      app.showError(err.message, err.code);
    } else {
      app.showError('Не удалось загрузить слоты.', 'UNKNOWN_ERROR');
    }
  }
}

export const schedule = {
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
      await Promise.all([loadRules()]);

      const today = new Date();
      const dateFrom = today.toISOString().split('T')[0];
      const dateTo = new Date(today.getTime() + 14 * 24 * 60 * 60 * 1000)
        .toISOString()
        .split('T')[0];
      document.getElementById('scheduleDateFrom').value = dateFrom;
      document.getElementById('scheduleDateTo').value = dateTo;

      await loadSlots(dateFrom, dateTo);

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
        app.showError('Не удалось загрузить страницу расписания.', 'UNKNOWN_ERROR');
      }
    }
  },
};

app.pages.schedule = schedule;


