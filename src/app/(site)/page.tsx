import { HOME_METADATA, HomePage } from "@/components/HomePage";
import { DEFAULT_EXPLORER_VIEW } from "@/lib/explorerInitial";

// Statically rendered and revalidated daily. The dataset is a versioned
// snapshot in the repo, so a 24h window is well inside its update cadence.
export const revalidate = 86400;

export const metadata = HOME_METADATA;

/**
 * The homepage as a reader with no known place gets it. A request the edge
 * can place is served from the copy rendered for that place instead
 * (`/near/[place]`, see src/lib/explorerVariant.ts).
 */
export default function Home() {
  return <HomePage view={DEFAULT_EXPLORER_VIEW} />;
}
