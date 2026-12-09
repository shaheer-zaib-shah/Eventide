// Where uploaded files live (SDS 2.3: data access behind an interface).
// PaymentService only talks to this parent type, so the place can change
// (a local folder in tests, Neon Object Storage now, AWS S3 later) without
// touching any rule.
class FileStore {
  constructor() {
    if (new.target === FileStore) throw new Error('FileStore is abstract; use a subclass.');
  }

  /** Stores the bytes under key. */
  // eslint-disable-next-line no-unused-vars -- documented signature for subclasses
  async put(key, data, contentType) {
    throw new Error(`${this.constructor.name} must implement put()`);
  }

  /** @returns {Promise<Buffer|null>} the bytes, or null when the key does not exist. */
  // eslint-disable-next-line no-unused-vars -- documented signature for subclasses
  async get(key) {
    throw new Error(`${this.constructor.name} must implement get()`);
  }

  // eslint-disable-next-line no-unused-vars -- documented signature for subclasses
  async remove(key) {
    throw new Error(`${this.constructor.name} must implement remove()`);
  }

  // Keys are made by the server only (receipts/<uuid>.<ext>); anything else is refused.
  static assertKey(key) {
    if (!/^[a-z]+\/[0-9a-f-]{36}\.(jpg|png|pdf)$/.test(key)) throw new Error(`Invalid storage key "${key}"`);
  }
}

module.exports = FileStore;
