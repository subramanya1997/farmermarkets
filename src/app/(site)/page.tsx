import { HOME_METADATA, HomePage } from "@/components/HomePage";
import { DEFAULT_EXPLORER_VIEW } from "@/lib/explorerInitial";

// Statically rendered and revalidated daily. The dataset is a versioned
// snapshot in the repo, so a 24h window is well inside its update cadence.
export const revalidate = 86400;

export const metadata = HOME_METADATA;

/**
 * The homepage with the general listings in its HTML: what a crawler gets,
 * and a reader with no known place. A browser whose reader the edge can
 * place is served the outline copy instead (`/near/pending`, see
 * src/lib/explorerVariant.ts).
 */
export default function Home() {
  return <HomePage view={DEFAULT_EXPLORER_VIEW} />;
}
