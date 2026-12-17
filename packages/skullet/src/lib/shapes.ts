import { attempt } from "./shimmer";
import { hash } from "./snapshot";
import { store } from "./stored";
import { canParse } from "./trusted";
import { serialize } from "./visit";

const STORAGE_KEY = "skullet:shapes";
const ERA_KEY = "skullet:era"; // Changed by every forget, so a tab can tell there's been one
const VERSION = 4; // Bumped whenever the stored markup changes meaning
const MAX_SHAPES = 50;

const IDLE = 500; // Where there's no idle callback, long enough for a reveal to finish
const SLICE = 8; // Ms of saving before the page gets a turn, and at least one shape

type Stored = Record<string, string>; // Oldest first, under hashed keys: a path or id naming someone can't be read at a glance, but a guess can be checked

type Keeper = { save: () => void; stop: () => void };

type Saved = { element: HTMLElement; html: string; keeper?: Keeper };

// Shapes for this visit only, their text masked
const session = new Map<string, string>();
const shown = new Map<string, Set<Keeper>>();
const pending = new Map<string, HTMLElement>(); // Shown, and yet to be stored
const stored = new Map<string, { html: string; width: number }>(); // What each stored shape was made from
const fresh = new Map<string, Saved>(); // Saved since the last microtask, so as good as saving again
let changes: MutationObserver | undefined; // To what `fresh` was saved from

let era = 0;
let mark: string | null | undefined; // The stored era this tab last saw

/** Content from an earlier era was on screen when shapes were forgotten: it's whoever just left's, so it never saves again. */
export const shapeEra = () => era;

function forgetVisit() {
  session.clear();
  pending.clear();
  stored.clear();
  fresh.clear();
  era++;
}

// Storage is shared with every tab, so a forget in one is a forget in all
function follow() {
  let now: string | null = null;
  try {
    now = localStorage.getItem(ERA_KEY);
  } catch {
    // Blocked, so nothing is shared
  }
  if (mark !== undefined && mark !== now) forgetVisit();
  mark = now;
}

function startEra() {
  mark = Math.random().toString(36).slice(2);
  try {
    localStorage.setItem(ERA_KEY, mark);
  } catch {
    // None at all still tells other tabs that the last one is over
    mark = null;
    try {
      localStorage.removeItem(ERA_KEY);
    } catch {
      // Blocked, so there was none
    }
  }
}

let listening = false;

function listen() {
  if (listening) return;
  listening = true;
  addEventListener("storage", ({ key }) => {
    if (key !== null && key !== ERA_KEY) return;
    follow();
    read();
  });
}

/** Registers content on screen under `key`; returns its unregister. */
export function trackShape(key: string, keeper: Keeper) {
  listen();
  follow();
  // Before there's anything to save, or a late save's first stamp could cover a forget's
  if (!mark) startEra();
  if (!shown.has(key)) shown.set(key, new Set());
  shown.get(key)!.add(keeper);
  return () => shown.get(key)?.delete(keeper);
}

/** Saves the last shown copy of `key` now, so a skeleton about to recall it gets the latest. */
export function flushShapes(key: string) {
  follow();
  if (changes?.takeRecords().length) fresh.clear();
  const keepers = [...(shown.get(key) ?? [])].reverse();
  const last = fresh.get(key);
  if (last?.keeper && last.keeper === keepers[0]) {
    // Content leaving since may have kept its own
    session.set(key, last.html);
    return;
  }

  fresh.delete(key);
  // One that's hidden or from an earlier era saves nothing, leaving it to the one before
  const keeper = keepers.find(({ save }) => {
    save();
    return fresh.has(key);
  });
  if (!keeper || keeper !== keepers[0]) return;
  const now = fresh.get(key)!;
  now.keeper = keeper;
  changes ??= new MutationObserver(() => fresh.clear());
  changes.observe(now.element, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  });
}

function endFresh() {
  fresh.clear();
  changes?.disconnect();
}

type Store = { v?: number; era?: string | null; shapes?: Stored } | null;

let lastRead: { raw: string; parsed: Store } | null = null; // Dropped in a microtask: a store can be megabytes

function parse(raw: string): Store {
  if (lastRead?.raw !== raw) {
    if (!lastRead) queueMicrotask(() => (lastRead = null));
    lastRead = { raw, parsed: JSON.parse(raw) };
  }
  return lastRead!.parsed;
}

// A copy each time, as callers change it
function read(): Stored {
  try {
    const parsed = parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (parsed?.v === VERSION && parsed.era === mark) {
      return Object.fromEntries(
        Object.entries(parsed.shapes ?? {}).filter(
          ([, html]) => typeof html === "string",
        ),
      );
    }
    // Another version's, or written by a tab that hadn't heard of a forget
    if (parsed) localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Not ours to read
  }
  return {};
}

function write(shapes: Stored) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ v: VERSION, era: mark, shapes }),
    );
  } catch {
    // Storage full or blocked; the session copy still covers this visit
  }
}

let scheduled = false;

// Reading stylesheets and laying out a copy can wait until a reveal is over
function schedule(delay = IDLE) {
  if (scheduled) return;
  scheduled = true;
  const run = (deadline?: IdleDeadline) => {
    scheduled = false;
    storeShapes(Math.max(SLICE, deadline?.timeRemaining() ?? 0));
    if (pending.size) schedule(SLICE * 4);
  };
  if (typeof requestIdleCallback === "undefined") setTimeout(run, delay);
  else requestIdleCallback(run, { timeout: delay * 4 });
}

export function rememberShape(key: string, element: HTMLElement) {
  const html = serialize(element);
  session.set(key, html);
  if (!fresh.size) queueMicrotask(endFresh);
  fresh.set(key, { element, html });
  const last = stored.get(key);
  // Text wrapped at another width needs other widths to wrap alike
  if (last?.html === html && last.width === element.offsetWidth) return;
  pending.set(key, element);
  schedule();
}

/** Keeps `element`, on its way out, for this visit only: storing it would hold up what's next. */
export function keepShape(key: string, element: HTMLElement) {
  session.set(key, serialize(element));
}

/** Stores what's waiting to be, or as much as fits in `budget` ms. */
export function storeShapes(budget = Infinity) {
  follow();
  if (!pending.size) return;
  const since = era;
  const start = performance.now();
  const made: [name: string, html: string][] = [];
  let earlier: Stored | undefined;
  for (const [key, waiting] of pending) {
    pending.delete(key);
    if (!waiting.isConnected || !waiting.offsetHeight) continue;
    const name = hash(key);
    const html = attempt(() =>
      store(waiting, () => (earlier ??= read())[name]),
    );
    stored.set(key, {
      html: session.get(key)!,
      width: waiting.offsetWidth,
    });
    if (html) made.push([name, html]);
    if (performance.now() - start > budget) break;
  }

  // Read again: another tab may have stored or forgotten while these were measured
  follow();
  if (!made.length || era !== since) return;
  const shapes = read();
  for (const [name, html] of made) {
    // Re-inserted so it moves to the end: key order is recency
    delete shapes[name];
    shapes[name] = html;
  }
  const names = Object.keys(shapes);
  for (const stale of names.slice(0, Math.max(0, names.length - MAX_SHAPES))) {
    delete shapes[stale];
  }
  write(shapes);
}

/** Leaves unsaved what `element` is waiting to be stored as, it having left or its content changed hands. */
export function abandonShape(element: HTMLElement) {
  for (const [key, waiting] of pending) {
    if (waiting === element) pending.delete(key);
  }
}

/** Markup from earlier this visit, its text masked. */
export const recallShape = (key: string): string | null =>
  session.get(key) ?? null;

/** Markup from an earlier visit, with widths for its text: `fillStored` makes them words. */
export const recallStored = (key: string): string | null =>
  read()[hash(key)] ?? null;

/** Whether there's a shape to draw for `key`. */
export function hasShape(key: string) {
  follow(); // Read before the era is known, the store looks out of date and is deleted
  return canParse() && (recallShape(key) ?? recallStored(key)) !== null;
}

/** Forgets the one shape under `key`, from this visit and from storage, and what's on screen under it. */
export function forgetShape(key: string) {
  follow();
  for (const { stop } of [...(shown.get(key) ?? [])]) stop();
  session.delete(key);
  pending.delete(key);
  stored.delete(key);
  const shapes = read();
  const name = hash(key);
  if (!(name in shapes)) return;
  delete shapes[name];
  write(shapes);
}

/** Forgets remembered shapes — call it on sign-out. */
export function forgetShapes({ persisted = true } = {}) {
  if (!persisted) {
    storeShapes();
    session.clear();
    stored.clear();
    return;
  }
  forgetVisit();
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing stored to forget
  }
  startEra();
}
