/**
 * Shown inside the dashboard frame while a page loads, so a tap on a tab
 * answers right away. Every dashboard page reads the database on each visit.
 */
export function PageSkeleton() {
  const block = 'animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800';
  return (
    <div className="mx-auto max-w-4xl space-y-4" role="status" aria-label="Loading">
      <div className={`${block} h-7 w-48`} />
      <div className={`${block} h-4 w-72 max-w-full`} />
      <div className={`${block} h-40`} />
      <div className={`${block} h-24`} />
      <div className={`${block} h-24`} />
    </div>
  );
}
