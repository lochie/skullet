import React from "react";
import { ATTR_DUMMY, dummyName, dummyText, hasShape, TEXT_TAGS } from "../lib";
import { swapOwnSkeletons, useServerRendered } from "./parts";

/*
 * Content that's a function has no markup until there's data, so with no `sample` it's called with a
 * stand-in: every field is another, it's a list of three, and it reads as MARK in text. What comes back
 * is plain markup with every trace of it taken out. Anything it can't be sure of throws, and the caller
 * draws the generic lines instead.
 */

const MARK = "zzskulletzz"; // Letters only, so URL encoding and casing leave it recognisable
const MARKED = /zzskulletzz/gi;

const READS = 5000;
const DEPTH = 20; // Fields of fields, so following `next` ends
const PIECES = 500;
const ROWS = 3;

const PREDICATES = new Set(
  "includes some every has startsWith endsWith".split(" "),
);
const DROPPED = new Set("title meta link base script".split(" ")); // React moves these to the page's head, or they act
const PLAIN = new Set<unknown>([
  React.Fragment,
  React.StrictMode,
  React.Suspense,
]);
const TEXT = new Set(TEXT_TAGS);

type Props = Record<string, unknown>;

const standIns = new WeakSet<object>();
const isStandIn = (value: unknown) =>
  typeof value === "function" && standIns.has(value);

const giveUp = (): never => {
  throw new Error("Not drawable without data");
};

function makeStandIn() {
  let left = READS;
  let open = true;

  const make = (depth: number): unknown => {
    if (open && depth > DEPTH) giveUp();
    const fields = new Map<PropertyKey, unknown>();
    const item = () => make(depth + 1);
    const rows = () => Array.from({ length: ROWS }, item);

    const read = (name: PropertyKey): unknown => {
      switch (name) {
        case "length":
          return ROWS;
        case "toString":
        case "toJSON":
          return () => MARK;
        case "map":
        case "flatMap":
          return (each: (...args: unknown[]) => unknown) => {
            const all = rows().map((row, i) => each(row, i, self));
            return name === "map" ? all : all.flat();
          };
        case "forEach":
          return (each: (...args: unknown[]) => unknown) =>
            rows().forEach((row, i) => each(row, i, self));
        case "reduce":
          return (
            each: (...args: unknown[]) => unknown,
            first: unknown = item(),
          ) => rows().reduce((all, row, i) => each(all, row, i, self), first);
        case Symbol.toPrimitive:
          return (hint: string) => (hint === "number" ? NaN : MARK);
        case Symbol.iterator:
          return () => rows()[Symbol.iterator]();
        // A promise, or React, would take it for one of its own
        case "then":
        case "$$typeof":
          return undefined;
      }
      if (typeof name === "symbol") return undefined;
      return PREDICATES.has(name as string) ? () => false : item();
    };

    const spend = () => {
      if (open && --left < 0) giveUp();
    };
    const self: object = new Proxy(() => {}, {
      get(_, name) {
        spend();
        if (!fields.has(name)) fields.set(name, read(name));
        return fields.get(name);
      },
      apply() {
        spend();
        return item();
      },
      has() {
        spend();
        return false;
      },
      ownKeys() {
        spend();
        return [];
      },
      set: () => true,
      deleteProperty: () => true,
    });
    standIns.add(self);
    return self;
  };

  return {
    value: make(0),
    /** Nothing is counted from here, as a timer it left behind must not throw. False once a limit was met, even if the throw was caught. */
    close: () => {
      open = false;
      return left >= 0;
    },
  };
}

// What arithmetic and dates make of it, marked like the rest
const marked = (text: string) =>
  text.startsWith("data:")
    ? text
    : text.replace(
        /(^|\W)NaN|Invalid Date/g,
        (_, before = "") => before + MARK,
      );
const isMarked = (text: string) => marked(text).search(MARKED) >= 0;

/** Which item of which list something is in, and how many texts came before it there. */
type Place = { row: number | null; texts: number };

type Placed = { kid: unknown; item: Place | null };

// React asks for keys on what a list is mapped to, and on little else
const isMapped = (children: unknown[]) =>
  children.length > 1 &&
  children.every((kid) => React.isValidElement(kid) && kid.key !== null);

function makeCleaner() {
  let left = PIECES;
  const count = () => {
    if (--left < 0) giveUp();
  };

  /** Whether `value` is made up, in whole or in part; gives up on anything it can't see into. */
  const isMade = (value: unknown): boolean => {
    if (typeof value === "string") return isMarked(value);
    if (typeof value === "number") return Number.isNaN(value);
    if (typeof value === "function") return true;
    if (!value || typeof value !== "object") return false;
    count();
    if (value instanceof Date) return Number.isNaN(+value);
    if (Array.isArray(value)) return value.some(isMade);
    if (Object.getPrototypeOf(value) !== Object.prototype) return true;
    return Object.values(value).some(isMade);
  };

  // Flat, so React sees fixed places, and keys made of stand-ins can't repeat
  const flatten = (
    children: unknown,
    place: Place,
    item: Place | null = null,
  ): Placed[] => {
    if (!Array.isArray(children)) return [{ kid: children, item }];
    const mapped = isMapped(children);
    return children.flatMap((kid, i) =>
      flatten(
        kid,
        place,
        mapped ? { row: (place.row ?? 0) * ROWS + i, texts: 0 } : item,
      ),
    );
  };

  // Each text its own length: never the same as the one before it, nor as its neighbour's in the next item
  const next = (place: Place, inRow = place.row !== null) =>
    [(place.row ?? 0) + 2 * place.texts++, inRow] as const;

  // `tag` is null in a component of the author's, which must never be given a stand-in
  const clean = (
    children: unknown,
    tag: string | null,
    place: Place,
  ): React.ReactNode[] => {
    const kids = flatten(children, place);
    let made = false;
    let bare = true; // Nothing else in there says anything
    const cleaned = kids.map(({ kid, item }): React.ReactNode => {
      count();
      if (kid == null || typeof kid === "boolean") return kid;
      if (typeof kid === "string" || typeof kid === "number") {
        const text = marked(String(kid));
        const rest = text.replace(MARKED, "");
        if (/[\p{L}\p{N}]/u.test(rest)) bare = false;
        if (rest === text) return kid;
        made = true;
        return text.replace(MARKED, () => dummyText(...next(place)).word);
      }
      if (isStandIn(kid)) {
        made = true;
        return dummyText(...next(place)).word;
      }
      bare = false;
      return element(kid, item ?? place, item !== null);
    });
    if (!made) return cleaned;
    if (tag === null) return giveUp();
    if (!bare) return cleaned;
    if (TEXT.has(tag)) return [];
    return [dummyText(...next(place)).words];
  };

  const element = (
    node: unknown,
    place: Place,
    isItem = false,
  ): React.ReactNode => {
    if (!React.isValidElement<Props>(node)) return giveUp();
    const { type } = node;
    const { children, ...props } = node.props;

    if (PLAIN.has(type)) {
      const { fallback } = props;
      return React.createElement(
        type,
        fallback === undefined ? null : ({ fallback: null } as object),
        ...clean(children, "div", place),
      );
    }

    if (typeof type !== "string") {
      if (isStandIn(type)) giveUp();
      const given: Props = {};
      for (const [name, value] of Object.entries(props)) {
        if (name === "ref") continue;
        if (React.isValidElement(value)) given[name] = element(value, place);
        else if (isMade(value)) giveUp();
        else given[name] = value;
      }
      return React.createElement(
        type as React.ComponentType<Props>,
        given,
        ...clean(children, null, place),
      );
    }

    if (isMarked(type)) giveUp();
    if (DROPPED.has(type)) return null;
    const kept = attributes(type, props);
    const html = (props.dangerouslySetInnerHTML as { __html?: unknown })
      ?.__html;
    if (html !== undefined) {
      return isStandIn(html) || isMade(html)
        ? filled(type, kept, clean(MARK, type, place), place, isItem)
        : React.createElement(type, {
            ...kept,
            dangerouslySetInnerHTML: { __html: html },
          });
    }
    const kids = clean(children, type, place);
    return filled(type, kept, kids, place, isItem);
  };

  // An empty one is filled by the stylesheet, with the text chosen here; a paragraph that's an item itself is a page's, not a row's
  const filled = (
    type: string,
    kept: Props,
    kids: React.ReactNode[],
    place: Place,
    isItem: boolean,
  ) => {
    if (TEXT.has(type) && !kids.length) {
      const at = next(place, place.row !== null && !isItem);
      kept[ATTR_DUMMY] = dummyName(...at);
    }
    return React.createElement(type, kept, ...kids);
  };

  const attributes = (tag: string, props: Props): Props => {
    const kept: Props = {};
    for (const [name, value] of Object.entries(props)) {
      if (name === "ref" || name === "dangerouslySetInnerHTML") continue;
      if (name === "className" && typeof value === "string") {
        kept[name] = value
          .split(/\s+/)
          .filter((part) => !isMarked(part))
          .join(" ");
      } else if (name === "style" && value && typeof value === "object") {
        kept[name] = Object.fromEntries(
          Object.entries(value).filter(([, each]) => !isMade(each)),
        );
      } else if (!isMade(value)) {
        // With its handlers gone, React would warn of a field nobody can change
        const field = /^(input|textarea|select)$/.test(tag);
        kept[
          field && name === "value"
            ? "defaultValue"
            : field && name === "checked"
              ? "defaultChecked"
              : name
        ] = value;
      }
    }
    // Its words would show in place of the picture
    if (tag === "img" && !kept.src) kept.alt = "";
    return kept;
  };

  return clean;
}

/** The markup `render` gives without data, or null if that can't be told. */
export function renderStandIn(
  render: (data: never) => React.ReactNode,
): React.ReactNode {
  const { value, close } = makeStandIn();
  try {
    const nodes = makeCleaner()(render(value as never), "div", {
      row: null,
      texts: 0,
    });
    if (!close()) return null;
    return React.createElement(React.Fragment, null, ...nodes);
  } catch {
    close();
    return null;
  }
}

type StandInProps = {
  render: (data: never) => React.ReactNode;
  id?: string;
  remember?: boolean;
};

/** Once for each skeleton, in a component of its own so any hooks `render` calls are too. */
export const StandIn = React.memo(
  ({ render, id, remember }: StandInProps) => {
    const serverRendered = useServerRendered();
    // Not on the server's own markup, which has to match and keeps the shape it was painted at
    const [known] = React.useState(
      () =>
        !serverRendered &&
        id !== undefined &&
        remember !== false &&
        hasShape(id),
    );
    return known ? null : <>{swapOwnSkeletons(renderStandIn(render))}</>;
  },
  () => true,
);
StandIn.displayName = "StandIn";
