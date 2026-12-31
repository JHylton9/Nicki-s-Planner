import { Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes } from 'react';
import { DEFAULT_MIN_PASSWORD_LENGTH } from '@convex-dev/auth/methods/username-password';
import { errorCode } from '../data/api.ts';
import { cx } from '../lib/format.ts';
import { toast } from '../state/ui.ts';
import { Button, Field, IconButton, Input } from './ui.tsx';

export function PasswordField({ label, fresh, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: string; /** A new password, so the browser offers to make one. */ fresh?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Field label={label} hint={fresh ? `At least ${DEFAULT_MIN_PASSWORD_LENGTH} characters. A few unrelated words work well.` : undefined}>
        <Input
          required type={shown ? 'text' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} minLength={fresh ? DEFAULT_MIN_PASSWORD_LENGTH : undefined} maxLength={100}
          autoCapitalize="none" autoCorrect="off" spellCheck={false} className={cx('h-12! pr-12!', className)} {...rest}
        />
      </Field>
      <IconButton label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} className="absolute top-[calc(1.45em+0.5rem)] right-0.5 size-11 text-[14.5px]" onClick={() => setShown(!shown)}>{shown ? <EyeOff /> : <Eye />}</IconButton>
    </div>
  );
}

export function RecoveryCode({ code, name }: { code: string; name: string }) {
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`Nicki's Planner recovery code\n\nUsername: ${name}\nCode: ${code}\n\nUse it once, on the sign-in screen under "Forgot your password?".\nKeep it somewhere private.\n`], { type: 'text/plain' }));
    a.download = 'planner-recovery-code.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const copy = () => navigator.clipboard.writeText(code).then(() => toast({ text: 'Code copied' }), () => toast({ text: 'It could not be copied. Select the code and copy it instead.', tone: 'danger' }));
  return (
    <div className="flex flex-col gap-3">
      <output aria-label="Recovery code" className="rounded-md bg-tint px-4 py-4 text-center text-lg font-medium tracking-[0.04em] text-balance break-words select-all">{code}</output>
      <div className="flex flex-wrap gap-2">
        <Button className="flex-1" onClick={() => void copy()}>Copy</Button>
        <Button className="flex-1" onClick={save}>Save as a file</Button>
      </div>
    </div>
  );
}

const MESSAGES: Record<string, string> = {
  USERNAME_TAKEN: 'That username is taken. Try another one.',
  USERNAME_TOO_SHORT: 'Choose a username.',
  USERNAME_TOO_LONG: 'That username is too long.',
  USERNAME_HAS_SURROUNDING_WHITESPACE: 'Remove the space at the start or end of the username.',
  USERNAME_HAS_INVALID_CHARACTERS: 'That username has a character that cannot be used.',
  PASSWORD_TOO_SHORT: `Use at least ${DEFAULT_MIN_PASSWORD_LENGTH} characters for the password.`,
  PASSWORD_TOO_LONG: 'Use at most 100 characters for the password.',
  PASSWORD_HAS_SURROUNDING_WHITESPACE: 'Remove the space at the start or end of the password.',
  PASSWORD_TOO_COMMON: 'That password is one of the first anyone would guess. Choose another.',
  INVALID_CODE: 'That username and recovery code do not match. A code works only once.',
  signups_closed: 'New accounts are closed. Ask the planner’s owner.',
  signups_busy: 'Too many new accounts just now. Please try again in an hour.',
};
const SIGN_IN = new Set(['USER_NOT_FOUND', 'INVALID_CREDENTIALS', 'PASSWORD_TOO_SHORT', 'PASSWORD_TOO_LONG', 'PASSWORD_HAS_SURROUNDING_WHITESPACE']);

/** Plain words for anything the account functions can answer with. */
export function explain(e: { error: string; retryAfterMs?: number; cause?: unknown }, checking?: 'sign-in' | 'password'): string {
  if (e.error === 'RATE_LIMITED') return `Too many tries. Wait ${Math.max(1, Math.ceil((e.retryAfterMs ?? 60_000) / 1000))} seconds, then try again.`;
  if (checking === 'sign-in' && SIGN_IN.has(e.error)) return 'That username and password do not match.';
  if (checking === 'password' && e.error === 'INVALID_CREDENTIALS') return 'That is not your current password.';
  return MESSAGES[e.error] ?? MESSAGES[errorCode(e.cause) ?? ''] ?? 'That did not work. Check your connection and try again.';
}
