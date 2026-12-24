import type { SetupChecklist } from '@/lib/setupChecklist';

type Intake = Pick<SetupChecklist, 'accepting' | 'season' | 'shared'>;

export function homeAction({ intake, waiting, hasRoster, checkInToday, unassigned }: {
  intake: Intake;
  waiting: number;
  hasRoster: boolean;
  checkInToday: boolean;
  unassigned: boolean;
}) {
  const { accepting, season, shared } = intake;
  const query = new URLSearchParams();
  if (season?.next) query.set('season', 'next');
  if (season?.paused || (season?.hasDates && (season.draft || season.window === 'open'))) {
    query.set('tab', 'application');
  }
  const editor = '/season' + (query.size ? '?' + query : '');
  const active = Boolean(hasRoster || waiting || shared);
  const draft = Boolean(season?.draft);
  const open = accepting && !draft && !season?.paused && (!season || season.window === 'open');
  const setup = draft || (open && !season?.published && !active);
  const action = checkInToday ? 'checkin'
    : waiting ? 'review'
    : unassigned ? 'assign'
    : !accepting ? 'checklist'
    : setup || !open ? 'season'
    : !active ? 'share'
    : 'none';
  return { editor, action, active, open, setup };
}
