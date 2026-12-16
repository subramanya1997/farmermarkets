import type { ReactNode } from 'react';

interface AuthShellProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Links under the form, like "New here? Create an account". */
  footer?: ReactNode;
}

/**
 * The narrow column every organizer auth page sits in. The page background,
 * wordmark and centering come from `src/app/(auth)/layout.tsx`.
 */
export function AuthShell({ title, description, children, footer }: AuthShellProps) {
  return (
    <div className="w-full max-w-md">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      {description ? <p className="mt-2 text-zinc-600 dark:text-zinc-400">{description}</p> : null}
      <div className="mt-6">
        {children}
      </div>
      {footer ? <div className="mt-6 space-y-2 text-sm text-zinc-600 dark:text-zinc-400">{footer}</div> : null}
    </div>
  );
}
