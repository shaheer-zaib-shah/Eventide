import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { RequireAuth } from './RequireAuth';
import { tokenStore } from '../api/tokenStore';

function mockMe(role) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(JSON.stringify({ user: { id: 1, role }, dashboard: { title: 't', menu: [] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
  );
}

function renderAt(path) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<p>login page</p>} />
          <Route path="/participant" element={<p>participant home</p>} />
          <Route
            path="/admin"
            element={
              <RequireAuth roles={['admin']}>
                <p>admin page</p>
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

afterEach(() => {
  tokenStore.clear();
  vi.unstubAllGlobals();
});

describe('RequireAuth', () => {
  test('no token -> sent to the login page', () => {
    renderAt('/admin');
    expect(screen.getByText('login page')).toBeInTheDocument();
  });

  test('saved admin token -> page shown after the session check', async () => {
    tokenStore.set('t');
    mockMe('admin');
    renderAt('/admin');
    expect(screen.getByRole('status')).toHaveTextContent('Checking your session');
    expect(await screen.findByText('admin page')).toBeInTheDocument();
  });

  test('participant on an admin page -> sent to their own home', async () => {
    tokenStore.set('t');
    mockMe('participant');
    renderAt('/admin');
    expect(await screen.findByText('participant home')).toBeInTheDocument();
  });

  test('token rejected by the server -> token cleared, login page shown', async () => {
    tokenStore.set('old');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ error: { code: 'AUTH_FAILED', message: 'expired' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    renderAt('/admin');
    expect(await screen.findByText('login page')).toBeInTheDocument();
    await waitFor(() => expect(tokenStore.get()).toBeNull());
  });
});
