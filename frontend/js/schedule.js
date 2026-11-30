// Schedule and booking sections continue Tanya's work from origin/second_main (9c7b8bc).
// The editor preserves every interval; calls below match the backend in this branch.
import { app } from './app.js?v=cabinet-2';
import { api } from './api.js?v=cabinet-2';
import { element, loadProfile, setupPeriod, slotTime, showMessage, handleError } from './cabinet-ui.js?v=cabinet-2';

const weekdays = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

function ruleRow(rule = { weekday: 0, start_time: '09:00', end_time: '12:00', duration_minutes: 60 }) {
  const row = element('fieldset', 'rule-row');
  row.append(element('legend', 'sr-only', 'Рабочий интервал'));
  const day = document.createElement('select');
  day.name = 'weekday';
  weekdays.forEach((text, value) => day.add(new Option(text, value)));
  day.value = rule.weekday;
  const fields = [['День недели', day]];
  for (const [name, title, type] of [['start_time', 'Начало', 'time'], ['end_time', 'Конец', 'time'], ['duration_minutes', 'Минут на урок', 'number']]) {
    const input = document.createElement('input');
    Object.assign(input, { name, type, required: true, value: rule[name] });
    if (type === 'number') { input.min = 1; input.max = 2147483647; input.step = 1; }
    fields.push([title, input]);
  }
  for (const [title, field] of fields) {
    const label = element('label', '', title);
    label.append(field);
    row.append(label);
  }
  const remove = element('button', 'button button--secondary rule-remove', 'Удалить');
  remove.type = 'button';
  remove.addEventListener('click', () => row.remove());
  row.addEventListener('input', () => row.querySelector('[name=end_time]').setCustomValidity(''));
  row.append(remove);
  return row;
}

app.pages.schedule = {
  async render() {
    const root = document.getElementById('page-schedule');
    const $ = selector => root.querySelector(selector);
    const message = $('#scheduleMessage');
    const rulesForm = $('#scheduleRulesForm');
    const rulesList = $('#scheduleRules');
    const periodForm = $('#schedulePeriod');
    const list = $('#scheduleSlots');
    let busy = false;
    let savedRules = '';
    let shownPeriod;
    const readRules = () => [...rulesList.children].map(row => ({
      weekday: Number(row.querySelector('[name=weekday]').value),
      start_time: row.querySelector('[name=start_time]').value,
      end_time: row.querySelector('[name=end_time]').value,
      duration_minutes: Number(row.querySelector('[name=duration_minutes]').value),
    }));
    const run = async action => {
      if (busy) return;
      busy = true;
      root.querySelectorAll('button').forEach(button => { button.disabled = true; });
      showMessage(message, '');
      try { await action(); } catch (error) { handleError(message, error); }
      finally {
        busy = false;
        root.querySelectorAll('button').forEach(button => { button.disabled = false; });
      }
    };
    try {
      const profile = await loadProfile(root);
      if (!profile) return;
      const response = await api.getScheduleRules();
      if (!root.isConnected) return;
      response.rules.forEach(rule => rulesList.append(ruleRow(rule)));
      savedRules = JSON.stringify(readRules());

      const loadSlots = async period => {
        list.setAttribute('aria-busy', 'true');
        try {
          const slots = await api.getTeacherSlots(period.from, period.to);
          if (!root.isConnected) return;
          shownPeriod = { ...period };
          $('#schedulePeriodLabel').textContent = `Показано: ${period.from} — ${period.to} · Слотов: ${slots.length}`;
          list.replaceChildren();
          if (!slots.length) list.append(element('p', 'empty-state', 'В этом периоде слотов нет. Создайте их по шаблону или выберите другие даты.'));
          for (const slot of slots) {
            const row = element('article', 'record');
            row.dataset.slotId = slot.id;
            row.append(element('h3', 'record-title', slotTime(slot, profile.timezone)));
            const status = slot.is_booked ? 'Занят' : slot.status === 'blocked' ? 'Заблокирован' : 'Свободен';
            row.append(element('span', 'status-label', status));
            if (!slot.is_booked && slot.status === 'open') {
              const block = element('button', 'button button--secondary', 'Заблокировать');
              block.type = 'button';
              block.addEventListener('click', () => {
                if (busy || !window.confirm('Заблокировать этот слот? Ученики не смогут записаться на него. Обратное открытие пока недоступно.')) return;
                run(async () => {
                  await api.blockSlot(slot.id);
                  showMessage(message, 'Слот заблокирован.');
                  await loadSlots(shownPeriod);
                });
              });
              row.append(block);
            }
            list.append(row);
          }
        } catch (error) {
          list.replaceChildren(element('p', 'empty-state', 'Не удалось обновить список. Нажмите «Показать», чтобы повторить.'));
          $('#schedulePeriodLabel').textContent = '';
          throw error;
        } finally { list.removeAttribute('aria-busy'); }
      };
      const readPeriod = setupPeriod(periodForm, profile.timezone, period => run(() => loadSlots(period)));
      $('#addRule').addEventListener('click', () => {
        const row = ruleRow();
        rulesList.append(row);
        row.querySelector('select').focus();
      });
      rulesForm.addEventListener('submit', event => {
        event.preventDefault();
        const rules = readRules();
        for (const [index, rule] of rules.entries()) {
          if (rule.start_time >= rule.end_time) {
            rulesList.children[index].querySelector('[name=end_time]').setCustomValidity('Конец интервала должен быть позже начала.');
            rulesForm.reportValidity();
            return;
          }
        }
        run(async () => {
          // Freeze the exact payload; edits made while saving stay unsaved.
          await api.saveScheduleRules(rules);
          savedRules = JSON.stringify(rules);
          showMessage(message, 'Шаблон сохранён. Уже созданные слоты не изменились.');
        });
      });
      $('#generateSlots').addEventListener('click', () => {
        if (!periodForm.reportValidity()) return;
        const period = readPeriod();
        if (period.from > period.to) {
          showMessage(message, 'Конец периода должен быть не раньше начала.', true);
          return;
        }
        if (JSON.stringify(readRules()) !== savedRules) {
          showMessage(message, 'Сначала сохраните изменения шаблона.', true);
          return;
        }
        if (!readRules().length) {
          showMessage(message, 'Добавьте и сохраните хотя бы один рабочий интервал.', true);
          return;
        }
        run(async () => {
          const result = await api.generateSlots(period.from, period.to);
          showMessage(message, `Новых слотов: ${result.created_count}. Существующие слоты сохранены.`);
          await loadSlots(period);
        });
      });
      $('#scheduleContent').hidden = false;
      await run(() => loadSlots(readPeriod()));
    } catch (error) { handleError(message, error); }
    finally { $('#scheduleLoader').hidden = true; }
  },
};
