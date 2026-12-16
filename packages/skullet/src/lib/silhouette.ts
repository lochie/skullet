const SVG = "http://www.w3.org/2000/svg";

/** An `<svg>` to draw flat and filled, placed in px from the bone's corner. */
export type Shape = {
  svg: SVGSVGElement;
  x: number;
  y: number;
  width: number;
  height: number;
};

const GROUPS = new Set(["svg", "g", "a"]);
const SOLIDS = new Set(["circle", "ellipse", "polygon", "rect"]);
const SHAPES = new Set([...SOLIDS, "line", "path", "polyline"]);
const REFERENCES = "use, image, text, foreignObject";

const GEOMETRY =
  "cx cy d height pathLength points preserveAspectRatio r rx ry transform viewBox width x x1 x2 y y1 y2";

const MAX_SHAPES = 60; // past this it's an illustration, whose outline is mostly its box

export const svgNode = <T extends keyof SVGElementTagNameMap>(
  tag: T,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[T] => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, String(value));
  }
  return node;
};

// Loading text is transparent, so `currentColor` is too: only "none" says there's no paint
const paints = (element: Element, name: "fill" | "stroke", value: string) =>
  value !== "none" && element.getAttribute(name) !== "transparent";

// An outlined icon fills in, unless it's only straight strokes: a chevron or a tick is its lines
const encloses = (element: Element) =>
  SOLIDS.has(element.localName) ||
  (element.localName === "path" &&
    /[zacsqt]/i.test(element.getAttribute("d") ?? ""));

const geometryOf = (element: Element) => {
  const copy = document.createElementNS(SVG, element.localName);
  for (const name of GEOMETRY.split(" ")) {
    const value = element.getAttribute(name);
    if (value !== null) copy.setAttribute(name, value);
  }
  return copy as SVGElement;
};

function flatten(element: Element): SVGElement | null {
  const style = getComputedStyle(element);
  if (style.display === "none" || style.opacity === "0") return null;

  if (GROUPS.has(element.localName)) {
    const group = geometryOf(element);
    for (const child of element.children) {
      const flat = flatten(child);
      if (flat) group.append(flat);
    }
    return group.firstChild ? group : null;
  }

  if (!SHAPES.has(element.localName)) return null;
  const filled = paints(element, "fill", style.fill);
  const stroked =
    paints(element, "stroke", style.stroke) && parseFloat(style.strokeWidth);
  if (!filled && !stroked) return null;

  const shape = geometryOf(element);
  shape.setAttribute("fill", filled || encloses(element) ? "#fff" : "none");
  shape.setAttribute("fill-rule", style.fillRule);
  if (stroked) {
    shape.setAttribute("stroke", "#fff");
    shape.setAttribute("stroke-width", style.strokeWidth);
    shape.setAttribute("stroke-linecap", style.strokeLinecap);
    shape.setAttribute("stroke-linejoin", style.strokeLinejoin);
    shape.setAttribute("vector-effect", style.vectorEffect);
  }
  return shape;
}

/** What `svg` paints, in white; null where its box says it better. */
export function silhouetteOf({ svg, x, y, width, height }: Shape) {
  if (svg.querySelector(REFERENCES)) return null;
  if (svg.getElementsByTagName("*").length > MAX_SHAPES) return null;
  const flat = flatten(svg);
  if (!flat) return null;
  for (const [name, value] of Object.entries({ x, y, width, height })) {
    flat.setAttribute(name, String(value));
  }

  // Its place already counts any shift, so only the turn and the flip are left
  const style = getComputedStyle(svg);
  const turned = svgNode("g");
  const { a, b, c, d } = new DOMMatrix(
    style.transform === "none" ? "" : style.transform,
  );
  turned.style.transform = `matrix(${a}, ${b}, ${c}, ${d}, 0, 0)`;
  turned.style.rotate = style.rotate;
  turned.style.scale = style.scale;
  turned.style.transformOrigin = `${x + width / 2}px ${y + height / 2}px`;
  turned.append(flat);
  return turned;
}
