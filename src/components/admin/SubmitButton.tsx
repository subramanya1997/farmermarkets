'use client';

import type { ComponentProps, ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * A submit button for a plain server-action form (the preview links): it
 * shows a spinner and blocks a second tap while the action runs.
 */
export function SubmitButton({
  children,
  icon,
  disabled,
  ...props
}: Omit<ComponentProps<typeof Button>, 'type'> & { icon?: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button {...props} type="submit" disabled={pending || disabled} aria-busy={pending || undefined}>
      {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : icon}
      {children}
    </Button>
  );
}
