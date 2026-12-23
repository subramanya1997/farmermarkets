import { MARKETS_INDEX_METADATA, MarketsIndex } from "@/components/MarketsIndex";
import { DEFAULT_EXPLORER_VIEW } from "@/lib/explorerInitial";

/**
 * Page 1 of the market index.
 *
 * This route reads no `searchParams`, so it stays fully static and is
 * revalidated daily like the rest of the site. Pages 2+ live at
 * `/markets/page/[n]` for exactly that reason: a `?page=` query would force
 * every request through dynamic rendering.
 *
 * A request the edge can place is served from the copy rendered for that
 * place instead (`/near/[place]/markets`, see src/lib/explorerVariant.ts).
 */
export const revalidate = 86400;

export const metadata = MARKETS_INDEX_METADATA;

export default async function MarketsPage() {
  return <MarketsIndex page={1} view={DEFAULT_EXPLORER_VIEW} />;
}
