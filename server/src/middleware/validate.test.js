// Middleware tests (Module 1), beside the file they test.

const { z } = require('zod');
const validate = require('./validate');

const { ValidationError } = require('../errors');

// Runs a middleware with a fake request and returns what it passed to next().
function run(middleware, req) {
  let passed;
  const res = { setHeader: jest.fn() };
  middleware(req, res, (err) => {
    passed = err;
  });
  return { passed, res };
}

describe('validate()', () => {
  const schema = {
    body: z.object({
      email: z.string().trim().email('must be a valid e-mail'),
      age: z.coerce.number().int().min(18, 'must be at least 18'),
    }),
  };

  test('passes valid input on, trimmed and converted', () => {
    const req = { body: { email: '  a@b.pk ', age: '20' } };
    const { passed } = run(validate(schema), req);
    expect(passed).toBeUndefined();
    expect(req.body).toEqual({ email: 'a@b.pk', age: 20 });
  });

  test('one bad field -> ValidationError naming the field', () => {
    const { passed } = run(validate(schema), { body: { email: 'nope', age: 20 } });
    expect(passed).toBeInstanceOf(ValidationError);
    expect(passed.message).toBe('email: must be a valid e-mail');
    expect(passed.details).toEqual({ field: 'email', fields: { email: 'must be a valid e-mail' } });
  });

  test('several bad fields -> every field message listed', () => {
    const { passed } = run(validate(schema), { body: { email: 'nope', age: 5 } });
    expect(passed.message).toBe('Some fields are invalid.');
    expect(Object.keys(passed.details.fields)).toEqual(['email', 'age']);
  });

  test('missing body is treated as empty, not a crash', () => {
    const { passed } = run(validate(schema), {});
    expect(passed).toBeInstanceOf(ValidationError);
  });

  test('parsed query is kept on req.validatedQuery', () => {
    const req = { query: { page: '2' } };
    run(validate({ query: z.object({ page: z.coerce.number() }) }), req);
    expect(req.validatedQuery).toEqual({ page: 2 });
  });
});

