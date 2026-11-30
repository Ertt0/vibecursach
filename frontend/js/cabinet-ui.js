import { api, isAuthenticated } from './api.js?v=cabinet-2';

export function teacherUrl(slug) {
  return `${location.origin}${location.pathname}#/teacher/${encodeURIComponent(slug)}`;
}

export async function copyText(button, value) {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(value);
    button.textContent = 'Скопировано!';
  } catch {
    button.textContent = 'Не удалось скопировать — выделите ссылку';
  }
  setTimeout(() => { button.textContent = label; }, 2500);
}

export function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function datePeriod(timezone, days = 14) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  const from = `${parts.year}-${parts.month}-${parts.day}`;
  const end = new Date(`${from}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + days);
  return { from, to: end.toISOString().slice(0, 10) };
}

export function slotTime(slot, timezone) {
  const date = new Date(slot.starts_at).toLocaleDateString('ru-RU', {
    timeZone: timezone, day: 'numeric', month: 'long', year: 'numeric', weekday: 'short',
  });
  const time = value => new Date(value).toLocaleTimeString('ru-RU', {
    timeZone: timezone, hour: '2-digit', minute: '2-digit',
  });
  return `${date} · ${time(slot.starts_at)}–${time(slot.ends_at)}`;
}

export const statusLabels = {
  booked: 'Записан', cancelled: 'Отменено', attended: 'Посетил', no_show: 'Не пришёл',
};

export function showMessage(node, message, error = false) {
  node.textContent = message;
  node.className = error ? 'error-message' : 'notice';
  node.setAttribute('role', error ? 'alert' : 'status');
  node.hidden = !message;
}

export function handleError(node, err) {
  if (!node.isConnected) return;
  if (err.status === 401) {
    api.logout();
    location.hash = '/login';
    return;
  }
  showMessage(node, err.message || 'Не удалось загрузить данные. Попробуйте ещё раз.', true);
}

export async function loadProfile(root) {
  if (!isAuthenticated()) {
    location.hash = '/login';
    return null;
  }
  const profile = await api.getTeacherProfile();
  if (!root.isConnected) return null;
  root.querySelector('[data-timezone]').textContent = `Время преподавателя · ${profile.timezone}`;
  return profile;
}

export function setupPeriod(form, timezone, onSubmit) {
  const { from, to } = datePeriod(timezone);
  form.elements.date_from.value = from;
  form.elements.date_to.value = to;
  const read = () => ({ from: form.elements.date_from.value, to: form.elements.date_to.value });
  form.addEventListener('input', () => form.elements.date_to.setCustomValidity(''));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const period = read();
    if (period.from > period.to) {
      form.elements.date_to.setCustomValidity('Конец периода должен быть не раньше начала.');
      form.reportValidity();
      return;
    }
    await onSubmit(period);
  });
  return read;
}
