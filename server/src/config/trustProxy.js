// Reads TRUST_PROXY for Express's 'trust proxy' setting, so req.ip is the
// visitor's address (used by the login rate limit), not a proxy's.
// Unset: only proxies on this machine (Vite in development).
// "true"/"false", a hop count ("2"), or names/addresses ("loopback, 10.0.0.0/8").
function parseTrustProxy(value) {
  if (value === undefined || value.trim() === '') return 'loopback';
  const v = value.trim();
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

module.exports = { parseTrustProxy };
