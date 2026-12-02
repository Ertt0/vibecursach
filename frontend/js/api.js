// ========================================
// API клиент — строго по docs/api-contract.md
// ========================================

// Переключение между демонстрационными и реальными данными.
export const MOCK_MODE = false;

// Базовый адрес API. Все адреса начинаются с /api.
export const API_BASE = '';

const TOKEN_STORAGE_KEY = 'teacher_jwt_token';

// ========================================
// Управление JWT-токеном (единый источник)
// ========================================

export function setToken(token) {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function getToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function removeToken() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export function isAuthenticated() {
  return !!getToken();
}

// ========================================
// Вспомогательная функция для формирования URL с query-параметрами.
// ========================================
function buildUrl(path, params = {}) {
  const url = new URL(path, window.location.origin);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      url.searchParams.append(key, value);
    }
  });
  return url.pathname + url.search;
}

// Единый формат ошибки бэкенда:
// { detail: { code: '...', message: '...' } }
class ApiError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
    this.name = 'ApiError';
  }
}

// Выполняет запрос к API. В mock-режиме возвращает демонстрационные данные.
async function request(path, options = {}) {
  const url = buildUrl(path, options.params);
  const config = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  };

  const token = getToken();
  if (token && path.startsWith('/api/teacher/')) {
    config.headers['Authorization'] = 'Bearer ' + token;
  }

  // Демонстрационные данные — соответствуют формату docs/api-contract.md
  if (MOCK_MODE) {
    return mockRequest(url, config);
  }

  const response = await fetch(url, config);

  if (!response.ok) {
    let errorBody;
    try {
      errorBody = await response.json();
    } catch (_) {
      errorBody = {};
    }
    const detail = errorBody.detail || {};
    throw new ApiError(
      detail.code || (response.status === 401 ? 'UNAUTHORIZED' : 'UNKNOWN_ERROR'),
      detail.message || (typeof detail === 'string' ? detail :
        response.status === 422 ? 'Проверьте формат и значения полей.' : `Ошибка ${response.status}`),
      response.status
    );
  }

  return response.json();
}

// --- Демонстрационные данные (mock) ---

const MOCK_TEACHER = {
  id: 1,
  first_name: 'Иван',
  last_name: 'Иванов',
  public_slug: 'ivanov',
  timezone: 'Europe/Moscow',
};

const MOCK_SLOTS = [
  {
    id: 15,
    starts_at: '2026-12-01T12:00:00+03:00',
    ends_at: '2026-12-01T13:00:00+03:00',
    duration_minutes: 60,
  },
  {
    id: 16,
    starts_at: '2026-12-01T14:00:00+03:00',
    ends_at: '2026-12-01T15:00:00+03:00',
    duration_minutes: 60,
  },
  {
    id: 17,
    starts_at: '2026-12-02T10:00:00+03:00',
    ends_at: '2026-12-02T11:00:00+03:00',
    duration_minutes: 60,
  },
];

function mockRequest(url, config) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      const method = config.method || 'GET';

      // GET /api/public/teachers/{slug}
      if (method === 'GET' && /^\/api\/public\/teachers\/[^/]+(\?.*)?$/.test(url)) {
        resolve(MOCK_TEACHER);
        return;
      }

      // GET /api/public/teachers/{slug}/slots
      if (method === 'GET' && /^\/api\/public\/teachers\/[^/]+\/slots(\?.*)?$/.test(url)) {
        resolve(MOCK_SLOTS);
        return;
      }

      // POST /api/public/bookings
      if (method === 'POST' && url === '/api/public/bookings') {
        const body = JSON.parse(config.body || '{}');
        if (!body.slot_id || !body.first_name || !body.last_name || !body.email) {
          reject(new ApiError('VALIDATION_ERROR', 'Заполните все поля формы', 422));
          return;
        }
        const selectedSlot = MOCK_SLOTS.find((slot) => slot.id === body.slot_id) || MOCK_SLOTS[0];
        resolve({
          id: 42,
          slot_id: selectedSlot.id,
          status: 'booked',
          starts_at: selectedSlot.starts_at,
          ends_at: selectedSlot.ends_at,
          cancel_token: 'MOCK_CANCEL_TOKEN_12345',
        });
        return;
      }

      // POST /api/public/bookings/cancel
      if (method === 'POST' && url === '/api/public/bookings/cancel') {
        const body = JSON.parse(config.body || '{}');
        if (!body.token) {
          reject(new ApiError('VALIDATION_ERROR', 'Токен отмены не указан', 422));
          return;
        }
        resolve({
          success: true,
          message: 'Запись отменена.',
        });
        return;
      }

      // POST /api/auth/register
      if (method === 'POST' && url === '/api/auth/register') {
        const body = JSON.parse(config.body || '{}');
        if (!body.email || !body.password || !body.first_name || !body.last_name || !body.public_slug) {
          reject(new ApiError('VALIDATION_ERROR', 'Заполните все поля формы', 422));
          return;
        }
        resolve({
          id: MOCK_AUTH_TEACHER.id,
          first_name: body.first_name,
          last_name: body.last_name,
          email: body.email,
          public_slug: body.public_slug,
        });
        return;
      }

      // POST /api/auth/login
      if (method === 'POST' && url === '/api/auth/login') {
        const body = JSON.parse(config.body || '{}');
        if (!body.email || !body.password) {
          reject(new ApiError('VALIDATION_ERROR', 'Укажите электронную почту и пароль', 422));
          return;
        }
        resolve({
          access_token: 'MOCK_JWT_TOKEN_' + Math.random().toString(36).slice(2),
          token_type: 'bearer',
        });
        return;
      }

      // GET /api/teacher/me
      if (method === 'GET' && url === '/api/teacher/me') {
        if (!isAuthenticated()) {
          reject(new ApiError('UNAUTHORIZED', 'Необходим вход', 401));
          return;
        }
        resolve({
          id: MOCK_AUTH_TEACHER.id,
          first_name: MOCK_AUTH_TEACHER.first_name,
          last_name: MOCK_AUTH_TEACHER.last_name,
          email: MOCK_AUTH_TEACHER.email,
          public_slug: MOCK_AUTH_TEACHER.public_slug,
          timezone: 'Europe/Moscow',
        });
        return;
      }

      reject(new ApiError('NOT_FOUND', 'Эндпоинт не найден в mock-режиме', 404));
    }, 400);
  });
}

// --- Демонстрационные данные для авторизации ---

const MOCK_AUTH_TEACHER = {
  id: 1,
  first_name: 'Иван',
  last_name: 'Иванов',
  email: 'ivanov@example.com',
  public_slug: 'ivanov',
};

// ========================================
// Публичные методы API
// ========================================

export const api = {
  // Запрос 1. Получить информацию о преподавателе
  getTeacher(slug) {
    return request(`/api/public/teachers/${encodeURIComponent(slug)}`);
  },

  // Запрос 2. Получить свободные слоты
  getSlots(slug, dateFrom, dateTo) {
    return request(`/api/public/teachers/${encodeURIComponent(slug)}/slots`, {
      params: { date_from: dateFrom, date_to: dateTo },
    });
  },

  // Запрос 3. Создать запись
  createBooking(payload) {
    return request('/api/public/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Запрос 4. Отменить запись по персональной ссылке (токену)
  cancelBooking(token) {
    return request('/api/public/bookings/cancel', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  },

  // Запрос 5. Регистрация преподавателя
  registerTeacher(payload) {
    return request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Запрос 6. Вход преподавателя
  loginTeacher(payload) {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((response) => {
      if (response.access_token) {
        setToken(response.access_token);
      }
      return response;
    });
  },

  // Запрос 7. Получить профиль преподавателя
  getTeacherProfile() {
    return request('/api/teacher/me');
  },

  getScheduleRules() {
    return request('/api/teacher/schedule/rules');
  },
  saveScheduleRules(rules) {
    return request('/api/teacher/schedule/rules', {
      method: 'POST', body: JSON.stringify({ rules }),
    });
  },
  generateSlots(dateFrom, dateTo) {
    return request('/api/teacher/slots/generate', {
      method: 'POST', body: JSON.stringify({ date_from: dateFrom, date_to: dateTo }),
    });
  },
  getTeacherSlots(dateFrom, dateTo) {
    return request('/api/teacher/slots', { params: { date_from: dateFrom, date_to: dateTo } });
  },
  blockSlot(id) {
    return request(`/api/teacher/slots/${id}/block`, { method: 'PATCH' });
  },
  getBookings(dateFrom, dateTo) {
    return request('/api/teacher/bookings', { params: { date_from: dateFrom, date_to: dateTo } });
  },

  // Выход из аккаунта
  logout() {
    removeToken();
  },
};
