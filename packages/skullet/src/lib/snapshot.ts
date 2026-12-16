import { ATTR_COVERED, MEDIA_TAGS } from "./constants";

export const MEDIA = new Set(MEDIA_TAGS);
export const REMOVED = "script, noscript, template, base, meta, link";
const REPLACED = new Set(["iframe", "object", "embed"]);
const STRIPPED = new Set([
  "src",
  "srcset",
  "sizes",
  "poster",
  "data",
  "srcdoc",
  "action",
  "formaction",
  "value",
  "alt",
  ATTR_COVERED,
]);

export const fill = (value: string) =>
  value.replace(/[A-Z]/g, "X").replace(/[a-z]/g, "x").replace(/\d/g, "0");

export const isButton = (element: Element) =>
  element.localName === "input" &&
  /^(button|submit|reset)$/.test((element as HTMLInputElement).type);

export function sanitize(root: ParentNode) {
  for (const element of root.querySelectorAll(REMOVED)) element.remove();

  for (const element of root.querySelectorAll("*")) {
    if (REPLACED.has(element.localName)) {
      const stand = document.createElement("span");
      stand.style.cssText = element.getAttribute("style") ?? "";
      stand.style.display ||= "inline-block";
      element.replaceWith(stand);
      continue;
    }

    for (const { name, value } of [...element.attributes]) {
      const lower = name.toLowerCase();
      const unsafe =
        lower.startsWith("on") ||
        STRIPPED.has(lower) ||
        (lower.endsWith("href") && /^\s*javascript:/i.test(value));
      if (unsafe) element.removeAttribute(name);
    }

    if (element.localName === "img") element.setAttribute("alt", "");
    // With no label it sits on another baseline, and a line of it is another height
    if (isButton(element)) element.setAttribute("value", "x");
  }

  for (const source of root.querySelectorAll("video source, picture source")) {
    source.remove();
  }
}

// Chromium never frees an <img> cloned into the live document and then stripped of its src
let inert: Document | undefined;

/** A copy of `root` with its media at their sizes, and each node of it beside the one it copies. */
export function cloneSized(root: HTMLElement) {
  inert ??= document.implementation.createHTMLDocument("");
  const clone = inert.importNode(root, true);
  const show =
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT | NodeFilter.SHOW_COMMENT;
  const original = document.createTreeWalker(root, show);
  const copy = document.createTreeWalker(clone, show);
  const pairs: [original: Node, copy: Node][] = [];
  while (original.nextNode() && copy.nextNode()) {
    pairs.push([original.currentNode, copy.currentNode]);
  }

  for (const [a, b] of pairs) {
    if (MEDIA.has((a as Element).localName) || isReplaced(a)) {
      pin(a as Element, b as HTMLElement);
    }
  }
  return { clone, pairs };
}

const isReplaced = (node: Node) => REPLACED.has((node as Element).localName);

/** Holds `b` to the size of `a`. */
export function pin(a: Element, b: HTMLElement) {
  const rect = a.getBoundingClientRect();
  b.style.boxSizing = "border-box";
  b.style.width = `${rect.width}px`;
  if (rect.width && rect.height) {
    // Its proportions, not its pixels: restored somewhere narrower, it scales down as the real one would
    b.style.maxWidth = "100%";
    b.style.height = "auto";
    b.style.aspectRatio = `${rect.width} / ${rect.height}`;
  } else {
    b.style.height = `${rect.height}px`;
  }
}

/** The markup in `root`, safe to draw from: no scripts, handlers or media sources. Its text is real, so it's for memory only. */
export function serialize(root: HTMLElement): string {
  const { clone } = cloneSized(root);
  sanitize(clone);
  return clone.innerHTML;
}

/** Markup to draw from. `stored` is from an earlier visit, so anything could have written it: nothing in it may load. */
export function restore(html: string, stored = false): DocumentFragment {
  const template = document.createElement("template");
  template.innerHTML = html;
  const { content } = template;
  sanitize(content);
  if (!stored) return content;
  for (const drawn of content.querySelectorAll("svg, style")) {
    drawn.replaceChildren();
  }
  for (const element of content.querySelectorAll("*")) {
    for (const { name, value } of [...element.attributes]) {
      if (
        /(url|src|image|image-set)\(/i.test(value) ||
        (name === "style" && value.includes("\\")) ||
        (value && /^(background|(.*:)?href)$/i.test(name))
      ) {
        element.removeAttribute(name);
      }
    }
  }
  return content;
}

const signature = (element: Element, depth: number): string =>
  [...element.children]
    .map((child) => {
      const classes = [...child.classList].sort().join(".");
      const inner =
        depth > 1 && child.firstElementChild
          ? `(${signature(child, depth - 1)})`
          : "";
      return `${child.localName}${classes ? `.${classes}` : ""}${inner}`;
    })
    .join(",");

export const hash = (value: string) => {
  let h = 5381;
  for (let i = 0; i < value.length; i++) h = (h * 33) ^ value.charCodeAt(i);
  return (h >>> 0).toString(36);
};

/** Identifies content by its page and the shape of its top two levels — the parts that rarely hang on data. */
export function autoKey(element: Element): string | null {
  const shape = signature(element, 2);
  return shape ? `${location.pathname}|${hash(shape)}` : null;
}
