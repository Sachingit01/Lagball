// What a problem does to visitors and how it is usually solved. General guidance only: measured facts and
// causes of one page never belong here.
export interface Guide {
  readonly impact: string;
  readonly fix: readonly string[];
}

const SHOWS_LATE = "Visitors wait longer before they see the content they came for.";
const READERS = "People who use a screen reader or another assistive technology";

/** By rule id. Lighthouse and axe rules that share a name share their guide. */
const GUIDES: Readonly<Record<string, Guide>> = {
  "vital-lcp": {
    impact: SHOWS_LATE,
    fix: [
      "Find the code that renders the largest element, and work on the longest part of its time first.",
      "If the element is an image, keep it in the HTML, do not load it lazily, and give it fetchpriority=high.",
    ],
  },
  "vital-cls": {
    impact: "Content moves while visitors read or tap, so they lose their place or hit the wrong control.",
    fix: [
      "Give images, videos, embeds and late content their size in advance with width and height or aspect-ratio.",
      "Do not insert content above what is already visible. Animate transform instead of layout properties.",
      "If a web font causes the move, match its fallback with size-adjust or preload the font.",
    ],
  },
  "vital-inp": {
    impact: "The page answers clicks and keys late, so it feels stuck.",
    fix: [
      "Find the event handler of the named element, and work on the longest part of its time first.",
      "Update the interface first, and run the rest after the next frame or in a worker.",
    ],
  },
  "long-tasks": {
    impact: "The page cannot react to clicks, keys or scrolling handlers while a long task runs.",
    fix: [
      "Split it into parts that yield to the main thread, defer what is not needed at once, or move it to a worker.",
    ],
  },
  "failed-requests": {
    impact: "Whatever the failed files provide is missing, and features that need them can break without a message.",
    fix: [
      "Search the code for each address, and correct the path, publish the file, or remove the reference.",
      "For failed API calls, check the server log and handle the failure in the interface.",
    ],
  },
  "large-resources": {
    impact: "Large files take long to download on slow connections, and large scripts also to run.",
    fix: [
      "For scripts, load what the first view does not need with a dynamic import, and replace heavy dependencies.",
      "For images, serve AVIF or WebP in the size that is shown.",
    ],
  },
  "oversized-images": {
    impact: "Visitors download pixels that are never shown, which delays other files.",
    fix: ["Create variants near the shown size, and choose between them with srcset and sizes."],
  },
  "unexecuted-script": {
    impact: "Code that does not run still has to be downloaded and parsed.",
    fix: ["Split by route or feature with dynamic imports, and check for dependencies that are imported as a whole."],
  },
  "uncompressed-text": {
    impact: "Text files are several times larger on the wire than they need to be.",
    fix: ["Turn on Brotli or gzip in the server, the CDN or the framework for the listed content types."],
  },
  "no-cache-policy": {
    impact: "Returning visitors can download the same files again.",
    fix: [
      "For file names with a content hash, send Cache-Control: public, max-age=31536000, immutable.",
      "For other files, send a short max-age or no-cache with an ETag.",
    ],
  },
  "script-errors": {
    impact: "Part of the page may not work. An uncaught error also stops the code that threw it.",
    fix: ["Find the code by its message and place. Fix the reason, and do not only catch and hide the error."],
  },
  "slow-frames": {
    impact: "Scrolling and animations stutter.",
    fix: [
      "Check for layout reads after writes in loops, and batch them.",
      "Animate transform and opacity. For long lists, use content-visibility or render only visible rows.",
    ],
  },
  "hot-functions": {
    impact: "This code occupies the main thread, which delays rendering and input.",
    fix: [
      "Start with the function that has the most self time, and look at its callers: it may only be called too often.",
      "Cache results that repeat, use a better data structure, or move the work to a worker.",
    ],
  },
  "leak-suspects": {
    impact: "If the growth has no end, the page gets slower and can crash when it stays open for long.",
    fix: [
      "First decide whether these objects are meant to stay, as in a cache.",
      "If not, look for listeners, timers, subscriptions, observers and module-level collections without a cleanup.",
    ],
  },
  "detached-nodes": {
    impact: "Removed elements stay in memory together with everything they refer to.",
    fix: ["Remove listeners and observers, and clear stored element references when a component is unmounted."],
  },

  "render-blocking-insight": {
    impact: SHOWS_LATE,
    fix: ["Inline the critical CSS and load the rest later. Give scripts defer, async or type=module."],
  },
  "image-delivery-insight": {
    impact: SHOWS_LATE,
    fix: ["Serve AVIF or WebP, compress more, and use srcset and sizes so that the size fits the layout."],
  },
  "lcp-discovery-insight": {
    impact: SHOWS_LATE,
    fix: ["Put the main image in the HTML with fetchpriority=high and without loading=lazy, or preload it."],
  },
  "network-dependency-tree-insight": {
    impact: SHOWS_LATE,
    fix: ["Shorten the chain: preload files that are found late, and avoid CSS @import and scripts that load scripts."],
  },
  "document-latency-insight": {
    impact: SHOWS_LATE,
    fix: ["Remove redirects, cache or prerender the document, and compress it."],
  },
  "font-display-insight": {
    impact: "Text stays invisible until its font has loaded.",
    fix: ["Set font-display: swap or optional, and match the fallback font to avoid a layout shift."],
  },
  "forced-reflow-insight": {
    impact: "The browser has to compute the layout in the middle of a script, which makes the script slower.",
    fix: ["Read layout values such as offsetWidth before changing styles, or move the reads to the next frame."],
  },
  "legacy-javascript-insight": {
    impact: "Visitors download polyfills that current browsers do not need.",
    fix: ["Raise the browserslist or build target, and remove polyfills that are imported by hand."],
  },
  "duplicated-javascript-insight": {
    impact: "The same code is downloaded and run more than once.",
    fix: ["Use one version of the package (dedupe in the lockfile), and share it between the bundles."],
  },
  "third-parties-insight": {
    impact: "Code of others competes with the page for network and processor time.",
    fix: ["Remove what is not used, and load the rest after the page can be used or on interaction."],
  },
  "cache-insight": {
    impact: "Returning visitors can download the same files again.",
    fix: ["Send a long max-age with immutable for files whose name has a content hash."],
  },
  "unused-javascript": {
    impact: "Code that is not needed for the first view delays it.",
    fix: ["Load it with a dynamic import by route or interaction, and check that tree shaking works."],
  },
  "unused-css-rules": {
    impact: "Styles that are not needed for the first view delay it.",
    fix: ["Split the styles by route, and remove rules that no page uses."],
  },
  "server-response-time": {
    impact: SHOWS_LATE,
    fix: ["Cache or prerender the page, make the slow queries behind it faster, or serve it from closer by."],
  },
  "unsized-images": {
    impact: "The layout moves when these images arrive.",
    fix: ["Give each image width and height attributes or an aspect-ratio."],
  },
  "valid-source-maps": {
    impact: "Errors and profiles point to built code, which makes them hard to trace.",
    fix: ["Create source maps in the build. Upload them to the error tracker if they should not be public."],
  },
  "is-on-https": {
    impact: "Others on the network can read or change what is sent.",
    fix: ["Serve everything over HTTPS, and change http:// addresses in code and content."],
  },

  "color-contrast": {
    impact: "People with low vision, or in bright light, cannot read this text well.",
    fix: ["Change the text or background color token until the ratio is 4.5:1, or 3:1 for large text, in every theme."],
  },
  "image-alt": {
    impact: `${READERS} do not learn what the image shows.`,
    fix: ['Describe the purpose of the image in alt. Use alt="" when it is only decoration.'],
  },
  "button-name": {
    impact: `${READERS} hear only "button" and not what it does.`,
    fix: ["Give the button visible text or an aria-label."],
  },
  "link-name": {
    impact: `${READERS} hear a link without knowing where it goes.`,
    fix: ["Give the link text, an aria-label, or an alt text on the image inside it."],
  },
  label: {
    impact: `${READERS} do not learn what to enter in this field.`,
    fix: ["Connect a visible label with for and id, or wrap the field in the label."],
  },
  "select-name": {
    impact: `${READERS} do not learn what to choose here.`,
    fix: ["Connect a visible label with for and id."],
  },
  "heading-order": {
    impact: `${READERS} move by headings and lose the structure of the page.`,
    fix: ["Use heading levels by structure without a jump, and set the size with CSS."],
  },
  "html-has-lang": {
    impact: "Screen readers may read the page with the wrong pronunciation.",
    fix: ["Set the lang attribute of the html element to the language of the page."],
  },
  "meta-viewport": {
    impact: "People with low vision cannot zoom in.",
    fix: ["Remove user-scalable=no and maximum-scale from the viewport meta tag."],
  },
  "target-size": {
    impact: "Small or crowded controls are hard to hit with a finger or with limited motor control.",
    fix: ["Make the control at least 24 by 24 CSS pixels, or leave that much space around it."],
  },

  "document-title": {
    impact: "Search results, tabs and screen readers have no name for the page.",
    fix: ["Give each page its own short title element."],
  },
  "meta-description": {
    impact: "Search engines have to choose a text for the result by themselves.",
    fix: ["Add a meta description that sums up this page."],
  },
  "is-crawlable": {
    impact: "Search engines are told not to list this page.",
    fix: [
      "Check that this is not intended, as it is on a preview deployment.",
      "Then remove noindex from the robots meta tag or the X-Robots-Tag header, or the rule in robots.txt.",
    ],
  },
  "http-status-code": {
    impact: "Search engines may not list a page that answers with an error.",
    fix: ["Answer with status 200 for a page that exists."],
  },
  "link-text": {
    impact: "Search engines and screen readers cannot tell where the link leads.",
    fix: ['Name the destination instead of using texts such as "click here".'],
  },
  "crawlable-anchors": {
    impact: "Search engines may not find the pages behind these links.",
    fix: ["Use a real address in href instead of a click handler alone."],
  },
  "robots-txt": {
    impact: "Search engines may misread what they are allowed to visit.",
    fix: ["Correct the listed lines of robots.txt."],
  },
  canonical: {
    impact: "Search engines may list the wrong address of the page.",
    fix: ["Use one absolute address in the canonical link that answers with status 200."],
  },
  hreflang: {
    impact: "Search engines may show the wrong language version.",
    fix: ["Use valid language codes and absolute addresses, and let the versions refer to each other."],
  },
};

/** Checks that look at the same problem from another side. */
const SAME_AS: Readonly<Record<string, string>> = {
  "largest-contentful-paint": "vital-lcp",
  "cumulative-layout-shift": "vital-cls",
  "cls-culprits-insight": "vital-cls",
  "layout-shifts": "vital-cls",
  "total-blocking-time": "long-tasks",
  "max-potential-fid": "long-tasks",
  "mainthread-work-breakdown": "long-tasks",
  "bootup-time": "long-tasks",
  "inp-breakdown-insight": "vital-inp",
  "errors-in-console": "script-errors",
};

const BY_CATEGORY: Readonly<Record<string, string>> = {
  performance: "The page loads or reacts more slowly than it could.",
  accessibility: "Some people, for example those who use assistive technology or only a keyboard, can be locked out.",
  seo: "Search engines may understand or list the page less well.",
  "best-practices": "The page misses a recommended safeguard for security, trust or compatibility.",
};

/** Falls back to what the category means, and leaves the fix to the description of the check. */
export function guideOf(ruleId: string, category?: string): Guide {
  const name = ruleId.replace(/^(axe|lighthouse)-/, "");
  const known = GUIDES[SAME_AS[name] ?? name];
  return known ?? { impact: BY_CATEGORY[category ?? ""] ?? "The check does not say how much this matters.", fix: [] };
}
