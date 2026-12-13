// sign.js – podpisane linki do PDF-ów zamówień (dla panelu admina i Gelato).
import crypto from 'crypto';
const secret = () => process.env.FILES_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.STRIPE_SECRET_KEY || 'patternto-lokalnie';
export const fileToken = (rel) => crypto.createHmac('sha256', secret()).update(rel).digest('hex').slice(0, 32);
export const signedFileUrl = (base, rel) => `${base}${rel}?t=${fileToken(rel)}`;
export function checkFileToken(rel, t) {
  const good = fileToken(rel);
  return typeof t === 'string' && t.length === good.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(good));
}
