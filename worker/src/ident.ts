const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The player id from the `pid` cookie, or a fresh one with the Set-Cookie header to send. */
export function playerId(req: Request): { pid: string; setCookie?: string } {
  const m = /(?:^|;\s*)pid=([^;]+)/.exec(req.headers.get('cookie') ?? '');
  if (m && UUID.test(m[1])) return { pid: m[1] };
  const pid = crypto.randomUUID();
  return { pid, setCookie: `pid=${pid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${400 * 86400}` };
}

export async function ipHash(req: Request, day: string, salt: string | undefined): Promise<string> {
  if (!salt) { console.warn('SALT is not set: run `wrangler secret put SALT` before going live'); salt = 'insecure-local-dev-salt'; }
  const ip = req.headers.get('CF-Connecting-IP') ?? '0.0.0.0';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ip}|${day}|${salt}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
