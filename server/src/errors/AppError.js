// Parent of every expected error (SDS 7.2). Code that detects a problem throws a
// subclass; the central error handler turns any of them into the same JSON shape
// through toResponse(), without knowing which subclass it has (polymorphism).
class AppError extends Error {
  #statusCode;
  #code;
  #details;

  constructor(message, { statusCode = 500, code = 'INTERNAL_ERROR', details = null } = {}) {
    super(message);
    this.name = new.target.name;
    this.#statusCode = statusCode;
    this.#code = code;
    this.#details = details;
  }

  get statusCode() {
    return this.#statusCode;
  }

  get code() {
    return this.#code;
  }

  get details() {
    return this.#details;
  }

  // Operational errors are expected failures with a safe message for the user.
  get isOperational() {
    return true;
  }

  toResponse(requestId) {
    const error = { code: this.#code, message: this.message };
    if (this.#details) error.details = this.#details;
    if (requestId) error.requestId = requestId;
    return { error };
  }
}

module.exports = AppError;
