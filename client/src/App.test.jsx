import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { App } from './App';
import { AuthProvider } from './context/AuthContext';

function respond(byPath) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url) => {
      const [status, body] = byPath[url];
      return Promise.resolve({
        ok: status < 400,
        status,
        text: () => Promise.resolve(JSON.stringify(body)),
      });
    })
  );
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('App', () => {
  test('status page shows the convention once the API answers', async () => {
    respond({
      '/api/settings/convention': [200, { convention: { name: 'NASCON 2027', startsOn: '2027-03-01', endsOn: '2027-03-07' } }],
      '/api/health': [200, { status: 'ok' }],
    });
    renderAt('/status');
    expect(screen.getByText(/Connecting/)).toBeInTheDocument();
    expect(await screen.findByText('NASCON 2027: 2027-03-01 to 2027-03-07')).toBeInTheDocument();
    expect(screen.getByText('API: connected')).toBeInTheDocument();
  });

  test('status page explains when the API is down', async () => {
    respond({
      '/api/settings/convention': [503, { error: { code: 'SERVICE_UNAVAILABLE', message: 'Database is temporarily unavailable.', requestId: 'ab12cd34' } }],
      '/api/health': [503, { error: { code: 'SERVICE_UNAVAILABLE', message: 'Database is temporarily unavailable.' } }],
    });
    renderAt('/status');
    expect(await screen.findByRole('alert')).toHaveTextContent('Database is temporarily unavailable.');
    expect(screen.getByText('Reference: ab12cd34')).toBeInTheDocument();
  });

  test('unknown route shows the not-found page', () => {
    renderAt('/no/such/page');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
