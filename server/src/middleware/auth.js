// authenticate: reads "Authorization: Bearer <JWT>" and sets req.user to the
// right User subclass (Admin, Organizer, ...). authorize(...roles): allows only
// those roles. Every protected route uses both (FR-UM-06, NFR-06).
const { AuthError, ForbiddenError } = require('../errors');

function bearerToken(req) {
  const header = req.get('Authorization') || '';
  const [scheme, token] = header.split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

function authenticate({ authService }) {
  return async function authenticateRequest(req, res, next) {
    try {
      const token = bearerToken(req);
      if (!token) throw new AuthError('Please log in.', { reason: 'TOKEN_MISSING' });
      req.user = await authService.authenticateToken(token);
      next();
    } catch (err) {
      next(err);
    }
  };
}

// For public pages that show more to a logged-in user (e.g. an organizer's own
// draft): no header -> carry on as a visitor; a header -> it must be valid.
function optionalAuthenticate({ authService }) {
  const required = authenticate({ authService });
  return function optionalAuthenticateRequest(req, res, next) {
    if (!req.get('Authorization')) return next();
    return required(req, res, next);
  };
}

function authorize(...roles) {
  const allowed = new Set(roles);
  return function authorizeRole(req, res, next) {
    if (!req.user) return next(new AuthError('Please log in.'));
    if (!allowed.has(req.user.getRole())) {
      return next(new ForbiddenError('Your role is not allowed to do this.'));
    }
    return next();
  };
}

module.exports = { authenticate, optionalAuthenticate, authorize, bearerToken };
