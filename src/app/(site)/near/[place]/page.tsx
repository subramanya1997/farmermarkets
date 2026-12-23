import { notFound } from "next/navigation";
import { HOME_METADATA, HomePage } from "@/components/HomePage";
import { explorerViewForPlace } from "@/lib/explorerInitial";
import { PENDING_PLACE } from "@/lib/explorerVariant";

/**
 * The homepage, rendered for one place.
 *
 * Never opened by this address: `src/proxy.ts` serves `/` from here when it
 * can tell where a request comes from, and refuses `/near/...` asked for by
 * name (see src/lib/explorerVariant.ts). Each place is rendered on its first
 * request and then kept for a day like the rest of the site.
 */
export const revalidate = 86400;

export const metadata = HOME_METADATA;

/** Only the outline copy is built ahead; a place is built when its first reader arrives. */
export function generateStaticParams() {
  return [{ place: PENDING_PLACE }];
}

export default async function HomeNear({ params }: { params: Promise<{ place: string }> }) {
  const { place } = await params;
  const view = explorerViewForPlace(place);
  if (!view) notFound();
  return <HomePage view={view} />;
}
