// Pay for a registration (UC-06, FR-PAY-01, FR-PAY-02) against a fake API.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { USERS, loggedInAs, renderAt } from '../test/appHarness';
import { payTo, payment, screenshotFile, teamRegistration } from '../test/paymentFixtures';

afterEach(() => vi.unstubAllGlobals());

const quote = (payments = []) => () => [200, { registration: teamRegistration(), amount: 2000, payTo, payments }];

describe('pay for a registration', () => {
  test("shows the server's amount and the organizer's payment details", async () => {
    loggedInAs(USERS.participant, { 'GET /registrations/301/payment': quote() });
    renderAt('/payments/registrations/301');
    expect(await screen.findByRole('heading', { name: 'Pay for Hackathon Sprint' })).toBeInTheDocument();
    expect(screen.getByText('PKR 2,000')).toBeInTheDocument();
    expect(screen.getByText(/HBL account 1234-5678-9012/)).toBeInTheDocument();
    expect(screen.getByText('From Sana Malik, organizer of this event')).toBeInTheDocument();
  });

  test('reference and screenshot are required; the form sends method, reference and file, never an amount', async () => {
    const calls = loggedInAs(USERS.participant, {
      'GET /registrations/301/payment': quote(),
      'POST /payments': () => [201, { payment: payment({ method: 'easypaisa', transactionRef: 'EP 7730019284' }) }],
    });
    renderAt('/payments/registrations/301');
    const submit = await screen.findByRole('button', { name: 'Submit payment of PKR 2,000' });
    await userEvent.click(submit);
    expect(screen.getByText('Enter the transaction reference (at least 4 characters).')).toBeInTheDocument();
    expect(screen.getByText('Attach a screenshot of the transaction.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'EasyPaisa' }));
    await userEvent.type(screen.getByLabelText('Transaction reference'), 'EP 7730019284');
    await userEvent.upload(screen.getByLabelText(/Choose a screenshot/), screenshotFile());
    await userEvent.click(submit);

    expect(await screen.findByRole('heading', { name: 'Payment sent for checking' })).toBeInTheDocument();
    const sent = calls.find((c) => c.method === 'POST').body;
    expect(sent).toMatchObject({ registrationId: '301', method: 'easypaisa', transactionRef: 'EP 7730019284' });
    expect(sent.receipt).toBeInstanceOf(File);
    expect(sent.amount).toBeUndefined();
  });

  test('a reused reference shows under the reference field', async () => {
    loggedInAs(USERS.participant, {
      'GET /registrations/301/payment': quote(),
      'POST /payments': () => [409, { error: { code: 'CONFLICT', message: 'This transaction reference has already been used.', details: { field: 'transactionRef' } } }],
    });
    renderAt('/payments/registrations/301');
    await userEvent.type(await screen.findByLabelText('Transaction reference'), 'JC-88213');
    await userEvent.upload(screen.getByLabelText(/Choose a screenshot/), screenshotFile());
    await userEvent.click(screen.getByRole('button', { name: 'Submit payment of PKR 2,000' }));
    expect(await screen.findByText('This transaction reference has already been used.')).toBeInTheDocument();
    expect(screen.getByLabelText('Transaction reference')).toHaveAttribute('aria-invalid', 'true');
  });

  test("after a rejection the organizer's reason shows above the form", async () => {
    loggedInAs(USERS.participant, {
      'GET /registrations/301/payment': quote([payment({ status: 'rejected', rejectionReason: 'No transfer with reference JC-88213 on our statement.' })]),
    });
    renderAt('/payments/registrations/301');
    expect(await screen.findByRole('alert')).toHaveTextContent('No transfer with reference JC-88213 on our statement.');
    expect(screen.getByRole('button', { name: 'Submit payment of PKR 2,000' })).toBeInTheDocument();
  });

  test('a payment waiting for checking shows its status instead of the form', async () => {
    loggedInAs(USERS.participant, { 'GET /registrations/301/payment': quote([payment()]) });
    renderAt('/payments/registrations/301');
    expect(await screen.findByRole('heading', { name: 'Payment sent for checking' })).toBeInTheDocument();
    expect(screen.getByText('Awaiting verification')).toBeInTheDocument();
    expect(screen.queryByLabelText('Transaction reference')).not.toBeInTheDocument();
  });
});
