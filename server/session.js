// Stateless, tamper-proof sessions: the session object is encrypted + authenticated
// (AES-256-GCM) into the cookie itself, so no session store is needed.
import crypto from 'node:crypto';

export function createSessions(secret) {
  const key = crypto.createHash('sha256').update(String(secret)).digest();
  return {
    seal(obj) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', key, iv);
      const enc = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64url');
    },
    open(str) {
      if (!str) return null;
      try {
        const b = Buffer.from(str, 'base64url');
        const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
        d.setAuthTag(b.subarray(12, 28));
        const obj = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
        if (!obj || (obj.exp && obj.exp < Date.now())) return null;
        return obj;
      } catch {
        return null;
      }
    },
  };
}
