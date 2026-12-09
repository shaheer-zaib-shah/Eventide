// PaymentService rules with fake repositories and a fake file store (no database).
const PaymentService = require('./PaymentService');
const Receipt = require('../models/payments/Receipt');
const P = require('../models/users/permissions');
const { ValidationError, RuleViolationError, ConflictError } = require('../errors');

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const payer = { getId: () => 4, can: (p) => p === P.PAYMENT_SUBMIT };
const registration = {
  id: 9,
  status: 'pending_payment',
  holdExpiresAt: new Date(Date.now() + 3600 * 1000),
  event: { fee: 1500 },
  hasMember: (id) => id === 4,
  ownerId: () => 4,
};

function setup({ used = 0, max = 1000, failCreate = null, waiting = [] } = {}) {
  const files = new Map();
  const fileStore = {
    put: jest.fn(async (k, d) => files.set(k, d)),
    get: jest.fn(async (k) => files.get(k) ?? null),
    remove: jest.fn(async (k) => files.delete(k)),
  };
  const paymentRepository = {
    withTransaction: (fn) => fn('client'),
    forRegistrations: async () => new Map([[9, waiting]]),
    refExists: async () => false,
    receiptBytesUsed: async () => used,
    create: jest.fn(async () => {
      if (failCreate) throw failCreate;
      return 77;
    }),
    findById: async (id) => ({ id }),
  };
  const registrationRepository = { expireHolds: async () => {}, findById: async () => registration, lock: async () => {} };
  const service = new PaymentService({ paymentRepository, registrationRepository, fileStore, maxReceiptBytes: max });
  return { service, fileStore, files, paymentRepository };
}

const shot = () => Receipt.fromUpload({ originalname: 'shot.png', buffer: PNG });
const data = { registrationId: 9, method: 'jazzcash', transactionRef: 'JC-1234' };

test('a screenshot is required', async () => {
  const { service } = setup();
  await expect(service.submit(payer, data, null)).rejects.toThrow(ValidationError);
});

test('the screenshot is stored under its random key and the amount is the fee', async () => {
  const { service, files, paymentRepository } = setup();
  const receipt = shot();
  expect(await service.submit(payer, data, receipt)).toEqual({ id: 77 });
  expect(files.get(receipt.storageKey)).toEqual(PNG);
  expect(receipt.storageKey).toMatch(/^receipts\/[0-9a-f-]{36}\.png$/);
  expect(paymentRepository.create.mock.calls[0][0]).toMatchObject({ amount: 1500, registrationId: 9 });
});

test('the total storage cap refuses a screenshot that would go over it -> 422', async () => {
  const { service, fileStore } = setup({ used: 995, max: 1000 });
  await expect(service.submit(payer, data, shot())).rejects.toThrow(RuleViolationError);
  expect(fileStore.put).not.toHaveBeenCalled();
});

test('when saving the payment fails, the stored file is removed again', async () => {
  const { service, files } = setup({ failCreate: new ConflictError('race') });
  await expect(service.submit(payer, data, shot())).rejects.toThrow('race');
  expect(files.size).toBe(0);
});

test('a second payment while one waits -> 409, nothing stored', async () => {
  const { service, fileStore } = setup({ waiting: [{ status: 'pending' }] });
  await expect(service.submit(payer, data, shot())).rejects.toThrow(ConflictError);
  expect(fileStore.put).not.toHaveBeenCalled();
});
