const { copyFileSync, cpSync, mkdirSync, rmSync } = require('node:fs');
const { resolve } = require('node:path');

const root = resolve(__dirname, '..');
const output = resolve(root, 'dist');
const files = [
  'index.html',
  'mobile-prototype.html',
  'styles.css',
  'app.js',
  'bootcamp-database.js',
  'counseling-audio.js',
  'student-report.js',
];

rmSync(output, { recursive: true, force: true });
mkdirSync(output);

for (const file of files) {
  copyFileSync(resolve(root, file), resolve(output, file));
}
cpSync(resolve(root, 'assets'), resolve(output, 'assets'), { recursive: true });
