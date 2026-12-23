const { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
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
const gmailClientId = process.env.GMAIL_OAUTH_CLIENT_ID?.trim();
if (gmailClientId && !/^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/.test(gmailClientId)) {
  throw new Error('GMAIL_OAUTH_CLIENT_ID must be a Google OAuth web client ID.');
}

rmSync(output, { recursive: true, force: true });
mkdirSync(output);

for (const file of files) {
  copyFileSync(resolve(root, file), resolve(output, file));
}
if (gmailClientId) {
  const indexPath = resolve(output, 'index.html');
  const index = readFileSync(indexPath, 'utf8');
  writeFileSync(indexPath, index.replace(/(name="pnu-gmail-client-id" content=")[^"]*/, (_, attribute) => attribute + gmailClientId));
}
cpSync(resolve(root, 'assets'), resolve(output, 'assets'), { recursive: true });
