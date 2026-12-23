import { notFound } from "next/navigation";
import { MARKETS_INDEX_METADATA, MarketsIndex } from "@/components/MarketsIndex";
import { explorerViewForPlace } from "@/lib/explorerInitial";
import { PENDING_PLACE } from "@/lib/explorerVariant";

/**
 * Page 1 of the market index, rendered for one place. Served as `/markets`
 * by `src/proxy.ts`, never under this address (src/lib/explorerVariant.ts).
 */
export const revalidate = 86400;

export const metadata = MARKETS_INDEX_METADATA;

export function generateStaticParams() {
  return [{ place: PENDING_PLACE }];
}

export default async function MarketsNear({ params }: { params: Promise<{ place: string }> }) {
  const { place } = await params;
  const view = explorerViewForPlace(place);
  if (!view) notFound();
  return <MarketsIndex page={1} view={view} />;
}
