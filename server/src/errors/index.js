// The AppError family (SDS 7.2). Each subclass fixes its HTTP status and machine code.
const AppError = require('./AppError');

class ValidationError extends AppError {
  constructor(message = 'Some fields are invalid.', details = null) {
    super(message, { statusCode: 400, code: 'VALIDATION_FAILED', details });
  }
}

class AuthError extends AppError {
  constructor(message = 'Please log in.', details = null) {
    super(message, { statusCode: 401, code: 'AUTH_FAILED', details });
  }
}

class ForbiddenError extends AppError {
  constructor(message = 'You are not allowed to do this.', details = null) {
    super(message, { statusCode: 403, code: 'FORBIDDEN', details });
  }
}

class NotFoundError extends AppError {
  constructor(message = 'Not found.', details = null) {
    super(message, { statusCode: 404, code: 'NOT_FOUND', details });
  }
}

class ConflictError extends AppError {
  constructor(message = 'This conflicts with existing data.', details = null) {
    super(message, { statusCode: 409, code: 'CONFLICT', details });
  }
}

class RuleViolationError extends AppError {
  constructor(message = 'This action is not allowed by the event rules.', details = null) {
    super(message, { statusCode: 422, code: 'RULE_VIOLATION', details });
  }
}

class RateLimitError extends AppError {
  constructor(message = 'Too many requests. Please slow down.', details = null) {
    super(message, { statusCode: 429, code: 'TOO_MANY_REQUESTS', details });
  }
}

// Database or another dependency is unreachable (SDS 7.4: connection errors -> 503).
class ServiceUnavailableError extends AppError {
  constructor(message = 'Service temporarily unavailable. Please try again shortly.', details = null) {
    super(message, { statusCode: 503, code: 'SERVICE_UNAVAILABLE', details });
  }
}

module.exports = {
  AppError,
  ValidationError,
  AuthError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  RuleViolationError,
  RateLimitError,
  ServiceUnavailableError,
};
