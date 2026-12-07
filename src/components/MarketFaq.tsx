import { FaqSection } from '@/components/FaqSection';
import type { MarketFaq as MarketFaqItem } from '@/lib/schema';

interface MarketFaqProps {
  /** Built by `marketFaqs()` — the same list the page's FAQPage node mirrors. */
  faqs: MarketFaqItem[];
}

/**
 * The per-market FAQ block.
 *
 * Answer engines read visible HTML on a direct fetch and never execute the
 * JSON-LD, so an answer has to be in the text of the page. The questions come
 * from `marketFaqs(market)`, which asks only what research on this one market
 * can answer (parking, transit, pets, benefit programs, its published
 * schedule). It no longer reads the address, hours or payment fields back as
 * questions, so most listings have no FAQ and this component renders nothing.
 *
 * Presentation is `FaqSection`, the site-wide `<details>` block shared with
 * the homepage, city pages and topic pages: collapsed answers are still in the
 * HTML for crawlers and answer engines, and it needs no client JavaScript on
 * 8,807 static pages.
 */
export function MarketFaq({ faqs }: MarketFaqProps) {
  if (!faqs.length) return null;

  return (
    <div className="mt-6 sm:mt-8">
      <FaqSection headingId="market-faq-heading"
      headingClassName="text-lg sm:text-xl font-semibold tracking-tight" items={faqs} />
    </div>
  );
}
