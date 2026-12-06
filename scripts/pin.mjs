// Define ou troca o PIN de uma profissional.
// Uso:  npm run pin -- <vi|my|yi> <PIN de 4 a 6 dígitos> [--remote]
// Sem --remote altera a base de dados local (desenvolvimento).
import { execFileSync } from 'node:child_process';
import { webcrypto as crypto } from 'node:crypto';

const [staff, pin, flag] = process.argv.slice(2);
if (!['vi', 'my', 'yi'].includes(staff) || !/^\d{4,6}$/.test(pin ?? '')) {
  console.error('Uso: npm run pin -- <vi|my|yi> <PIN de 4 a 6 dígitos> [--remote]');
  process.exit(1);
}

const ITER = 100_000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, key, 256));
const b64 = (u) => Buffer.from(u).toString('base64');
const hash = `pbkdf2$${ITER}$${b64(salt)}$${b64(bits)}`;

const sql = `INSERT INTO staff_pins (staff, hash) VALUES ('${staff}', '${hash}') ON CONFLICT(staff) DO UPDATE SET hash = excluded.hash; DELETE FROM sessions WHERE staff = '${staff}';`;
execFileSync('npx', ['wrangler', 'd1', 'execute', 'agenda', flag === '--remote' ? '--remote' : '--local', '--command', sql], { stdio: 'inherit' });
console.log(`PIN de ${staff} atualizado${flag === '--remote' ? ' em produção' : ' (local)'}. As sessões abertas dessa pessoa foram fechadas.`);
