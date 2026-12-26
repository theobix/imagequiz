import fs from 'fs';
import os from 'os';
import path from 'path';
import selfsigned from 'selfsigned';

/**
 * A self-signed certificate for the game server, so phones open it over HTTPS (browsers only
 * allow a page to use the camera on a secure page). Kept on disk, so each phone only has to
 * accept it once; made again when the PC gets a new network address.
 */
export interface Tls {
  key: string;
  cert: string;
}

interface Stored extends Tls {
  ips: string[];
  expires: number;
}

/** All IPv4 addresses of this PC (the certificate has to name the one phones connect to). */
function addresses(): string[] {
  const out = new Set(['127.0.0.1']);
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs ?? []) if (a.family === 'IPv4') out.add(a.address);
  }
  return [...out].sort();
}

export async function loadTls(dir: string): Promise<Tls | null> {
  const file = path.join(dir, 'tls.json');
  const ips = addresses();
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8')) as Stored;
    // Still valid for a month and names every current address: keep it (no new warning on phones).
    if (s.key && s.cert && s.expires > Date.now() + 30 * 864e5 && ips.every((ip) => s.ips.includes(ip))) return s;
  } catch {
    // none yet, or unreadable: make a new one
  }
  try {
    const notAfterDate = new Date(Date.now() + 5 * 365 * 864e5);
    const pems = await selfsigned.generate([{ name: 'commonName', value: 'Bildequiz' }], {
      keySize: 2048,
      algorithm: 'sha256',
      notAfterDate,
      extensions: [
        { name: 'basicConstraints', cA: false },
        { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
        { name: 'extKeyUsage', serverAuth: true },
        {
          name: 'subjectAltName',
          altNames: [{ type: 2 as const, value: 'localhost' }, ...ips.map((ip) => ({ type: 7 as const, ip }))],
        },
      ],
    });
    const s: Stored = { key: pems.private, cert: pems.cert, ips, expires: notAfterDate.getTime() };
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(s));
    return s;
  } catch (e) {
    console.warn('Could not make a certificate; phones will use plain http (no live camera).', e);
    return null;
  }
}
