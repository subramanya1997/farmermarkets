/**
 * True on connections where an unrequested download is not a favour:
 * Save-Data is on, or the browser reports a 2G link. Browser only.
 */
export function onConstrainedConnection(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(connection?.saveData) || /(^|-)2g$/.test(connection?.effectiveType ?? '');
}
