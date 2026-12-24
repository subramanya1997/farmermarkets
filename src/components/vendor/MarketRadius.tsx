'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RADII } from '@/lib/vendorDiscovery';

export function MarketRadius({ radius, onChange, disabled }: {
  radius: number;
  onChange: (radius: number) => void;
  disabled?: boolean;
}) {
  return (
    <Select value={String(radius)} onValueChange={value => onChange(Number(value))} disabled={disabled}>
      <SelectTrigger aria-label="Search radius" className="shrink-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {RADII.map(miles => <SelectItem key={miles} value={String(miles)}>{miles} miles</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
