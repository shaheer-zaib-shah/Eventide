// Module 4 sample data for client tests.
import { at, hoursFromNow } from './appHarness';

const DAY = '2030-03-12';
const eventSummary = { id: 21, title: 'Hackathon Sprint', type: 'team', status: 'published', fee: 2000, startsAt: at(DAY, '09:00'), endsAt: at(DAY, '18:00') };

export const teamRegistration = (overrides = {}) => ({
  id: 301,
  kind: 'team',
  status: 'pending_payment',
  seatCount: 3,
  holdExpiresAt: hoursFromNow(31),
  createdAt: '2026-12-09T09:00:00Z',
  cancelledAt: null,
  event: eventSummary,
  team: { id: 9, name: 'Byte Me', leaderId: 4 },
  members: [
    { id: 4, fullName: 'Ali Raza', email: 'ali@bahria.edu.pk', university: 'Bahria University', isLeader: true },
    { id: 5, fullName: 'Sara Khan', email: 'sara@bahria.edu.pk', university: 'Bahria University', isLeader: false },
  ],
  ...overrides,
});

export const payment = (overrides = {}) => ({
  id: 501,
  type: 'registration',
  payer: { id: 4, name: 'Ali Raza', email: 'ali@bahria.edu.pk' },
  amount: 2000,
  method: 'jazzcash',
  transactionRef: 'JC-88214',
  status: 'pending',
  rejectionReason: null,
  reviewedAt: null,
  createdAt: '2026-12-09T10:02:00Z',
  receipt: { fileName: 'screenshot.png', mimeType: 'image/png', size: 184000 },
  registration: { id: 301, status: 'pending_payment', kind: 'team', teamName: 'Byte Me', eventId: 21, eventTitle: 'Hackathon Sprint', organizerId: 7 },
  ...overrides,
});

export const payTo = { organizerName: 'Sana Malik', paymentDetails: 'JazzCash: 0300-1234567 (Sana Malik)\nHBL account 1234-5678-9012' };

export const screenshotFile = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'shot.png', { type: 'image/png' });
