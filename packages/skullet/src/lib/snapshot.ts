import { ATTR_APART, ATTR_COVERED, MEDIA_TAGS } from "./constants";
import { native } from "./native";

export const MEDIA = new Set(MEDIA_TAGS);
export const REMOVED = `script, noscript, template, base, meta, link, [${ATTR_APART}]`;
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

/** Takes out of `root` what runs or loads; returns what stands in for each element it replaced. */
export function sanitize(root: ParentNode) {
  const stands = new Map<Node, HTMLElement>();
  for (const element of root.querySelectorAll(REMOVED)) element.remove();

  for (const node of root.querySelectorAll("*")) {
    const element = native(node);
    if (REPLACED.has(element.localName)) {
      const stand = document.createElement("span");
      stand.style.cssText = element.getAttribute("style") ?? "";
      stand.style.display ||= "inline-block";
      element.replaceWith(stand);
      stands.set(node, stand);
      continue;
    }

    for (const attribute of element.hasAttributes()
      ? [...element.attributes]
      : []) {
      const { name, value } = attribute;
      const lower = name.toLowerCase();
      const unsafe =
        lower.startsWith("on") ||
        STRIPPED.has(lower) ||
        (lower.endsWith("href") && /^\s*javascript:/i.test(value));
      // The node, as a name is lowercased first and can miss
      if (unsafe) element.removeAttributeNode(attribute);
    }

    if (element.localName === "img") element.setAttribute("alt", "");
    // With no label it sits on another baseline, and a line of it is another height
    if (isButton(node)) element.setAttribute("value", "x");
  }

  for (const source of root.querySelectorAll("video source, picture source")) {
    source.remove();
  }
  return stands;
}

// Chromium never frees an <img> cloned into the live document and then stripped of its src
let inert: Document | undefined;

/** A copy of `root` with its media at their sizes. */
export function cloneSized(root: HTMLElement) {
  inert ??= document.implementation.createHTMLDocument("");
  const clone = inert.importNode(root, true);
  const media = `${[...MEDIA, ...REPLACED]}`;
  const copies = clone.querySelectorAll<HTMLElement>(media);
  root.querySelectorAll(media).forEach((node, i) => pin(node, copies[i]!));
  return clone;
}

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
  for (const node of content.querySelectorAll("*")) {
    const element = native(node);
    for (const attribute of [...element.attributes]) {
      const { name, value } = attribute;
      if (
        /(url|src|image|image-set)\(/i.test(value) ||
        (name === "style" && value.includes("\\")) ||
        (value && /^(background|(.*:)?href)$/i.test(name))
      ) {
        element.removeAttributeNode(attribute);
      }
    }
  }
  return content;
}

const signature = (element: Element, depth: number): string =>
  [...native(element).children]
    .map((node) => {
      const child = native(node);
      const classes = [...child.classList].sort().join(".");
      const inner =
        depth > 1 && child.firstElementChild
          ? `(${signature(node, depth - 1)})`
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
