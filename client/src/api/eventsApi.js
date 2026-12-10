// Module 2 endpoints: venues, events, rounds and criteria (FR-EV-01..10).
import { api, apiDownload } from './apiClient';

function query(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const eventsApi = {
  browse: ({ category, q, page = 1, pageSize = 12 } = {}) => api.get(`/events${query({ category, q, page, pageSize })}`),
  get: (id, options) => api.get(`/events/${id}`, options),
  mine: () => api.get('/events/mine'),
  create: (data) => api.post('/events', data),
  update: (id, changes) => api.patch(`/events/${id}`, changes),
  setStatus: (id, status) => api.patch(`/events/${id}/status`, { status }),
  addRound: (id, data) => api.post(`/events/${id}/rounds`, data),
  updateRound: (id, roundId, changes) => api.patch(`/events/${id}/rounds/${roundId}`, changes),
  deleteRound: (id, roundId) => api.delete(`/events/${id}/rounds/${roundId}`),
  setCriteria: (id, roundId, criteria) => api.put(`/events/${id}/rounds/${roundId}/criteria`, { criteria }),
};

export const venuesApi = {
  list: ({ includeArchived = false } = {}) => api.get(`/venues${query({ includeArchived: includeArchived || undefined })}`),
  create: (data) => api.post('/venues', data),
  update: (id, changes) => api.patch(`/venues/${id}`, changes),
  remove: (id) => api.delete(`/venues/${id}`),
  schedule: (date) => api.get(`/venues/schedule${query({ date })}`),
};

// Module 3: registration (FR-REG-01..09).
export const registrationsApi = {
  register: (eventId, data = {}) => api.post(`/events/${eventId}/registrations`, data),
  mine: () => api.get('/registrations/mine'),
  cancel: (id) => api.delete(`/registrations/${id}`),
  forEvent: (eventId) => api.get(`/events/${eventId}/registrations`),
  exportCsv: (eventId) => apiDownload(`/events/${eventId}/registrations/export`),
};

// Module 4: payments. The amount is never sent: the server works it out.
export const paymentsApi = {
  quote: (registrationId) => api.get(`/registrations/${registrationId}/payment`),
  // form: FormData with registrationId, method, transactionRef and the receipt file.
  submit: (form) => api.post('/payments', form),
  mine: (params = {}) => api.get(`/payments/mine${query(params)}`),
  list: (params = {}) => api.get(`/payments${query(params)}`),
  verify: (id) => api.patch(`/payments/${id}/verify`),
  reject: (id, reason) => api.patch(`/payments/${id}/reject`, { reason }),
  receipt: (id) => apiDownload(`/payments/${id}/receipt`),
};

// Module 5: judging, leaderboards and results.
export const judgingApi = {
  judges: () => api.get('/judges'),
  forEvent: (eventId) => api.get(`/events/${eventId}/judging`),
  assign: (roundId, judgeId) => api.post(`/rounds/${roundId}/judges`, { judgeId }),
  unassign: (roundId, judgeId) => api.delete(`/rounds/${roundId}/judges/${judgeId}`),
  publish: (roundId) => api.post(`/rounds/${roundId}/publish`),
  myRounds: () => api.get('/judging/rounds'),
  sheet: (roundId) => api.get(`/rounds/${roundId}/sheet`),
  saveScores: (roundId, registrationId, marks, feedback) => api.put(`/rounds/${roundId}/scores/${registrationId}`, { marks, feedback }),
  leaderboards: () => api.get('/leaderboards'),
  leaderboard: (roundId) => api.get(`/rounds/${roundId}/leaderboard`),
  winners: (eventId) => api.get(`/events/${eventId}/winners`),
  results: (registrationId) => api.get(`/registrations/${registrationId}/results`),
};

// Module 6 — event chat
export const chatApi = {
  chats: () => api.get('/chats'),
  messages: (eventId, before = null) => api.get(`/events/${eventId}/chat${before ? `?before=${before}` : ''}`),
  members: (eventId) => api.get(`/events/${eventId}/chat/members`),
  send: (eventId, body) => api.post(`/events/${eventId}/chat`, { body }),
  remove: (messageId) => api.delete(`/chat/${messageId}`),
};

// Module 7 — live updates and notifications
export const liveApi = {
  token: () => api.post('/live/token'),
};

export const notificationsApi = {
  list: () => api.get('/notifications'),
  markRead: (id) => api.post(`/notifications/${id}/read`),
  markAllRead: () => api.post('/notifications/read-all'),
};

// Module 8: sponsorship (FR-SPN-01..04).
export const sponsorshipsApi = {
  packages: (eventId) => api.get(`/sponsorship-packages${query({ eventId })}`),
  updatePackage: (id, changes) => api.patch(`/sponsorship-packages/${id}`, changes),
  choose: (data) => api.post('/sponsorships', data),
  mine: () => api.get('/sponsorships/mine'),
  list: (params = {}) => api.get(`/sponsorships${query(params)}`),
  cancel: (id) => api.post(`/sponsorships/${id}/cancel`),
  quote: (id) => api.get(`/sponsorships/${id}/payment`),
  setDeliverable: (id, status) => api.patch(`/deliverables/${id}`, { status }),
};

// Module 9: hostel accommodation (FR-ACC-01..05).
export const accommodationApi = {
  overview: () => api.get('/accommodation'),
  request: (data) => api.post('/accommodation/requests', data),
  cancel: (id) => api.post(`/accommodation/requests/${id}/cancel`),
  quote: (id) => api.get(`/accommodation/requests/${id}/payment`),
  list: (params = {}) => api.get(`/accommodation/requests${query(params)}`),
  allocate: (id, roomId) => api.post(`/accommodation/requests/${id}/allocate`, { roomId }),
  checkIn: (id) => api.post(`/accommodation/requests/${id}/check-in`),
  checkOut: (id) => api.post(`/accommodation/requests/${id}/check-out`),
  rooms: () => api.get('/rooms'),
  addRoom: (data) => api.post('/rooms', data),
  updateRoom: (id, changes) => api.patch(`/rooms/${id}`, changes),
  hostel: () => api.get('/hostel'),
  updateHostel: (changes) => api.put('/hostel', changes),
};

// Module 9: reports (FR-RPT-01..05).
export const reportsApi = {
  get: (type, params = {}) => api.get(`/reports/${type}${query(params)}`),
  exportCsv: (type, params = {}) => apiDownload(`/reports/${type}${query({ ...params, format: 'csv' })}`),
};

// Module 10: the logged-in user's own dashboard; its widgets depend on the role.
export const dashboardApi = {
  get: () => api.get('/dashboard'),
};
