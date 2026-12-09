// Files in an S3-compatible bucket: Neon Object Storage today (endpoint set),
// AWS S3 later (endpoint empty). Only server/.env differs between the two.
// The bucket is private; files are only ever read through the API, which
// checks who is asking first.
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const FileStore = require('./FileStore');

class S3FileStore extends FileStore {
  #client;
  #bucket;

  constructor({ bucket, region, endpoint = null, client = null }) {
    super();
    if (!bucket) throw new Error('S3_BUCKET is not set. See server/.env.example.');
    this.#bucket = bucket;
    // Credentials come from AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY in the
    // environment; they are never passed around or logged here.
    this.#client =
      client ??
      new S3Client({
        region: region || 'us-east-1',
        ...(endpoint ? { endpoint, forcePathStyle: true } : {}), // Neon needs path-style addressing
      });
  }

  async put(key, data, contentType) {
    FileStore.assertKey(key);
    await this.#client.send(new PutObjectCommand({ Bucket: this.#bucket, Key: key, Body: data, ContentType: contentType }));
  }

  async get(key) {
    FileStore.assertKey(key);
    try {
      const res = await this.#client.send(new GetObjectCommand({ Bucket: this.#bucket, Key: key }));
      return Buffer.from(await res.Body.transformToByteArray());
    } catch (err) {
      if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) return null;
      throw err;
    }
  }

  async remove(key) {
    FileStore.assertKey(key);
    await this.#client.send(new DeleteObjectCommand({ Bucket: this.#bucket, Key: key }));
  }
}

module.exports = S3FileStore;
