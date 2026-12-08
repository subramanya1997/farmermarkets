/** The stall desk's tabs. A plain module so the server page can read `?tab=` and the client component can switch. */
export const STALL_TABS = ['checkin', 'assign', 'layout'] as const;
export type StallTab = (typeof STALL_TABS)[number];

export function readStallTab(value: string | string[] | undefined): StallTab | null {
  const tab = Array.isArray(value) ? value[0] : value;
  return (STALL_TABS as readonly string[]).includes(tab ?? '') ? (tab as StallTab) : null;
}
