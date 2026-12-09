// LocalFileStore: the folder store used by tests and development without a bucket.
const os = require('os');
const path = require('path');
const fs = require('fs/promises');
const LocalFileStore = require('./LocalFileStore');
const FileStore = require('./FileStore');

const dir = path.join(os.tmpdir(), `eventide-store-${process.pid}`);
const key = 'receipts/0b9d2c1e-7a3f-4c55-9f1e-2a4b6c8d0e12.png';

afterAll(() => fs.rm(dir, { recursive: true, force: true }));

test('put, get and remove a file by key', async () => {
  const store = new LocalFileStore({ dir });
  await store.put(key, Buffer.from('hello'), 'image/png');
  expect((await store.get(key)).toString()).toBe('hello');
  await store.remove(key);
  expect(await store.get(key)).toBeNull();
  await expect(store.remove(key)).resolves.toBeUndefined(); // removing twice is fine
});

test('only server-made keys are accepted, so a key can never climb out of the folder', async () => {
  const store = new LocalFileStore({ dir });
  await expect(store.put('../../etc/passwd', Buffer.from('x'))).rejects.toThrow('Invalid storage key');
  await expect(store.get('receipts/evil.exe')).rejects.toThrow('Invalid storage key');
  expect(() => new FileStore()).toThrow('abstract');
});
