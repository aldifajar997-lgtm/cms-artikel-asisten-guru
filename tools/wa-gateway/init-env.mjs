import crypto from 'node:crypto';
import fs from 'node:fs';

if (fs.existsSync('.env')) {
  console.log('.env sudah ada, tidak ditimpa.');
} else {
  const key = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync('.env', `PORT=3001\nAPI_SECRET=${key}\nLOG_LEVEL=info\n`);
  console.log('.env dibuat dengan API_SECRET acak.');
}
