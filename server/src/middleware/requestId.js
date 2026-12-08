// Gives every request a short ID, returned in the X-Request-Id header and in
// error bodies, so a user's error report can be matched to the server log.
const crypto = require('crypto');

function requestId(req, res, next) {
  req.id = crypto.randomBytes(4).toString('hex');
  res.setHeader('X-Request-Id', req.id);
  next();
}

module.exports = requestId;
