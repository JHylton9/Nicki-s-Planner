import { createApp } from './app.ts';
import { neonDb } from './db.ts';

const env = process.env;

/** The deployed app. Every function under api/ is this one handler. */
export default {
  fetch: createApp({
    db: env.DATABASE_URL ? neonDb(env.DATABASE_URL) : null,
    config: {
      clientId: env.VERCEL_APP_CLIENT_ID,
      clientSecret: env.VERCEL_APP_CLIENT_SECRET,
      sessionSecret: env.SESSION_SECRET,
      allowedEmails: env.ALLOWED_EMAILS,
    },
  }),
};
