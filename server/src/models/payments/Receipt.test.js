// Payment model tests (Module 4), beside the file they test.

const Receipt = require('./Receipt');

const { ValidationError } = require('../../errors');

test('receipt type comes from the bytes; names are made safe', () => {
  const png = Receipt.fromUpload({ originalname: 'my slip (1).PNG', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]) });
  expect([png.mimeType, png.fileName]).toEqual(['image/png', 'my-slip-1.png']);
  const jpg = Receipt.fromUpload({ originalname: 'x.pdf', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) });
  expect([jpg.mimeType, jpg.fileName]).toEqual(['image/jpeg', 'x.jpg']);
  expect(() => Receipt.fromUpload({ originalname: 'a.pdf', buffer: Buffer.from('MZ....') })).toThrow(ValidationError);
  expect(() => Receipt.fromUpload({ originalname: 'a.pdf', buffer: Buffer.alloc(0) })).toThrow('empty');
  expect(Receipt.safeName('../../...', '.pdf')).toBe('receipt.pdf');
});


test('each receipt gets a random storage key with the extension of its real type', () => {
  const a = Receipt.fromUpload({ originalname: 'a.png', buffer: Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]) });
  const b = Receipt.fromUpload({ originalname: 'a.png', buffer: Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]) });
  expect(a.storageKey).toMatch(/^receipts\/[0-9a-f-]{36}\.pdf$/);
  expect(a.storageKey).not.toBe(b.storageKey);
});
