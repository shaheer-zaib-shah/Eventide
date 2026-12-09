// Verify payments (UC-07, FR-PAY-03, FR-PAY-06) against a fake API.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { USERS, loggedInAs, renderAt } from '../test/appHarness';
import { payment } from '../test/paymentFixtures';

afterEach(() => vi.unstubAllGlobals());

const PNG = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });

function organizerApi(extra = {}) {
  return loggedInAs(USERS.organizer, {
    'GET /events/mine': () => [200, { events: [{ id: 21, title: 'Hackathon Sprint' }] }],
    'GET /payments': () => [200, { payments: [payment(), payment({ id: 502, payer: { id: 8, name: 'Zainab Qureshi' }, transactionRef: 'EP 1' })], total: 2 }],
    'GET /payments/501/receipt': () => [200, PNG, { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="screenshot.png"' }],
    ...extra,
  });
}

describe('verify payments', () => {
  test('opens pending payments first and shows the screenshot inline', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:shot'), revokeObjectURL: vi.fn() }));
    const calls = organizerApi();
    renderAt('/organizer/payments');
    await userEvent.click(await screen.findByRole('button', { name: 'Show screenshot from Ali Raza' }));
    expect(await screen.findByRole('img', { name: 'Transaction screenshot uploaded by Ali Raza' })).toHaveAttribute('src', 'blob:shot');
    expect(calls.find((c) => c.path.startsWith('/payments?')).path).toContain('status=pending');
  });

  test('verify updates the row and says the team is confirmed', async () => {
    organizerApi({ 'PATCH /payments/501/verify': () => [200, { payment: payment({ status: 'verified' }), outcome: 'confirmed' }] });
    renderAt('/organizer/payments');
    await userEvent.click(await screen.findByRole('button', { name: 'Verify payment from Ali Raza' }));
    expect(await screen.findByText('Payment from Ali Raza verified. Their team is now confirmed for Hackathon Sprint.')).toBeInTheDocument();
    const row = screen.getByText('JC-88214').closest('tr');
    expect(within(row).getByText('Verified')).toBeInTheDocument();
  });

  test('reject asks for a reason and sends it', async () => {
    const calls = organizerApi({
      'PATCH /payments/502/reject': (body) => [200, { payment: payment({ id: 502, payer: { id: 8, name: 'Zainab Qureshi' }, transactionRef: 'EP 1', status: 'rejected', rejectionReason: body.reason }) }],
    });
    renderAt('/organizer/payments');
    await userEvent.click(await screen.findByRole('button', { name: 'Reject payment from Zainab Qureshi' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reject payment' }));
    expect(screen.getByText('Give a reason of at least 5 characters; the payer will see it.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Why are you rejecting it/), 'Reference not on our statement.');
    await userEvent.click(screen.getByRole('button', { name: 'Reject payment' }));
    expect(await screen.findByText(/Payment from Zainab Qureshi rejected/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ reason: 'Reference not on our statement.' });
  });

  test('the Admin also gets a type filter; filters go to the server', async () => {
    const calls = loggedInAs(USERS.admin, {
      'GET /events/mine': () => [200, { events: [] }],
      'GET /payments': () => [200, { payments: [], total: 0 }],
    });
    renderAt('/admin/payments');
    await userEvent.selectOptions(await screen.findByLabelText('Type'), 'registration');
    await userEvent.click(screen.getByRole('button', { name: 'Verified' }));
    expect(await screen.findByText('No payments with these filters.')).toBeInTheDocument();
    const last = calls.filter((c) => c.path.startsWith('/payments?')).pop().path;
    expect(last).toContain('type=registration');
    expect(last).toContain('status=verified');
  });
});
