// Registration model tests (Module 3), beside the file they test.

const HoldExpiryJob = require('./HoldExpiryJob');

describe('HoldExpiryJob', () => {
  const quietLog = { info: jest.fn(), error: jest.fn() };

  test('runOnce reports what expired', async () => {
    const service = { expireHolds: jest.fn().mockResolvedValue([{ eventId: 1, expired: 2 }]) };
    const job = new HoldExpiryJob({ registrationService: service, log: quietLog });
    expect(await job.runOnce()).toEqual([{ eventId: 1, expired: 2 }]);
    expect(quietLog.info).toHaveBeenCalledWith(expect.stringContaining('expired 2'));
  });

  test('a failed run is logged, never thrown, so the timer keeps going', async () => {
    const service = { expireHolds: jest.fn().mockRejectedValue(new Error('db down')) };
    const job = new HoldExpiryJob({ registrationService: service, log: quietLog });
    await expect(job.runOnce()).resolves.toEqual([]);
    expect(quietLog.error).toHaveBeenCalled();
  });

  test('start runs at once and then on the interval; stop ends it', async () => {
    jest.useFakeTimers();
    const service = { expireHolds: jest.fn().mockResolvedValue([]) };
    const job = new HoldExpiryJob({ registrationService: service, intervalMs: 1000, log: quietLog });
    job.start();
    job.start(); // a second start does nothing
    expect(service.expireHolds).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(3000);
    expect(service.expireHolds).toHaveBeenCalledTimes(4);
    job.stop();
    jest.advanceTimersByTime(3000);
    expect(service.expireHolds).toHaveBeenCalledTimes(4);
    jest.useRealTimers();
  });
});

