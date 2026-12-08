// Keeps the JWT in localStorage and tells listeners when the server rejects it
// (401), so the app can send the user back to the login page (FR-UM-09).
const KEY = 'eventide.token';
const unauthorizedListeners = new Set();

export const tokenStore = {
  get() {
    return localStorage.getItem(KEY);
  },

  set(token) {
    localStorage.setItem(KEY, token);
  },

  clear() {
    localStorage.removeItem(KEY);
  },

  // Returns a function that removes the listener.
  onUnauthorized(listener) {
    unauthorizedListeners.add(listener);
    return () => unauthorizedListeners.delete(listener);
  },

  notifyUnauthorized(error) {
    for (const listener of unauthorizedListeners) listener(error);
  },
};
