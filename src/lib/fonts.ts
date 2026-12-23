import { Fraunces } from "next/font/google";

/**
 * The display serif, used for headlines only. Body copy stays in the
 * site-wide Inter so the blog still reads as part of the directory.
 *
 * A page whose headline is set in it (the blog, the newsletter notices)
 * imports this file, and the browser fetches the font as soon as it has the
 * page's stylesheet. A component that sits in the site-wide layout or far
 * down a page must not import it directly, or every page fetches a font most
 * readers never see: those use `useDisplaySerif`
 * (src/hooks/useDisplaySerif.ts), which loads it when the heading is about
 * to show.
 *
 * Not preloaded, for the same reason: Next adds the preload to every route
 * that can reach this file, including through that lazy import, and the
 * preload put 120 KB ahead of the scripts on every page of the site.
 *
 * Only the optical-size axis is asked for, which the browser applies by
 * itself at headline sizes. The softness axis the site never set made the
 * file almost twice as large (120 KB against 67 KB) for the same letters.
 */
export const displaySerif = Fraunces({
  subsets: ["latin"],
  axes: ["opsz"],
  display: "swap",
  preload: false,
});
