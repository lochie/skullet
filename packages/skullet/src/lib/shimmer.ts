import { ATTR_RECT, BASE, DURATIONS, HIGHLIGHT } from "./constants";
import type { SkulletAnimation, SkulletSpeed } from "./theme";
import { animationsOf, prefersReducedMotion } from "./motion";
import type { SkeletonRect } from "./measure";
import { silhouetteOf, svgNode } from "./silhouette";

const SWEEP = 0.7; // of a duration a sweep takes at the reference width — sweeps run back to back, so this sets the pace
const REFERENCE_WIDTH = 1280; // A shimmer's duration is one loop across this; any other width keeps its pace
const MAX_BAND = 320; // The highlight's width, so it doesn't grow heavier on a wide screen
const SPACING = 2.5; // bands follow each other this many band-widths apart, start to start — the gap between sweeps
const PULSE_LOW = 0.45; // opacity at the bottom of a pulse
const REAP_EVERY = 1000; // ms between checks for looping elements that have left the document

const ANIMATIONS: readonly SkulletAnimation[] = [
  "shimmer",
  "group-shimmer",
  "pulse",
  "none",
];

export type Motion = { animation: SkulletAnimation; duration: number };

/** The animation an element inherits from the theme: `--skullet-animation` and `--skullet-speed`. */
export function motionOf(element: Element): Motion {
  const style = getComputedStyle(element);
  const read = <T extends string>(
    name: string,
    allowed: readonly T[],
    fallback: T,
  ): T => {
    const value = style.getPropertyValue(name).trim() as T;
    return allowed.includes(value) ? value : fallback;
  };
  const animation = read("--skullet-animation", ANIMATIONS, "shimmer");
  const speed = read<SkulletSpeed>("--skullet-speed", ["slow", "fast"], "slow");
  return {
    animation,
    duration: DURATIONS[animation === "pulse" ? "pulse" : "shimmer"][speed],
  };
}

type Span = { left: number; top: number; width: number; height: number };

const SLANT = 20; // degrees from vertical: the highlight is a diagonal, top right to bottom left
const SIN = Math.sin((SLANT * Math.PI) / 180);
const COS = Math.cos((SLANT * Math.PI) / 180);
export const SLANT_TAN = SIN / COS;
export const SLANT_COS = COS;
export const SLANT_ANGLE = `${90 + SLANT}deg`;
export const PEAK = 0.85; // Where across the band the highlight is brightest: 0 → PEAK eases up, PEAK → 1 eases down — later is a harder leading edge
export const STEPS = 12; // stops per ramp — enough for an eased curve to read as one, with no banding

// Every gradient ramps on this (a scrim), so no stop shows as a hard line
export const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;

// Each stop's place across the band and how much of the highlight it shows
const STOPS: [at: number, alpha: number][] = [
  ...Array.from({ length: STEPS + 1 }, (_, i): [number, number] => [
    (i / STEPS) * PEAK,
    ease(i / STEPS),
  ]),
  ...Array.from({ length: STEPS }, (_, i): [number, number] => [
    PEAK + ((i + 1) / STEPS) * (1 - PEAK),
    ease(1 - (i + 1) / STEPS),
  ]),
];

const highlight = (alpha: number) =>
  `color-mix(in srgb, ${HIGHLIGHT} ${(alpha * 100).toFixed(1)}%, transparent)`;

/** Highlights `SPACING` band-widths apart, in px from the box's corner, so every rect draws the same stream. */
function highlights(band: number) {
  const period = band * SPACING;
  const stops = STOPS.map(
    ([at, alpha]) => `${highlight(alpha)} ${(at * band).toFixed(2)}px`,
  );

  return {
    // Across, the stream repeats every `period` along the slant
    width: period / COS,
    image: `repeating-linear-gradient(${SLANT_ANGLE}, ${stops.join(", ")}, transparent ${period.toFixed(2)}px)`,
  };
}

// A band every `period` px along the slant is one every `across` px along the page
const repeatOf = (band: number) => {
  const period = band * SPACING;
  return { period, across: period / COS };
};

/** Highlights `SPACING` band-widths apart, in px from the element's corner. */
const passing = (band: number) =>
  // In srgb by name: Firefox misplaces the stops of mixed colours left to its default
  `repeating-linear-gradient(${SLANT_ANGLE} in srgb, ${[
    ...STOPS,
    [SPACING, 0] as const,
  ]
    .map(([at, alpha]) => `${highlight(alpha)} ${(at * band).toFixed(2)}px`)
    .join(", ")})`;

// Browsers run an infinite animation after its element is removed, pinning the detached tree to the timeline
const loops = new Map<Element, Animation>();
let reaper: ReturnType<typeof setTimeout> | undefined;

function reap() {
  for (const [element, animation] of loops) {
    if (element.isConnected) continue;
    animation.cancel();
    loops.delete(element);
    // So a skeleton put back in the document is redrawn with its motion
    element.closest(`[${ATTR_RECT}]`)?.removeAttribute("data-motion");
  }
  reaper = loops.size ? setTimeout(reap, REAP_EVERY) : undefined;
}

// On the document clock, until `element` leaves the document — a removal no wrapper can time, as bones shimmer through their fade-out
function loop(
  element: Element,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
) {
  const animation = element.animate(keyframes, {
    ...options,
    iterations: Infinity,
  });
  animation.startTime = 0;
  loops.set(element, animation);
  reaper ??= setTimeout(reap, REAP_EVERY);
}

function stop(element: Element, animations: Animation[]) {
  for (const animation of animations) animation.cancel();
  loops.delete(element);
}

function pulse(element: HTMLElement, duration: number) {
  loop(
    element,
    [
      { opacity: 1, easing: "ease-in-out" },
      { opacity: PULSE_LOW, easing: "ease-in-out" },
      { opacity: 1 },
    ],
    { duration },
  );
}

// Left on the page, top in the viewport
const boxOf = (element: Element): Span => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left: left + scrollX, top, width, height };
};

const pageWidth = () => document.documentElement.clientWidth || innerWidth;

// The band sweeping `area`, and how far along the stream of them `box` sits
const streamOf = (box: Span, area: Span, motion: Motion) => ({
  band: Math.min(Math.max(area.width * 0.4, 80), MAX_BAND),
  // Further right, and lower down the slant, is further along it
  along: box.left - area.left + (box.top - area.top) * SLANT_TAN,
  // One pace on any screen, as a sweep across the reference width took
  pace: (motion.duration * SWEEP) / (REFERENCE_WIDTH + MAX_BAND),
});

const areaOf = (group: Span, page: number, { animation }: Motion): Span =>
  animation === "group-shimmer"
    ? group
    : { left: 0, top: 0, width: page, height: innerHeight };

const isStill = (element: Element, motion: Motion) =>
  prefersReducedMotion() ||
  typeof element.animate !== "function" ||
  motion.animation === "none";

function shimmerBar(
  element: HTMLElement,
  box: Span,
  area: Span,
  motion: Motion,
) {
  element.style.backgroundImage = "";
  element.style.backgroundRepeat = "";
  if (isStill(element, motion)) return;
  if (motion.animation === "pulse") return pulse(element, motion.duration);

  const { band, along, pace } = streamOf(box, area, motion);
  const { width: tile, image } = highlights(band);

  element.style.backgroundImage = image;
  element.style.backgroundSize = `${tile}px 100%`;
  element.style.backgroundRepeat = "repeat-x";
  loop(
    element,
    [
      { backgroundPosition: `${-along}px 0` },
      { backgroundPosition: `${tile - along}px 0` },
    ],
    { duration: tile * pace },
  );
}

// The highlights over `box`, in a child wider than it moved by transform: a moving background repaints every frame
function stream(box: Span, area: Span, motion: Motion) {
  const { band, along, pace } = streamOf(box, area, motion);
  const { across } = repeatOf(band);
  // Placed by its edge, with no background-size: Chromium holds every tile in memory
  const before = across + (((along % across) + across) % across);
  return {
    css: `position:absolute;top:0;bottom:0;left:${-before}px;width:calc(100% + ${before}px);background-image:${passing(band)}`,
    start: (element: HTMLElement) =>
      loop(
        element,
        [
          { transform: "translateX(0)" },
          { transform: `translateX(${across}px)` },
        ],
        { duration: across * pace },
      ),
  };
}

type Start = () => void;

// Reads what `element`'s shimmer needs; returns its writes, which return its start, so a batch does each for all in turn
function prepare(element: HTMLElement): () => Start | void {
  const motion = motionOf(element);
  const box = boxOf(element);
  const area = areaOf(box, pageWidth(), motion);
  const still = isStill(element, motion);
  const running = animationsOf(element);
  const { position, isolation } = getComputedStyle(element);
  const unplaced = position === "static";
  const open = isolation !== "isolate";

  return () => {
    stop(element, running);
    const slot = document.createElement("slot");
    element.shadowRoot?.replaceChildren(slot);
    if (still) return;
    if (motion.animation === "pulse")
      return () => pulse(element, motion.duration);

    const { css, start } = stream(box, area, motion);
    const clip = document.createElement("div");
    // Under anything the box holds; isolated, so still over its own background
    clip.style.cssText =
      "position:absolute;inset:0;z-index:-1;overflow:hidden;border-radius:inherit;pointer-events:none";
    const light = document.createElement("div");
    light.style.cssText = css;
    clip.append(light);
    // In a shadow root, where no page style reaches it and no framework meets it
    shadow(element).replaceChildren(slot, clip);
    if (unplaced) element.style.position = "relative";
    if (open) element.style.isolation = "isolate";
    return () => start(light);
  };
}

const queued = new Set<HTMLElement>();

/** Lights `element` with its slice of the one sweep, from the next frame, along with every other box waiting on it. */
export function shimmer(element: HTMLElement) {
  if (!queued.size) requestAnimationFrame(flush);
  queued.add(element);
}

function flush() {
  const writes = [...queued].filter((element) => element.isConnected);
  queued.clear();
  // Started after every write: animating an element with no style yet works out the whole page's
  for (const start of writes.map(prepare).map((write) => write())) start?.();
}

let shapes = 0;

/** `shimmer` for a bone in the shape of an svg: masked inside an svg, as Safari takes no svg mask on an element. */
function shimmerShape(
  element: HTMLElement,
  outline: SVGElement,
  box: Span,
  area: Span,
  motion: Motion,
) {
  const id = `skullet-shape-${++shapes}`;
  const { width, height } = box;
  const size = { width, height };
  const root = svgNode("svg", size);
  root.style.cssText = "position:absolute;inset:0;display:block";
  const mask = svgNode("mask", {
    id,
    maskUnits: "userSpaceOnUse",
    x: 0,
    y: 0,
    ...size,
  });
  mask.append(outline);
  const drawn = svgNode("g", { mask: `url(#${id})` });
  const base = svgNode("rect", size);
  base.style.fill = BASE;
  drawn.append(base);
  root.append(mask, drawn);
  element.replaceChildren(root);

  if (isStill(element, motion)) return;
  if (motion.animation === "pulse") return pulse(element, motion.duration);

  const { band, along, pace } = streamOf(box, area, motion);
  const period = band * SPACING;
  const tile = period / COS;
  const gradient = svgNode("linearGradient", {
    id: `${id}-light`,
    gradientUnits: "userSpaceOnUse",
    spreadMethod: "repeat",
    x1: 0,
    y1: 0,
    x2: period * COS,
    y2: period * SIN,
  });
  for (const [at, alpha] of [...STOPS, [SPACING, 0] as const]) {
    const stop = svgNode("stop", { offset: at / SPACING });
    stop.style.stopColor = highlight(alpha);
    gradient.append(stop);
  }
  const light = svgNode("rect", {
    x: -tile,
    width: width + tile * 2,
    height,
    fill: `url(#${id}-light)`,
  });
  root.prepend(gradient);
  drawn.append(light);

  const start = -(((along % tile) + tile) % tile);
  loop(
    light,
    [
      { transform: `translateX(${start}px)` },
      { transform: `translateX(${start + tile}px)` },
    ],
    { duration: tile * pace },
  );
}

/** ms per px of the band in `element`'s shimmer; null when it has no band. */
export function paceOf(element: Element): number | null {
  if (prefersReducedMotion()) return null;
  const motion = motionOf(element);
  if (motion.animation !== "shimmer" && motion.animation !== "group-shimmer")
    return null;
  return (motion.duration * SWEEP) / (REFERENCE_WIDTH + MAX_BAND);
}

// In a shadow root, so a framework hydrating `layer` never meets bones it didn't render
const shadow = (layer: HTMLElement) =>
  layer.shadowRoot ?? layer.attachShadow({ mode: "open" });

/** The rect elements drawn into `layer`. */
export const rectsOf = (layer: Element): HTMLElement[] =>
  layer.shadowRoot ? ([...layer.shadowRoot.children] as HTMLElement[]) : [];

/** Draws `rects` into `layer`, reusing the elements already there. */
export function drawSkeleton(layer: HTMLElement, rects: SkeletonRect[]) {
  const root = shadow(layer);
  // Everything is read before the first write: a read between bones lays the page out again for each
  const group = boxOf(layer);
  const page = pageWidth();
  const motion = motionOf(layer);
  const area = areaOf(group, page, motion);
  const outlines = rects.map(
    ({ shape }, index) => shape && silhouetteOf(shape, `skullet-cut-${index}`),
  );
  const running = rects.map((_, index) => {
    const element = root.children[index];
    return element ? animationsOf(element) : [];
  });

  rects.forEach((part, index) => {
    let element = root.children[index] as HTMLElement | undefined;
    if (!element) {
      element = document.createElement("div");
      element.setAttribute(ATTR_RECT, "");
      // Inline: no page stylesheet reaches into the shadow root
      element.style.cssText = `position:absolute;display:block;pointer-events:none;background-color:${BASE};background-repeat:no-repeat`;
      root.append(element);
    }

    Object.assign(element.style, {
      left: `${part.x}px`,
      top: `${part.y}px`,
      width: `${part.width}px`,
      height: `${part.height}px`,
      borderRadius: part.radius,
    });

    // Restarted only when its place, group, the page's width or the motion changes
    const outline = outlines[index];
    const key = `${outline?.outerHTML ?? ""}|${Math.round(group.left + part.x)}|${Math.round(part.y)}|${Math.round(part.height)}|${Math.round(group.left)}|${Math.round(group.width)}|${Math.round(group.height)}|${page}|${motion.animation}|${motion.duration}`;
    if (element.dataset.motion !== key) {
      const { width, height } = part;
      const box = {
        left: group.left + part.x,
        top: group.top + part.y,
        width,
        height,
      };
      element.dataset.motion = key;
      stop(element, running[index]!);
      element.style.backgroundColor = outline ? "transparent" : BASE;
      element.style.overflow = outline ? "hidden" : "";
      if (outline) {
        element.style.backgroundImage = "";
        shimmerShape(element, outline, box, area, motion);
      } else {
        element.replaceChildren();
        shimmerBar(element, box, area, motion);
      }
    }
  });

  while (root.children.length > rects.length) root.lastElementChild!.remove();
}
