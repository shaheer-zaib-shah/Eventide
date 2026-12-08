// The one place that turns errors into HTTP responses (SDS 7.1, 7.3).
// Every response uses { error: { code, message, details?, requestId } }.
const { AppError, ValidationError, NotFoundError } = require('../errors');
const DbErrorMapper = require('../errors/DbErrorMapper');

// Unknown /api routes become a normal 404 in the same JSON format.
function notFound(req, res, next) {
  next(new NotFoundError(`No API route for ${req.method} ${req.path}.`));
}

// Errors thrown by express.json() before any route runs.
function fromBodyParser(err) {
  if (err.type === 'entity.parse.failed') {
    return new ValidationError('The request body is not valid JSON.');
  }
  if (err.type === 'entity.too.large') {
    return new ValidationError('The request body is too large.');
  }
  return null;
}

function toAppError(err) {
  if (err instanceof AppError) return err;
  return fromBodyParser(err) || (DbErrorMapper.isDatabaseError(err) ? DbErrorMapper.map(err) : null);
}

// eslint-disable-next-line no-unused-vars -- Express needs 4 parameters to treat this as an error handler.
function errorHandler(err, req, res, next) {
  const appError = toAppError(err);

  if (appError) {
    if (appError.statusCode >= 500) {
      console.error(`[${req.id}] ${req.method} ${req.originalUrl} -> ${appError.statusCode}:`, err.message);
    }
    return res.status(appError.statusCode).json(appError.toResponse(req.id));
  }

  // Anything else is a bug: log it fully, answer with a generic message (NFR-08).
  console.error(`[${req.id}] Unexpected error on ${req.method} ${req.originalUrl}:`, err);
  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong. Please try again.',
      requestId: req.id,
    },
  });
}

module.exports = { errorHandler, notFound };
