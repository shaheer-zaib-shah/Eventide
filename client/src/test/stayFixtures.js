// Shared data for the Module 9 page tests.
export const WINDOW = {
  earliestCheckIn: '2026-12-19',
  latestCheckOut: '2026-12-22',
  events: [
    { id: 3, title: 'Hackathon Sprint', startsAt: '2026-12-20T04:00:00Z', endsAt: '2026-12-20T12:00:00Z' },
    { id: 4, title: 'Speed Programming', startsAt: '2026-12-21T04:00:00Z', endsAt: '2026-12-21T12:00:00Z' },
  ],
};

export const PRICES = { single: 2000, double: 1200, dormitory: 600 };

export const stay = (over = {}) => ({
  id: 30,
  participant: { id: 4, name: 'Ali Raza', gender: 'male', university: 'Bahria University' },
  roomType: 'double',
  checkIn: '2026-12-19',
  checkOut: '2026-12-22',
  nights: 3,
  pricePerNight: 1200,
  amount: 3600,
  status: 'pending_payment',
  allocation: null,
  createdAt: '2026-12-10T10:00:00Z',
  events: ['Hackathon Sprint'],
  ...over,
});

export const room = (over = {}) => ({ id: 2, name: 'A-201', type: 'double', capacity: 2, gender: 'male', isActive: true, guestsTonight: 1, freeTonight: 1, ...over });
