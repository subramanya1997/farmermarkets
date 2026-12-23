import { notFound } from "next/navigation";
import { HOME_METADATA, HomePage } from "@/components/HomePage";
import { explorerViewForPlace } from "@/lib/explorerInitial";
import { PENDING_PLACE } from "@/lib/explorerVariant";

/**
 * The homepage's outline copy: no cards, for a reader whose own first screen
 * is fetched beside the page, or a request that opens on a search.
 *
 * Never opened by this address: `src/proxy.ts` serves `/` from here and
 * refuses `/near/...` asked for by name. The route can also render the
 * homepage for one place, which is switched off below: see
 * src/lib/explorerVariant.ts for why.
 */
export const revalidate = 86400;

export const metadata = HOME_METADATA;

/** Only the outline copy exists. */
export function generateStaticParams() {
  return [{ place: PENDING_PLACE }];
}

/** Nothing is rendered when a request arrives: a place that was not built with the site is a 404. */
export const dynamicParams = false;

export default async function HomeNear({ params }: { params: Promise<{ place: string }> }) {
  const { place } = await params;
  const view = explorerViewForPlace(place);
  if (!view) notFound();
  return <HomePage view={view} />;
}
