import { app } from './app.js?v=cabinet-2';
import { api } from './api.js?v=cabinet-2';
import { element, loadProfile, setupPeriod, showMessage, handleError } from './cabinet-ui.js?v=cabinet-2';

app.pages.statistics = {
  async render() {
    const root = document.getElementById('page-statistics');
    const $ = selector => root.querySelector(selector);
    const form = $('#statisticsPeriod');
    const summary = $('#statisticsSummary');
    const message = $('#statisticsMessage');
    let busy = false;
    try {
      const profile = await loadProfile(root);
      if (!profile) return;
      const load = async period => {
        if (busy) return;
        busy = true;
        form.querySelector('button').disabled = true;
        summary.replaceChildren();
        summary.setAttribute('aria-busy', 'true');
        showMessage(message, '');
        $('#statisticsPeriodLabel').textContent = 'Загрузка…';
        try {
          const bookings = await api.getBookings(period.from, period.to);
          if (!root.isConnected) return;
          $('#statisticsPeriodLabel').textContent = `${period.from} — ${period.to}`;
          for (const [label, count] of [
            ['Всего записей', bookings.length],
            ['Со статусом «Записан»', bookings.filter(item => item.status === 'booked').length],
            ['Отменено', bookings.filter(item => item.status === 'cancelled').length],
          ]) {
            const metric = element('div', 'metric');
            metric.append(element('strong', 'metric-value', count), element('span', 'metric-label', label));
            summary.append(metric);
          }
        } catch (error) {
          $('#statisticsPeriodLabel').textContent = '';
          handleError(message, error);
        } finally {
          busy = false;
          summary.removeAttribute('aria-busy');
          form.querySelector('button').disabled = false;
        }
      };
      const read = setupPeriod(form, profile.timezone, load);
      $('#statisticsContent').hidden = false;
      await load(read());
    } catch (error) { handleError(message, error); }
    finally { $('#statisticsLoader').hidden = true; }
  },
};
