// SponsorshipService rules with fake repositories (no database).
const SponsorshipService = require('./SponsorshipService');
const SponsorshipPackage = require('../models/sponsorship/SponsorshipPackage');
const Sponsorship = require('../models/sponsorship/Sponsorship');
const P = require('../models/users/permissions');
const { ValidationError, ConflictError, ForbiddenError, NotFoundError, RuleViolationError } = require('../errors');

const sponsorUser = { getId: () => 40, can: (p) => [P.SPONSORSHIP_BUY, P.PAYMENT_SUBMIT].includes(p) };
const organizer = (id) => ({ getId: () => id, can: (p) => [P.SPONSORSHIP_MANAGE, P.PAYMENT_VERIFY].includes(p) });
const admin = { getId: () => 1, can: () => true };

const pkg = (over = {}) => new SponsorshipPackage({ id: 2, name: 'Gold', rank: 2, price: 250000, maxSponsors: 2, benefits: ['Logo', 'Stall'], taken: 0, ...over });
const sponsorship = (over = {}) =>
  new Sponsorship({
    id: 7,
    sponsor: { id: 40, name: 'Ayesha', companyName: 'Nexa' },
    event: { id: 3, title: 'Hackathon Sprint', organizerId: 10 },
    pkg: { id: 2, name: 'Gold', benefits: ['Logo', 'Stall'] },
    price: 250000,
    status: 'active',
    termsAcceptedAt: new Date(),
    deliverables: [{ id: 1, description: 'Logo', status: 'pending' }],
    ...over,
  });

function setup({ eventStatus = 'published', found = pkg(), mine = [], current = sponsorship() } = {}) {
  const repo = {
    packages: jest.fn(async () => [found]),
    findPackage: jest.fn(async () => found),
    updatePackage: jest.fn(),
    list: jest.fn(async () => mine),
    withTransaction: (fn) => fn('client'),
    create: jest.fn(async () => 7),
    activate: jest.fn(),
    cancel: jest.fn(),
    findById: jest.fn(async () => current),
    findDeliverable: jest.fn(async () => ({ id: 1, sponsorshipId: 7, description: 'Logo', status: 'pending' })),
    updateDeliverable: jest.fn(),
  };
  const events = { findById: async () => (eventStatus ? { status: eventStatus } : null) };
  const notify = { notifyUsers: jest.fn() };
  const live = { publish: jest.fn() };
  const service = new SponsorshipService({ sponsorshipRepository: repo, eventRepository: events, notificationService: notify, liveHub: live });
  return { service, repo, notify, live };
}

const choice = { eventId: 3, packageId: 2, acceptTerms: true };

describe('choosing a package (FR-SPN-02, UC-15)', () => {
  test('terms not accepted -> 400', async () => {
    const { service, repo } = setup();
    await expect(service.choose(sponsorUser, { ...choice, acceptTerms: false })).rejects.toThrow(ValidationError);
    expect(repo.create).not.toHaveBeenCalled();
  });

  test('sold out -> 409 "Package sold out"', async () => {
    const { service } = setup({ found: pkg({ maxSponsors: 1, taken: 1 }) });
    await expect(service.choose(sponsorUser, choice)).rejects.toThrow(new ConflictError('Package sold out'));
  });

  test('a paid package waits for payment; nothing is activated', async () => {
    const { service, repo } = setup({ current: sponsorship({ status: 'pending_payment', deliverables: [] }) });
    const result = await service.choose(sponsorUser, choice);
    expect(result.status).toBe('pending_payment');
    expect(repo.create).toHaveBeenCalledWith({ sponsorId: 40, eventId: 3, packageId: 2 }, 'client');
    expect(repo.activate).not.toHaveBeenCalled();
  });

  test('a free package is active at once and the sponsor is told', async () => {
    const { service, repo, notify } = setup({ found: pkg({ price: 0, name: 'Media Partner' }) });
    await service.choose(sponsorUser, choice);
    expect(repo.activate).toHaveBeenCalledWith(7, 'client');
    expect(notify.notifyUsers).toHaveBeenCalledWith([40], expect.objectContaining({ kind: 'sponsorship_activated' }));
  });

  test('a second live sponsorship of the same event -> 409', async () => {
    const { service } = setup({ mine: [sponsorship({ status: 'pending_payment' })] });
    await expect(service.choose(sponsorUser, choice)).rejects.toThrow(ConflictError);
  });

  test('draft or unknown event -> 404; completed -> 422; a non-sponsor -> 403', async () => {
    await expect(setup({ eventStatus: 'draft' }).service.choose(sponsorUser, choice)).rejects.toThrow(NotFoundError);
    await expect(setup({ eventStatus: null }).service.choose(sponsorUser, choice)).rejects.toThrow(NotFoundError);
    await expect(setup({ eventStatus: 'completed' }).service.choose(sponsorUser, choice)).rejects.toThrow(RuleViolationError);
    await expect(setup().service.choose(organizer(10), choice)).rejects.toThrow(ForbiddenError);
  });
});

describe('packages (FR-SPN-01)', () => {
  test('only the Admin edits a package', async () => {
    const { service, repo } = setup();
    await expect(service.updatePackage(organizer(10), 2, { price: 1 })).rejects.toThrow(ForbiddenError);
    await service.updatePackage(admin, 2, { price: 300000 });
    expect(repo.updatePackage).toHaveBeenCalledWith(2, { price: 300000, maxSponsors: 2, benefits: ['Logo', 'Stall'] });
  });
});

describe('deliverables (FR-SPN-04)', () => {
  test('the organizer marks one delivered: saved, pushed live and the sponsor notified', async () => {
    const { service, repo, live, notify } = setup();
    await service.setDeliverable(organizer(10), 1, 'delivered');
    expect(repo.updateDeliverable).toHaveBeenCalledWith(1, 'delivered', 10);
    expect(live.publish).toHaveBeenCalledWith('user:40', 'sponsorship', { sponsorshipId: 7 });
    expect(notify.notifyUsers).toHaveBeenCalledWith([40], expect.objectContaining({ kind: 'deliverable_delivered' }));
  });

  test('in progress is pushed live without a notification', async () => {
    const { service, notify, live } = setup();
    await service.setDeliverable(organizer(10), 1, 'in_progress');
    expect(live.publish).toHaveBeenCalled();
    expect(notify.notifyUsers).not.toHaveBeenCalled();
  });

  test('another organizer -> 404; the sponsor -> 403; a cancelled sponsorship -> 422', async () => {
    await expect(setup().service.setDeliverable(organizer(11), 1, 'delivered')).rejects.toThrow(NotFoundError);
    await expect(setup().service.setDeliverable(sponsorUser, 1, 'delivered')).rejects.toThrow(ForbiddenError);
    await expect(setup({ current: sponsorship({ status: 'cancelled' }) }).service.setDeliverable(admin, 1, 'delivered')).rejects.toThrow(RuleViolationError);
  });
});

describe('cancelling before payment', () => {
  test('a pending sponsorship can be withdrawn; an active one cannot', async () => {
    const pending = setup({ current: sponsorship({ status: 'pending_payment' }) });
    await pending.service.cancel(sponsorUser, 7);
    expect(pending.repo.cancel).toHaveBeenCalledWith(7);
    await expect(setup().service.cancel(sponsorUser, 7)).rejects.toThrow(RuleViolationError);
    await expect(setup().service.cancel({ getId: () => 41 }, 7)).rejects.toThrow(NotFoundError);
  });
});
