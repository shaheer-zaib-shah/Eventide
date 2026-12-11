// The single creation scripts must always equal the module files joined in order.
const fs = require('fs');
const path = require('path');
const { build, OUTPUTS, DATABASE_DIR } = require('./build-schema');

const read = (file) => fs.readFileSync(path.join(DATABASE_DIR, file), 'utf8').replace(/\r\n/g, '\n');

test.each(Object.entries(OUTPUTS))('database/%s is up to date (run `npm run db:build-schema` if not)', (folder, file) => {
  expect(read(file)).toBe(build(folder));
});

test('schema.sql holds every module file, in order', () => {
  const sql = read('schema.sql');
  const names = fs.readdirSync(path.join(DATABASE_DIR, 'schema')).filter((n) => n.endsWith('.sql')).sort();
  const positions = names.map((n) => sql.indexOf(`-- >>> schema/${n}`));
  expect(positions.every((p) => p > 0)).toBe(true);
  expect([...positions].sort((a, b) => a - b)).toEqual(positions);
});
