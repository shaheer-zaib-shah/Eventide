// Single-file upload held in memory (FR-PAY-02). multer enforces the size
// and file count while the request streams in; the file type is checked
// afterwards from the bytes (models/payments/Receipt). Its errors become 400s.
const multer = require('multer');
const { ValidationError } = require('../errors');

function singleFile(field, { maxBytes }) {
  const parse = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 10, fieldSize: 1024 },
  }).single(field);

  return function uploadSingle(req, res, next) {
    parse(req, res, (err) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        const message =
          err.code === 'LIMIT_FILE_SIZE'
            ? `${field}: must be at most ${Math.round(maxBytes / 1024 / 1024)} MB`
            : err.code === 'LIMIT_UNEXPECTED_FILE'
              ? `${field}: send one file, in the "${field}" field`
              : `${field}: the upload could not be read`;
        return next(new ValidationError(message, { field }));
      }
      return next(err);
    });
  };
}

module.exports = { singleFile };
