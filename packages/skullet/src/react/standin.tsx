"use client";

import React from "react";
import {
  ATTR_DUMMY,
  ATTR_STANDIN,
  boxFor,
  cleanClass,
  cleanText,
  DROPPED,
  dummyName,
  giveUp,
  hasShape,
  isLoaded,
  isMarked,
  isStandIn,
  makeBudget,
  makeStandIn,
  MARK,
  nextText,
  ROWS,
  TEXT_TAGS,
  wordsFor,
  type TextPlace,
} from "../lib";
import { swapOwnSkeletons, useServerRendered } from "./parts";

/*
 * Content that's a function has no markup until there's data, so with no `sample` it's called with a
 * stand-in (see standin.ts in lib), and its components in turn. Anything it can't be sure of throws,
 * and the caller draws the generic lines instead.
 */

const PLAIN = new Set<unknown>([
  React.Fragment,
  React.StrictMode,
  React.Suspense,
]);
const TEXT = new Set(TEXT_TAGS);

type Props = Record<string, unknown>;

const hasOwnSkeleton = (type: unknown) =>
  !isStandIn(type) && !!(type as { Skeleton?: unknown }).Skeleton;

type Component = (props: Props, ref: null) => unknown;

/** The function an element's component is, through any `memo` or `forwardRef`; null for a class, a provider or a lazy one. */
function componentOf(node: unknown): Component | null {
  if (isStandIn(node) || !React.isValidElement(node)) return null;
  let type: unknown = node.type;
  if (PLAIN.has(type) || hasOwnSkeleton(type)) return null;
  while (type && !isStandIn(type)) {
    if (typeof type === "function") {
      const isClass = type.prototype instanceof React.Component;
      return isClass ? null : (type as Component);
    }
    const wrapper = type as { type?: unknown; render?: unknown };
    type = wrapper.render ?? wrapper.type;
  }
  return null;
}

/** And whether React mounts what it's in. */
type Place = TextPlace & { mounted: boolean };

type Placed = { kid: unknown; item: Place | null };

// React asks for keys on what a list is mapped to, and on little else
const isMapped = (children: unknown[]) =>
  children.length > 1 &&
  children.every((kid) => React.isValidElement(kid) && kid.key !== null);

function makeCleaner() {
  const { count, isMade } = makeBudget();

  /** Whether a component is given anything made up itself, whatever the elements it's given hold. */
  const isGiven = ({ children, ref: _ref, ...props }: Props) =>
    [...Object.values(props), ...[children].flat(Infinity)].some(
      (value) => !React.isValidElement(value) && isMade(value),
    );

  // Flat, so React sees fixed places, and keys made of stand-ins can't repeat
  const flatten = (
    children: unknown,
    place: Place,
    item: Place | null = null,
  ): Placed[] => {
    if (!Array.isArray(children)) {
      const component = componentOf(children);
      if (!component) return [{ kid: children, item }];
      const { props } = children as React.ReactElement<Props>;
      // In a provider or a class, one that's given nothing made up is mounted too, as it may read their context
      if (place.mounted && !isGiven(props)) return [{ kid: children, item }];
      count();
      return flatten(component(props, null), place, item);
    }
    const mapped = isMapped(children);
    return children.flatMap((kid, i) =>
      flatten(
        kid,
        place,
        mapped
          ? { ...place, row: (place.row ?? 0) * ROWS + i, texts: 0 }
          : item,
      ),
    );
  };

  // `tag` is null straight inside a component React mounts, which must never be given made-up text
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
        const text = cleanText(String(kid), place);
        if (text.says) bare = false;
        if (!text.made) return kid;
        made = true;
        return text.text;
      }
      if (isStandIn(kid)) {
        made = true;
        return cleanText(MARK, place).text;
      }
      bare = false;
      return element(kid, item ?? place, item !== null);
    });
    if (!made) return cleaned;
    if (tag === null) return giveUp();
    if (!bare) return cleaned;
    if (TEXT.has(tag)) return [];
    return [wordsFor(place)];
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
      return mounted(node, place);
    }

    if (isMarked(type)) giveUp();
    if (DROPPED.has(type)) return null;
    const kept = attributes(type, props);
    const box = boxFor(type);
    if (box !== type) return React.createElement(box, kept);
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

  /** A component React has to mount, as it can't be called: never with anything made up, as its effects run. */
  const mounted = (node: React.ReactElement<Props>, place: Place) => {
    const { children, ...props } = node.props;
    if (isStandIn(node.type) || isGiven(props)) giveUp();
    const outer = place.mounted;
    place.mounted = true;
    const given: Props = {};
    for (const [name, value] of Object.entries(props)) {
      if (name === "ref") continue;
      if (React.isValidElement(value)) {
        const nodes = clean(value, null, place);
        given[name] =
          nodes.length === 1
            ? nodes[0]
            : React.createElement(React.Fragment, null, ...nodes);
      } else given[name] = value;
    }
    const kids = clean(children, null, place);
    place.mounted = outer;
    return React.createElement(
      node.type as React.ComponentType<Props>,
      given,
      ...kids,
    );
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
      const at = nextText(place, place.row !== null && !isItem);
      kept[ATTR_DUMMY] = dummyName(...at);
    }
    return React.createElement(type, kept, ...kids);
  };

  const attributes = (tag: string, props: Props): Props => {
    const kept: Props = {};
    for (const [name, value] of Object.entries(props)) {
      if (name === "ref" || name === "dangerouslySetInnerHTML") continue;
      if (isLoaded(tag, name)) continue;
      if (name === "className" && typeof value === "string") {
        kept[name] = cleanClass(value);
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
    if (tag === "img") kept.alt = "";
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
      mounted: false,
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

type Drawn = { nodes?: React.ReactNode };
type ProbeProps = Pick<StandInProps, "render"> & { drawn: Drawn };

/**
 * Calls the author's components, then sets state: React throws that render away and starts over, their effects
 * with it. Not by suspending, as React holds back whatever resolves within 300ms (500ms in 18) of a fallback.
 */
const Probe = ({ render, drawn }: ProbeProps) => {
  const [, startOver] = React.useReducer(() => true, false);
  if (drawn.nodes === undefined) {
    drawn.nodes = swapOwnSkeletons(renderStandIn(render)) ?? null;
    startOver();
  }
  return null;
};

const Result = ({ drawn }: { drawn: Drawn }) => <>{drawn.nodes}</>;

/** Takes the probe out once it's done, as React would expect the hooks it called of its next render. */
class Draw extends React.Component<
  Pick<StandInProps, "render">,
  { probing: boolean }
> {
  state = { probing: true };
  drawn: Drawn = {};

  // Rendered again before it's out, as in a hidden `Activity`: what it drew stands
  static getDerivedStateFromError() {
    return { probing: false };
  }

  componentDidMount() {
    this.setState({ probing: false });
  }

  render() {
    const { drawn } = this;
    // Siblings render in order, so the result has what the probe drew
    return (
      <>
        {this.state.probing && (
          <Probe render={this.props.render} drawn={drawn} />
        )}
        <Result drawn={drawn} />
      </>
    );
  }
}

const ServerMarkup = ({ render }: Pick<StandInProps, "render">) => (
  <div {...{ [ATTR_STANDIN]: "" }}>
    {swapOwnSkeletons(renderStandIn(render))}
  </div>
);

// Hydration leaves the server's markup as it is, so no component is called or mounted again; one element, as React 19 empties it for a new `__html` object
const SERVED = (
  <div
    {...{ [ATTR_STANDIN]: "" }}
    suppressHydrationWarning
    dangerouslySetInnerHTML={{ __html: "" }}
  />
);

/** Once for each skeleton. */
export const StandIn = React.memo(
  ({ render, id, remember }: StandInProps) => {
    const [serverRendered] = React.useState(useServerRendered());
    // Not on the server's own markup, which has to match and keeps the shape it was painted at
    const [known] = React.useState(
      () =>
        !serverRendered &&
        id !== undefined &&
        remember !== false &&
        hasShape(id),
    );
    if (serverRendered) {
      return typeof window === "undefined" ? (
        <ServerMarkup render={render} />
      ) : (
        SERVED
      );
    }
    return known ? null : <Draw render={render} />;
  },
  () => true,
);
StandIn.displayName = "StandIn";
