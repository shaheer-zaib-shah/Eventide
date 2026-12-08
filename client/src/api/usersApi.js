// Module 1 endpoints (auth, own profile, admin user management).
import { api } from './apiClient';

export const authApi = {
  signUp: (data) => api.post('/auth/signup', data),
  login: (email, password) => api.post('/auth/login', { email, password }),
};

export const usersApi = {
  me: () => api.get('/users/me'),
  updateMe: (changes) => api.patch('/users/me', changes),
  changePassword: (currentPassword, newPassword) =>
    api.post('/users/me/password', { currentPassword, newPassword }),

  // Admin
  list: ({ q, role, status, page = 1, pageSize = 20 } = {}) => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (q) params.set('q', q);
    if (role) params.set('role', role);
    if (status) params.set('status', status);
    return api.get(`/users?${params}`);
  },
  createStaff: (data) => api.post('/users', data),
  setActive: (userId, isActive) => api.patch(`/users/${userId}/status`, { isActive }),
};

// Where each role lands after login (SDS 6.2).
export const HOME_BY_ROLE = {
  admin: '/admin',
  organizer: '/organizer',
  participant: '/participant',
  judge: '/judge',
  sponsor: '/sponsor',
};
