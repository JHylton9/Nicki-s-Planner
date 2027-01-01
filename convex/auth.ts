import { setupApple } from '@convex-dev/auth/methods/apple/server';
import { setupGoogle } from '@convex-dev/auth/methods/google/server';
import { setupUsernamePassword } from '@convex-dev/auth/methods/username-password/server';
import { components, internal } from './_generated/api.js';
import { core } from './lib/core.ts';

export const { signOut, refreshSession, isAuthenticated } = core;

export const { signUpWithUsernamePassword, signInWithUsernamePassword, changePassword } = setupUsernamePassword(core, {
  component: components.authPassword,
  usernameComponent: components.authUsername,
}).attachUserCallbacks({ createUser: internal.users.createUser });

/** Where Google and Apple may send people back to. For a custom address, set SITE_ORIGINS (separated by commas) and deploy. */
const onThisComputer = /^http:\/\/(127\.0\.0\.1|localhost)/.test(process.env.CONVEX_CLOUD_URL ?? '');
const allowedRedirectOrigins = [
  'https://planner-nu-amber.vercel.app',
  ...(process.env.SITE_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  ...(onThisComputer ? ['http://127.0.0.1:5173', 'http://127.0.0.1:4173', 'http://localhost:5173'] : []),
];

export const { startSignInWithGoogle, completeSignInWithGoogle } = setupGoogle(core, { component: components.authGoogle, allowedRedirectOrigins })
  .attachUserCallbacks({ createUser: internal.users.createGoogleUser });
export const { startSignInWithApple, completeSignInWithApple } = setupApple(core, { component: components.authApple, allowedRedirectOrigins })
  .attachUserCallbacks({ createUser: internal.users.createAppleUser });
