import { app } from './app.js?v=cabinet-2';
import { api } from './api.js?v=cabinet-2';
import { element, loadProfile, setupPeriod, slotTime, statusLabels, showMessage, handleError } from './cabinet-ui.js?v=cabinet-2';

app.pages.bookings = {
  async render() {
    const root = document.getElementById('page-bookings');
    const $ = selector => root.querySelector(selector);
    const message = $('#bookingsMessage');
    const list = $('#bookingsList');
    const form = $('#bookingsPeriod');
    let busy = false;
    try {
      const profile = await loadProfile(root);
      if (!profile) return;
      const load = async period => {
        if (busy) return;
        busy = true;
        form.querySelector('button').disabled = true;
        showMessage(message, '');
        list.setAttribute('aria-busy', 'true');
        try {
          const bookings = await api.getBookings(period.from, period.to);
          if (!root.isConnected) return;
          list.replaceChildren();
          $('#bookingsPeriodLabel').textContent = `Показано: ${period.from} — ${period.to} · Записей: ${bookings.length}`;
          if (!bookings.length) list.append(element('p', 'empty-state', 'За выбранный период записей нет. Можно посмотреть другие даты.'));
          for (const booking of bookings) {
            const row = element('article', 'record booking-record');
            row.dataset.bookingId = booking.id;
            const details = element('div', 'record-details');
            details.append(element('h3', 'record-title', `${booking.first_name} ${booking.last_name}`));
            details.append(element('p', 'record-time', slotTime(booking, profile.timezone)));
            details.append(element('p', 'record-email', booking.email));
            row.append(details, element('span', 'status-label', statusLabels[booking.status] || booking.status));
            list.append(row);
          }
        } catch (error) {
          list.replaceChildren();
          $('#bookingsPeriodLabel').textContent = '';
          handleError(message, error);
        } finally {
          busy = false;
          form.querySelector('button').disabled = false;
          list.removeAttribute('aria-busy');
        }
      };
      const read = setupPeriod(form, profile.timezone, load);
      $('#bookingsContent').hidden = false;
      await load(read());
    } catch (error) { handleError(message, error); }
    finally { $('#bookingsLoader').hidden = true; }
  },
};
