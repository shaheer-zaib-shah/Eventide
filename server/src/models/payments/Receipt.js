// The screenshot of a transaction (FR-PAY-02): JPG, PNG or PDF, at most 2 MB. The type
// comes from the file's first bytes, never from its name or the browser's
// claim, so a renamed .exe is refused.
const crypto = require('crypto');
const path = require('path');
const { ValidationError } = require('../../errors');

const MAX_BYTES = 2 * 1024 * 1024;
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'application/pdf': '.pdf' };
const SIGNATURES = [
  { mimeType: 'image/jpeg', ext: '.jpg', bytes: [0xff, 0xd8, 0xff] },
  { mimeType: 'image/png', ext: '.png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mimeType: 'application/pdf', ext: '.pdf', bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // %PDF-
];

class Receipt {
  #fileName;
  #mimeType;
  #data;
  #storageKey;

  constructor({ fileName, mimeType, data, storageKey = null }) {
    this.#fileName = fileName;
    this.#mimeType = mimeType;
    this.#data = data;
    // A random name in storage: never the uploader's file name, and unguessable.
    this.#storageKey = storageKey ?? `receipts/${crypto.randomUUID()}${EXT[mimeType]}`;
  }

  // From multer's file object ({ originalname, buffer, size }).
  static fromUpload(file) {
    if (!file.buffer?.length) throw new ValidationError('receipt: the file is empty', { field: 'receipt' });
    if (file.buffer.length > MAX_BYTES) throw new ValidationError('receipt: must be at most 2 MB', { field: 'receipt' });
    const kind = SIGNATURES.find((s) => s.bytes.every((b, i) => file.buffer[i] === b));
    if (!kind) throw new ValidationError('receipt: must be a JPG, PNG or PDF file', { field: 'receipt' });
    return new Receipt({ fileName: Receipt.safeName(file.originalname, kind.ext), mimeType: kind.mimeType, data: file.buffer });
  }

  // Keeps letters, digits, dot, dash and underscore; the extension matches the real type.
  static safeName(original, ext) {
    const stem = path
      .basename(String(original ?? 'receipt'), path.extname(String(original ?? '')))
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/^[-.]+|[-.]+$/g, '')
      .slice(0, 80);
    return `${stem || 'receipt'}${ext}`;
  }

  get fileName() {
    return this.#fileName;
  }

  get mimeType() {
    return this.#mimeType;
  }

  get data() {
    return this.#data;
  }

  get storageKey() {
    return this.#storageKey;
  }

  get size() {
    return this.#data.length;
  }
}

Receipt.MAX_BYTES = MAX_BYTES;

module.exports = Receipt;
