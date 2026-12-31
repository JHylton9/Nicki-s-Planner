import { createRemoteJWKSet, customFetch, jwtVerify, SignJWT } from 'jose';

export interface User {
  id: string;
  email: string;
  name: string;
}
export interface Env {
  secret: Uint8Array;
  secure: boolean;
  now: number;
}

const SESSION_DAYS = 30;
const OAUTH_SECONDS = 600;
const COOKIE = 'planner';
const OAUTH_COOKIE = 'planner-oauth';

const cookieName = (name: string, secure: boolean) => (secure ? `__Host-${name}` : name);
const cookie = (name: string, value: string, maxAge: number, secure: boolean) =>
  `${cookieName(name, secure)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
const readCookie = (request: Request, name: string) =>
  request.headers.get('cookie')?.split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? null;

const seal = (claims: Record<string, unknown>, purpose: string, seconds: number, env: Env) => {
  const at = Math.floor(env.now / 1000);
  return new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).setAudience(purpose).setIssuedAt(at).setExpirationTime(at + seconds).sign(env.secret);
};
const open = async (token: string | null, purpose: string, env: Env) => {
  if (!token) return null;
  try {
    return (await jwtVerify(token, env.secret, { algorithms: ['HS256'], audience: purpose, currentDate: new Date(env.now) })).payload;
  } catch {
    return null;
  }
};

export async function sessionCookie(user: User, env: Env): Promise<string> {
  const token = await seal({ sub: user.id, email: user.email, name: user.name }, 'session', SESSION_DAYS * 86_400, env);
  return cookie(COOKIE, token, SESSION_DAYS * 86_400, env.secure);
}
export const clearCookie = (secure: boolean) => cookie(COOKIE, '', 0, secure);

export async function readSession(request: Request, env: Env): Promise<{ user: User; stale: boolean } | null> {
  const p = await open(readCookie(request, cookieName(COOKIE, env.secure)), 'session', env);
  if (!p?.sub) return null;
  return { user: { id: p.sub, email: String(p.email), name: String(p.name) }, stale: env.now / 1000 - p.iat! > 86_400 };
}

const base64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** Sign in with Vercel: https://vercel.com/docs/sign-in-with-vercel */
export function vercelSignIn(clientId: string, clientSecret: string, fetcher: typeof fetch) {
  const keys = createRemoteJWKSet(new URL('https://vercel.com/.well-known/jwks'), { [customFetch]: fetcher });
  const callback = (origin: string) => `${origin}/api/auth/callback`;

  return {
    async begin(origin: string, env: Env) {
      const [state, nonce, verifier] = [random(), random(), random()];
      const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      const to = new URL('https://vercel.com/oauth/authorize');
      to.search = new URLSearchParams({
        client_id: clientId, redirect_uri: callback(origin), response_type: 'code', scope: 'openid email profile',
        state, nonce, code_challenge: challenge, code_challenge_method: 'S256',
      }).toString();
      return { location: to.href, cookie: cookie(OAUTH_COOKIE, await seal({ state, nonce, verifier }, 'oauth', OAUTH_SECONDS, env), OAUTH_SECONDS, env.secure) };
    },

    /** The verified person, or an error when anything about the reply is off. */
    async finish(request: Request, origin: string, env: Env): Promise<User & { verified: boolean }> {
      const query = new URL(request.url).searchParams;
      const code = query.get('code');
      const started = await open(readCookie(request, cookieName(OAUTH_COOKIE, env.secure)), 'oauth', env);
      if (!code || !started || query.get('state') !== started.state) throw new Error('sign-in state did not match');

      const reply = await fetcher('https://api.vercel.com/login/oauth/token', {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, code,
          code_verifier: String(started.verifier), redirect_uri: callback(origin),
        }),
      });
      if (!reply.ok) throw new Error(`token endpoint answered ${reply.status}`);
      const tokens = (await reply.json()) as { access_token: string; id_token: string };
      const { payload } = await jwtVerify(tokens.id_token, keys, { issuer: 'https://vercel.com', audience: clientId, currentDate: new Date(env.now) });
      if (payload.nonce !== started.nonce) throw new Error('nonce did not match');

      const info = await fetcher('https://api.vercel.com/login/oauth/userinfo', { method: 'POST', headers: { authorization: `Bearer ${tokens.access_token}` } });
      if (!info.ok) throw new Error(`userinfo endpoint answered ${info.status}`);
      const who = (await info.json()) as { sub: string; email?: string; email_verified?: boolean; name?: string };
      if (!payload.sub || who.sub !== payload.sub) throw new Error('user did not match');
      return { id: who.sub, email: who.email ?? '', name: who.name || who.email || '', verified: who.email_verified === true };
    },
    clear: (secure: boolean) => cookie(OAUTH_COOKIE, '', 0, secure),
  };
}
