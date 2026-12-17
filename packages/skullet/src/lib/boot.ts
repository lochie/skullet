import { ATTR_LAYER, ATTR_GHOST, BOOT, GHOSTED, UNCOVER } from "./constants";
import { measureSkeleton } from "./measure";
import { native } from "./native";
import { type Draw, drawTogether, prepareSkeleton, shadow } from "./shimmer";

/*
 * Inlined after a server-rendered skeleton (see build-inline.mjs). It measures in its
 * ResizeObserver's first callback, after layout and before paint, so the first paint
 * already shows the skeleton. It touches nothing a framework will hydrate: the skeleton
 * lives in a shadow root. Sent once a page where a provider can tell; the skeletons after
 * it carry a stub that calls the `boot` this leaves on window, or queues until it lands.
 */

// A path from the document root, so a painted chip's colour is hidden without an attribute hydration would see as a mismatch
const pathOf = (element: Element): string => {
  const parent = native(element).parentElement;
  return parent
    ? `${pathOf(parent)} > :nth-child(${[...native(parent).children].indexOf(element) + 1})`
    : ":root";
};

type Root = HTMLElement & { [GHOSTED]?: boolean; [UNCOVER]?: () => void };

// Each served skeleton's draw, until Ghost takes over
const served = new WeakMap<Element, Draw>();

// One sheet for the page, as Safari takes seconds to drop a hundred of them
const sheet =
  typeof CSSStyleSheet === "function" &&
  "replaceSync" in CSSStyleSheet.prototype
    ? new CSSStyleSheet()
    : null;
const covers = new Map<Element, string[]>(); // By skeleton, until Ghost marks its own
let uncovering = false;

function writeCovers() {
  if (!sheet) return;
  const paths = [...covers.values()].flat();
  const adopted = document.adoptedStyleSheets.includes(sheet);
  if (!paths.length && !adopted) return;
  sheet.replaceSync(
    paths.length
      ? `${paths.join(", ")} { visibility: hidden !important; }`
      : "",
  );
  if (paths.length && adopted) return;
  document.adoptedStyleSheets = paths.length
    ? [...document.adoptedStyleSheets, sheet]
    : document.adoptedStyleSheets.filter((each) => each !== sheet);
}

function draw(roots: Element[]) {
  drawTogether([
    ...roots.flatMap((root) => served.get(root) ?? []),
    () => () => {
      writeCovers();
      return [];
    },
  ]);
  // Asked only now: laying out is what starts a font loading, and `ready` may have resolved before
  if (document.fonts?.status === "loading") {
    document.fonts.ready.then(() => draw(roots));
  }
}

// Measures in the first callback, after layout and before paint, every skeleton in that frame at once
const observer = new ResizeObserver((entries) =>
  draw(entries.map(({ target }) => target)),
);

function boot(script: Element | null) {
  const root = script?.previousElementSibling as Root | null | undefined;
  const ghost = root?.querySelector<HTMLElement>(`:scope > [${ATTR_GHOST}]`);
  const layer = root?.querySelector<HTMLElement>(`:scope > [${ATTR_LAYER}]`);
  if (!root || !ghost || !layer) return;

  root[UNCOVER] = () => {
    if (!covers.delete(root) || uncovering) return;
    uncovering = true;
    queueMicrotask(() => {
      uncovering = false;
      writeCovers();
    });
  };
  shadow(layer);
  served.set(root, () => {
    if (!layer.isConnected || root[GHOSTED]) {
      served.delete(root);
      observer.unobserve(root);
      // Ghost drops the cover when it takes over; a skeleton gone before then has nothing else to drop it
      covers.delete(root);
      return () => [];
    }
    // Streamed HTML is parsed into a hidden container first; a hidden skeleton can also leave with no callback
    if (!ghost.getClientRects().length) {
      covers.delete(root);
      return () => [];
    }
    let covered: string[] = [];
    const rects = measureSkeleton(ghost, layer, {
      mark: false,
      onCovered: (found) => (covered = [...found].map(pathOf)),
    });
    const write = prepareSkeleton(layer, rects);
    return () => {
      const starts = write();
      // Only under bones that were drawn
      covers.set(root, covered);
      return starts;
    };
  });
  observer.observe(root);
}

const host = self as unknown as Record<symbol, unknown>;
const key = Symbol.for(BOOT);
const before = host[key];
if (typeof before === "function") {
  // Sent with every skeleton where there's no provider: the first draws them all
  before(document.currentScript);
} else {
  host[key] = boot;
  if (Array.isArray(before)) before.forEach(boot);
  boot(document.currentScript);
}
