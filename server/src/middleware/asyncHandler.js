// Wraps an async route handler so a rejected promise reaches the central error
// handler through next(err) instead of becoming an unhandled rejection (SDS 7.6).
function asyncHandler(handler) {
  return function wrapped(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
