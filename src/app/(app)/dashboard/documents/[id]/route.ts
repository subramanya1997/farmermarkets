// The organizer preview cookie is scoped to /dashboard. Reuse the private
// download handler here so vendor and admin API requests stay outside preview.
export { GET } from '@/app/api/vendor/documents/[id]/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
