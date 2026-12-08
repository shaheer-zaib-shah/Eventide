// "Build" for a plain-JavaScript server: there is nothing to compile, so this
// checks that every source file parses (node --check) and fails on the first error.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const folders = ['src', 'scripts'];
let count = 0;

for (const folder of folders) {
  for (const file of fs.readdirSync(path.join(root, folder), { recursive: true })) {
    if (!file.endsWith('.js')) continue;
    execFileSync(process.execPath, ['--check', path.join(root, folder, file)], { stdio: 'inherit' });
    count += 1;
  }
}

console.log(`build ok: ${count} files checked`);
