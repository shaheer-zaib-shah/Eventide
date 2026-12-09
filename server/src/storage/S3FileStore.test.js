// S3FileStore against a fake S3 client: the commands it sends, and how a
// missing object reads. No network, no keys.
const S3FileStore = require('./S3FileStore');

const key = 'receipts/0b9d2c1e-7a3f-4c55-9f1e-2a4b6c8d0e12.pdf';

function fakeClient(reply = {}) {
  const sent = [];
  return {
    sent,
    send: async (command) => {
      sent.push({ name: command.constructor.name, input: command.input });
      if (reply.error) throw reply.error;
      return reply.body ? { Body: { transformToByteArray: async () => new Uint8Array(reply.body) } } : {};
    },
  };
}

test('put / get / remove send the matching S3 commands to the bucket', async () => {
  const client = fakeClient({ body: Buffer.from('%PDF-') });
  const store = new S3FileStore({ bucket: 'payment-receipts', client });
  await store.put(key, Buffer.from('%PDF-'), 'application/pdf');
  expect((await store.get(key)).toString()).toBe('%PDF-');
  await store.remove(key);
  expect(client.sent.map((c) => c.name)).toEqual(['PutObjectCommand', 'GetObjectCommand', 'DeleteObjectCommand']);
  expect(client.sent[0].input).toMatchObject({ Bucket: 'payment-receipts', Key: key, ContentType: 'application/pdf' });
});

test('a missing object reads as null; other errors are passed on', async () => {
  const missing = Object.assign(new Error('no'), { name: 'NoSuchKey' });
  expect(await new S3FileStore({ bucket: 'b', client: fakeClient({ error: missing }) }).get(key)).toBeNull();
  const down = Object.assign(new Error('down'), { name: 'ServiceUnavailable' });
  await expect(new S3FileStore({ bucket: 'b', client: fakeClient({ error: down }) }).get(key)).rejects.toThrow('down');
});

test('no bucket configured -> a clear setup error', () => {
  expect(() => new S3FileStore({ bucket: null })).toThrow('S3_BUCKET is not set');
});
