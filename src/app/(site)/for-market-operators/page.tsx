import type { Metadata } from "next";
import { OperatorClaimStart } from "@/components/OperatorClaimStart";
import { OperatorRequestForm } from "@/components/OperatorRequestForm";
import { SITE_FRAME, SITE_FRAME_GUTTER } from "@/lib/ui";

export const revalidate = 86400;

export const metadata: Metadata = {
  title: "For Market Operators - List or Claim Your Farmers Market",
  description:
    "Run a farmers market? Get your market listed in the directory, or claim and correct an existing listing. Free for market operators.",
  alternates: {
    canonical: '/for-market-operators',
  },
  openGraph: {
    title: "For Market Operators - List or Claim Your Farmers Market",
    description:
      "Run a farmers market? Get your market listed in the directory, or claim and correct an existing listing. Free for market operators.",
    url: '/for-market-operators',
  },
};

export default function MarketOperatorsPage() {
  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col">
      <section className="w-full bg-gradient-to-b from-green-50 to-white py-10 dark:from-green-900/20 dark:to-zinc-950 sm:py-14">
        <div className={SITE_FRAME}>
          <div className="mx-auto max-w-3xl">
            <h1 className="mt-1 text-3xl font-bold tracking-tighter sm:text-4xl">
              Manage your market
            </h1>
            <p className="mt-2 text-zinc-600 dark:text-zinc-400 sm:text-lg">
              Free listing updates and vendor tools.
            </p>
            <div className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-5">
              <OperatorClaimStart />
            </div>
          </div>
        </div>
      </section>

      <section id="list-a-market" tabIndex={-1} className="hidden w-full scroll-mt-20 bg-white py-8 target:block dark:bg-zinc-900 sm:py-12">
        <div className={`${SITE_FRAME_GUTTER} mx-auto flex w-full max-w-3xl flex-col gap-10`}>
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Market not listed yet?</h2>
            <p className="mt-1 mb-5 text-sm text-zinc-600 dark:text-zinc-400 sm:text-base">
              Request a listing, then claim it once it’s published.
            </p>
            <OperatorRequestForm />
          </div>
        </div>
      </section>
    </div>
  );
}
