'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GREEN_BUTTON } from './bits';

export function PrintButton() {
  return (
    <div className="market-controls">
      <Button type="button" className={GREEN_BUTTON} onClick={() => window.print()}>
        <Printer aria-hidden="true" />
        Print
      </Button>
    </div>
  );
}
