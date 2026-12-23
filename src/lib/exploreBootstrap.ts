/**
 * A head start for the explorer's first screen.
 *
 * The explorer cannot ask for "markets near me" until its JavaScript has
 * downloaded and run, which on a phone is most of the wait. The browser
 * usually knows where the reader is long before that (the edge's hint cookie,
 * or a lookup from the last hour), so a few lines inline in the page start
 * the request while the scripts are still on their way, and then the first
 * cards' photos, which are the largest thing on that screen. `useFirstScreen`
 * picks the answer up when it mounts.
 *
 * Where the edge knows the location, `src/proxy.ts` also names the same URL
 * in a `Link: rel=preload` response header, so the browser has asked before
 * it has read a byte of HTML; the script's own `fetch` then gets that answer.
 *
 * No imports: the script below is a string, and the test runs it as one.
 */

/** Pages that open on the explorer: the homepage and the first page of the index. */
export const EXPLORER_PATHS: ReadonlySet<string> = new Set(['/', '/markets']);

/** `/api/explore` for a location; the bare path without one. */
export function firstScreenUrl(location: { lat: number; lon: number } | null): string {
  return location ? `/api/explore?lat=${location.lat}&lon=${location.lon}` : '/api/explore';
}

/** What the inline script leaves for the explorer: which URL it asked, and the pending answer. */
export interface EarlyFirstScreen {
  url: string;
  promise: Promise<unknown>;
}

declare global {
  interface Window {
    __fmFirstScreen?: EarlyFirstScreen;
  }
}

/**
 * Mirrors `knownLocation()` in `src/hooks/useGeolocation.ts` and
 * `firstScreenUrl()` above; `exploreBootstrap.test.ts` holds the two to the
 * same URL. Does nothing when the location is unknown (the explorer then
 * looks it up as before) or the page opens on a search, which the first
 * screen does not answer.
 */
export const EXPLORE_BOOTSTRAP_SCRIPT = `(function(){try{
if(/[?&]search=[^&]/.test(location.search))return;
var lat,lon,hint=document.cookie.match(/(?:^|;\\s*)fm_geo=([^;]*)/);
if(hint){var parts=decodeURIComponent(hint[1]).split('|');if(parts[0]&&parts[1]){lat=Number(parts[0]);lon=Number(parts[1])}}
else{var saved=localStorage.getItem('user_location'),at=parseInt(localStorage.getItem('user_location_timestamp'),10);
if(saved&&Date.now()-at<3600000){var place=JSON.parse(saved);lat=place.lat;lon=place.lon}}
if(typeof lat!=='number'||typeof lon!=='number'||!isFinite(lat)||!isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||(lat===0&&lon===0))return;
var url='/api/explore?lat='+Math.round(lat*100)/100+'&lon='+Math.round(lon*100)/100;
var promise=fetch(url).then(function(response){if(!response.ok)throw new Error(url+' returned '+response.status);return response.json()});
promise.then(function(screen){(screen.eagerPhotos||[]).forEach(function(photo){var link=document.createElement('link');
link.rel='preload';link.as='image';link.imageSrcset=photo.srcSet;link.imageSizes=photo.sizes;link.fetchPriority='high';document.head.appendChild(link)})}).catch(function(){});
window.__fmFirstScreen={url:url,promise:promise};
}catch(error){}})();`;
