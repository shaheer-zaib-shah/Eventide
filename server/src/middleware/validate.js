// validate(schemas) checks the request shape before the controller runs.
// schemas = { body?, query?, params? }, each a zod schema. On success the parsed
// (trimmed, converted) values replace the raw ones; on failure a ValidationError
// lists every field message so the UI can show it next to the field (SDS 7.5).
const { ValidationError } = require('../errors');

const PARTS = ['params', 'query', 'body'];

function validate(schemas) {
  return function validateRequest(req, res, next) {
    const fields = {};
    const parsed = {};

    for (const part of PARTS) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) {
        parsed[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          const field = issue.path.length ? issue.path.join('.') : part;
          if (!fields[field]) fields[field] = issue.message;
        }
      }
    }

    const names = Object.keys(fields);
    if (names.length) {
      const message = names.length === 1 ? `${names[0]}: ${fields[names[0]]}` : 'Some fields are invalid.';
      return next(new ValidationError(message, { field: names[0], fields }));
    }

    // Express 4 lets us replace body/params; query is a getter, so keep a parsed copy.
    if (parsed.body) req.body = parsed.body;
    if (parsed.params) req.params = parsed.params;
    if (parsed.query) req.validatedQuery = parsed.query;
    return next();
  };
}

module.exports = validate;
