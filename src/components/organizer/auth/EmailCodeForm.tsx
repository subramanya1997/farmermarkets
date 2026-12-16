'use client';

import { useEffect, useRef, useState } from 'react';
import { clearSignIn, pendingSignIn, rememberRequest } from './pendingSignIn';
import { Mail } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import { trackEvent } from '@/lib/analytics';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Field,
  FormAlert,
  NETWORK_MESSAGE,
  RATE_LIMIT_MESSAGE,
  SubmitButton,
  TEXT_LINK,
  fieldA11y,
  isRateLimited,
  looksLikeEmail,
  useFieldIds,
} from './FormBits';

const CODE_LENGTH = 6;

interface EmailCodeFormProps {
  /** Validated same-site path to load once signed in. */
  next: string;
  /** Where the form is, for analytics: "claim" or "sign_in". */
  surface: 'claim' | 'sign_in';
}

/**
 * Passwordless sign-in: email, then the 6 digit code we send to it. The first
 * code for a new address creates the organizer account. After signing in the
 * page at `next` loads fresh, so the server sees the new session.
 */
export function EmailCodeForm({ next, surface }: EmailCodeFormProps) {
  const ids = useFieldIds(['email', 'code'] as const);
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [resent, setResent] = useState(false);
  const [resending, setResending] = useState(false);
  const [expires, setExpires] = useState(0);
  const [pending, setPending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const saved = pendingSignIn();
      if (saved && emailRef.current && !emailRef.current.value) {
        setEmail(saved.email);
        setExpires(saved.expires);
        setStep('code');
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (step === 'code' && !pending) codeRef.current?.select();
  }, [step, pending]);

  const sendCode = async (resend = false) => {
    setError(null);
    setResent(false);
    const address = email.trim();
    if (!looksLikeEmail(address)) {
      setFieldError(address ? 'That email address does not look right.' : 'Enter your email address.');
      document.getElementById(ids.email)?.focus();
      return;
    }
    setFieldError(undefined);
    setPending(true);
    setResending(resend);
    try {
      const { error: sendError } = await authClient.emailOtp.sendVerificationOtp({ email: address, type: 'sign-in' });
      if (sendError) {
        setError(isRateLimited(sendError) ? RATE_LIMIT_MESSAGE : 'We could not send a code. Try again in a moment.');
        return;
      }
      trackEvent('organizer_code_requested', { surface, resend });
      setFieldError(undefined);
      setCode('');
      setStep('code');
      setExpires(rememberRequest(address));
      setResent(resend);
    } catch {
      setError(NETWORK_MESSAGE);
    } finally {
      setPending(false);
      setResending(false);
    }
  };

  const verify = async (entered = code) => {
    setError(null);
    setResent(false);
    const digits = entered.replace(/\D/g, '');
    if (digits.length !== CODE_LENGTH) {
      setFieldError(`Enter the ${CODE_LENGTH} digit code from the email.`);
      codeRef.current?.focus();
      return;
    }
    setPending(true);
    let navigating = false;
    try {
      const { error: signInError } = await authClient.signIn.emailOtp({ email: email.trim(), otp: digits });
      if (signInError) {
        if (isRateLimited(signInError)) setError(RATE_LIMIT_MESSAGE);
        else if (signInError.code === 'OTP_EXPIRED') setError('That code has expired. Send a new one.');
        else if (signInError.code === 'TOO_MANY_ATTEMPTS') setError('Too many wrong tries for that code. Send a new one.');
        else setError('That code is not right. Check the email and try again.');
        return;
      }
      clearSignIn();
      trackEvent('organizer_signed_in', { surface, method: 'email_code' });
      navigating = true;
      // A full load, so every server component sees the new session cookie.
      window.location.assign(next);
    } catch {
      setError(NETWORK_MESSAGE);
    } finally {
      if (!navigating) setPending(false);
    }
  };

  if (step === 'email') {
    return (
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) void sendCode();
        }}
      >
        {error ? <FormAlert>{error}</FormAlert> : null}
        <Field id={ids.email} label="Email" error={fieldError}>
          <Input
            {...fieldA11y(ids.email, fieldError)}
            ref={emailRef}
            name="email"
            placeholder="you@example.com"
            type="email"
            readOnly={pending}
            inputMode="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(null);
              setFieldError(undefined);
            }}
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            autoFocus
            className="h-11 sm:h-10"
          />
        </Field>
        <SubmitButton pending={pending} label="Email me a code" pendingLabel="Sending..." />
        <p className="text-xs text-zinc-500 dark:text-zinc-400">New here? Your first code creates your account.</p>
      </form>
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending) void verify();
      }}
    >
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300">
          <Mail aria-hidden="true" className="size-5" />
        </span>
        <div role="status" className="min-w-0 text-sm">
          <p className="font-semibold">{resent ? 'New code sent' : 'Check your email'}</p>
          <p className="break-all text-zinc-600 dark:text-zinc-400">{email.trim()}</p>
        </div>
        <button
          type="button"
          className={TEXT_LINK + ' ml-auto min-h-11 text-sm'}
          disabled={pending}
          aria-label="Change email"
          onClick={() => {
            clearSignIn();
            setCode('');
            setError(null);
            setResent(false);
            setFieldError(undefined);
            setStep('email');
            requestAnimationFrame(() => emailRef.current?.select());
          }}
        >
          Change
        </button>
      </div>
      {error ? <FormAlert>{error}</FormAlert> : null}
      <Field id={ids.code} label="6-digit code" error={fieldError}>
        <Input
          {...fieldA11y(ids.code, fieldError)}
          ref={codeRef}
          name="code"
          placeholder="••••••"
          enterKeyHint="go"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          readOnly={pending}
          value={code}
          onChange={(event) => {
            const next = event.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
            setCode(next);
            setError(null);
            setFieldError(undefined);
            // Typed, pasted or filled from the email: sign in as soon as all six digits are there.
            if (!pending && next.length === CODE_LENGTH) void verify(next);
          }}
          className="h-12 text-center font-mono text-xl tracking-[0.4em] sm:h-12"
        />
      </Field>
      <SubmitButton pending={pending} label="Sign in" pendingLabel={resending ? 'Sending...' : 'Checking...'} />
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
        <span className="text-zinc-600 dark:text-zinc-400">
          Expires at {new Date(expires).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        </span>
        <Button type="button" variant="link" disabled={pending} onClick={() => void sendCode(true)} className={TEXT_LINK + ' min-h-11 px-0'}>
          Resend code
        </Button>
      </div>
    </form>
  );
}
