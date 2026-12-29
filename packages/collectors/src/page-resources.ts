// One look at the document when the recording stops: DOM size, images, fonts and preloads.
import { PageResources, redactUrl } from "@lagball/contracts";
import type { Page } from "playwright";

// Runs in the page. Text and attribute values of the page are not read.
function inspect() {
  const nameOf = (el: Element) =>
    `${el.nodeName.toLowerCase()}${el.id ? `#${el.id}` : ""}${el.classList[0] ? `.${el.classList[0]}` : ""}`.slice(
      0,
      80,
    );
  const pathOf = (el: Element) => {
    const parts: string[] = [];
    for (let at: Element | null = el; at && parts.length < 6; at = at.parentElement) parts.unshift(nameOf(at));
    return parts.join(" > ");
  };
  // Parents come before children in document order, so a reverse pass adds up subtree sizes.
  const all = [...document.querySelectorAll("*")].slice(0, 300_000);
  const size = new Map<Element, number>();
  const depth = new Map<Element, number>();
  for (const el of all) depth.set(el, el.parentElement ? (depth.get(el.parentElement) ?? 0) + 1 : 1);
  for (const el of all.toReversed()) {
    const own = (size.get(el) ?? 0) + 1;
    size.set(el, own);
    if (el.parentElement) size.set(el.parentElement, (size.get(el.parentElement) ?? 0) + own);
  }
  let widest = document.documentElement;
  let maxDepth = 0;
  for (const el of all) {
    if (el.childElementCount > widest.childElementCount) widest = el as HTMLElement;
    maxDepth = Math.max(maxDepth, depth.get(el) ?? 0);
  }
  const rules = [...document.styleSheets].flatMap((sheet) => {
    try {
      return [...sheet.cssRules];
    } catch {
      return []; // a cross-origin sheet does not expose its rules
    }
  });
  const faces = rules.filter((rule) => rule instanceof CSSFontFaceRule).map((rule) => rule.style);
  const clean = (family: string) => family.replace(/["']/g, "");
  return {
    dom: {
      elements: all.length,
      maxDepth,
      maxChildren: widest.childElementCount,
      maxChildrenAt: pathOf(widest),
      subtrees: all
        .filter((el) => (depth.get(el) ?? 0) > 2)
        .sort((a, b) => (size.get(b) ?? 0) - (size.get(a) ?? 0))
        .slice(0, 200)
        .map((el) => ({
          path: pathOf(el),
          depth: depth.get(el) ?? 0,
          elements: size.get(el) ?? 0,
          children: el.childElementCount,
        })),
      frames: document.querySelectorAll("iframe").length,
    },
    images: [...document.images].slice(0, 500).map((img) => {
      const box = img.getBoundingClientRect();
      return {
        url: img.currentSrc || img.src,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        width: box.width,
        height: box.height,
        loading: img.loading,
        fetchPriority: img.fetchPriority,
        responsive: img.srcset !== "" || img.closest("picture") !== null,
        inViewport: box.top < innerHeight && box.bottom > 0 && box.width > 0,
      };
    }),
    fonts: [...document.fonts].slice(0, 200).map((font) => ({
      family: clean(font.family),
      weight: font.weight,
      style: font.style,
      display:
        faces
          .find((face) => clean(face.getPropertyValue("font-family")) === clean(font.family))
          ?.getPropertyValue("font-display") || "not set",
      status: font.status,
    })),
    preloads: [...document.querySelectorAll<HTMLLinkElement>('link[rel="preload"]')]
      .slice(0, 100)
      .map((link) => ({ url: link.href, as: link.as })),
    dpr: devicePixelRatio,
  };
}

export async function pageResources(page: Page): Promise<PageResources> {
  // The page could have replaced any of the functions above, so the answer is validated like other input.
  const found = PageResources.parse(await page.evaluate(inspect));
  return {
    ...found,
    images: found.images.map((image) => ({ ...image, url: redactUrl(image.url) })),
    preloads: found.preloads.map((link) => ({ ...link, url: redactUrl(link.url) })),
  };
}
