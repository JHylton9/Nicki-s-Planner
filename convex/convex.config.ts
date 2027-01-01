import auth from '@convex-dev/auth/convex.config.js';
import authApple from '@convex-dev/auth/components/apple/convex.config.js';
import authGoogle from '@convex-dev/auth/components/google/convex.config.js';
import authPassword from '@convex-dev/auth/components/password/convex.config.js';
import authUsername from '@convex-dev/auth/components/username/convex.config.js';
import rateLimiter from '@convex-dev/rate-limiter/convex.config.js';
import { defineApp } from 'convex/server';
import { v } from 'convex/values';

/**
 * Google and Apple need these keys, but the planner has to run before they are set. So each is declared only once it
 * exists, and stands in as `off` until then. This is read when deploying: after setting keys, deploy again.
 */
const KEYS = ['AUTH_GOOGLE_CLIENT_ID', 'AUTH_GOOGLE_CLIENT_SECRET', 'AUTH_APPLE_CLIENT_ID', 'AUTH_APPLE_TEAM_ID', 'AUTH_APPLE_KEY_ID', 'AUTH_APPLE_PRIVATE_KEY'] as const;
const app = defineApp({ env: Object.fromEntries(KEYS.filter((k) => process.env[k]).map((k) => [k, v.string()])) });
const key = (name: (typeof KEYS)[number]) => (process.env[name] ? app.env[name] : 'off');

app.use(auth);
app.use(authPassword);
app.use(authUsername);
app.use(authGoogle, { httpPrefix: '/oauth/google', env: { CLIENT_ID: key('AUTH_GOOGLE_CLIENT_ID'), CLIENT_SECRET: key('AUTH_GOOGLE_CLIENT_SECRET') } });
app.use(authApple, {
  httpPrefix: '/oauth/apple',
  env: { CLIENT_ID: key('AUTH_APPLE_CLIENT_ID'), TEAM_ID: key('AUTH_APPLE_TEAM_ID'), KEY_ID: key('AUTH_APPLE_KEY_ID'), PRIVATE_KEY: key('AUTH_APPLE_PRIVATE_KEY') },
});
app.use(rateLimiter);
export default app;
