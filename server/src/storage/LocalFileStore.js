// Files in a folder on this machine: automated tests, and development
// without a bucket. The folder (server/uploads/) is git-ignored.
const fs = require('fs/promises');
const path = require('path');
const FileStore = require('./FileStore');

class LocalFileStore extends FileStore {
  #dir;

  constructor({ dir }) {
    super();
    this.#dir = dir;
  }

  #path(key) {
    FileStore.assertKey(key);
    return path.join(this.#dir, ...key.split('/'));
  }

  async put(key, data) {
    const file = this.#path(key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, data);
  }

  async get(key) {
    try {
      return await fs.readFile(this.#path(key));
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  }

  async remove(key) {
    await fs.rm(this.#path(key), { force: true });
  }
}

module.exports = LocalFileStore;
