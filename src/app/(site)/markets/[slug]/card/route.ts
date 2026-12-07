import Image from '../opengraph-image';

/**
 * The market's share card at a URL we choose: `/markets/<slug>/card`.
 *
 * The LocalBusiness JSON-LD `image` needs a URL that can be written down at
 * render time. The `opengraph-image` file next door cannot give one: because
 * the page sits in the `(site)` route group, Next serves that file at
 * `/markets/<slug>/opengraph-image-<hash>`, and the plain
 * `/markets/<slug>/opengraph-image` answers 404. This route draws the same
 * card under a stable name. `og:image` still comes from the file convention.
 *
 * The CDN keeps each card for a day, matching `revalidate` on the image file.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const card = await Image({ params });
  return new Response(card.body, {
    status: card.status,
    headers: {
      'content-type': 'image/png',
      'cache-control': 'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800',
    },
  });
}
