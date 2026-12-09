// Shared data for the Module 8 page tests.
export const SPONSOR = { id: 40, fullName: 'Ayesha Khan', email: 'ayesha@nexa.pk', role: 'sponsor', companyName: 'Nexa Tech', isActive: true, createdAt: '2026-12-05T10:00:00Z' };

export const EVENT = { id: 3, title: 'Hackathon Sprint', status: 'published', startsAt: '2031-03-12T04:00:00.000Z', endsAt: '2031-03-12T12:00:00.000Z' };

export const PACKAGES = [
  { id: 1, name: 'Title', rank: 1, price: 500000, maxSponsors: 1, benefits: ['Company name in the event title', 'Main stall'], slotsLeft: 0, soldOut: true },
  { id: 2, name: 'Gold', rank: 2, price: 250000, maxSponsors: 2, benefits: ['Logo on the event page', 'Stall at the venue', '4 social media posts'], slotsLeft: 1, soldOut: false },
  { id: 5, name: 'Media Partner', rank: 5, price: 0, maxSponsors: 3, benefits: ['Logo on the event page'], slotsLeft: 3, soldOut: false },
];

export function sponsorship(over = {}) {
  return {
    id: 7,
    status: 'active',
    price: 250000,
    termsAcceptedAt: '2026-12-09T09:20:00.000Z',
    activatedAt: '2026-12-09T10:00:00.000Z',
    cancelledAt: null,
    sponsor: { id: 40, name: 'Ayesha Khan', companyName: 'Nexa Tech' },
    event: { id: 3, title: 'Hackathon Sprint', startsAt: EVENT.startsAt, status: 'published', organizerId: 7, organizerName: 'Sana Malik' },
    package: { id: 2, name: 'Gold' },
    deliverables: [
      { id: 11, description: 'Logo on the event page', status: 'delivered' },
      { id: 12, description: 'Stall at the venue', status: 'in_progress' },
      { id: 13, description: '4 social media posts', status: 'pending' },
    ],
    progress: { delivered: 1, total: 3 },
    ...over,
  };
}
