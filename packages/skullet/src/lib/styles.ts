import {
  ATTR_BAR,
  ATTR_BLOCK,
  ATTR_LAYER,
  ATTR_COVERED,
  ATTR_EXITING,
  ATTR_GHOST,
  ATTR_INACTIVE,
  ATTR_IGNORE,
  ATTR_LOADING,
  ATTR_OWN,
  ATTR_PANE,
  ATTR_REVEAL,
  ATTR_STATUS,
  ATTR_SNAPSHOT,
  ATTR_XRAY,
  BASE,
  MEDIA_TAGS,
  TEXT_TAGS,
} from "./constants";

const media = MEDIA_TAGS.join(", ");
const text = TEXT_TAGS.join(", ");
// Taken out of flow and hidden from screen readers, an empty element is a library's layout probe, not text awaiting data
const probe = `:scope [aria-hidden="true"] :is([style*="position: absolute"], [style*="position:absolute"])`;
// An empty, hidden <i> is an icon by convention, however its class draws it: it never waits for text
const icon = `i[aria-hidden="true"]`;
// The inner :is() looks spare, but WebKit ignores a descendant selector straight inside :not() in @scope
const untouched = `:not(:is(svg *, [${ATTR_IGNORE}], [${ATTR_IGNORE}] *, ${probe}, ${icon}))`;
const emptyText = `:scope :is(${text}):empty${untouched}`;

const WORDS = "000000 00000";
const SENTENCES =
  "0000 000000 00000 000 0000000 00 0000 00000 000000 0000 00000 000 00000 0000000 0000 00 000000 0000 00000 0000 000 000000";
const firstOf = (count: number) =>
  SENTENCES.split(" ").slice(0, count).join(" ");

// Content shown before was really empty there, so only text still awaiting data gets more than a stub. What an element can tell of itself goes first, as each rule is tried on every element
const awaiting = (tags: string, where = "") =>
  `:scope :is(${tags}):empty${where}:is([${ATTR_GHOST}] *)${untouched}`;
const CELLS = ":is(td, th, a, button, label)";
const WORDY = "h1, h2, h3, h4, h5, h6, li, dt, td, th";
const LONG = "p, dd";

// What empty text is filled with by what its tag usually holds: a couple of words, or a couple of sentences
const fill = (words: string, sentences: string, where = "") =>
  [
    [awaiting(LONG, where), sentences],
    [awaiting(LONG, `${where}:is(${CELLS} *)`), words],
    [awaiting(WORDY, where), words],
  ]
    .map(
      ([selector, content]) => `
  :where(${selector})::before {
    content: "${content}";
  }
`,
    )
    .join("");

// So siblings differ a little, as do list items and table rows: what's in one goes by its row
const VARIED = [
  ["3n + 2", "00000 000", firstOf(17)],
  ["3n", "0000 000000", firstOf(15)],
] as const;
const FILLER =
  fill(WORDS, SENTENCES) +
  VARIED.map(([nth, words, sentences]) =>
    fill(
      words,
      sentences,
      `:is(:nth-child(${nth}):not(:is(:is(li, tr) *)), :is(li, tr):nth-child(${nth}) *)`,
    ),
  ).join("");

// An ignored element with nothing in it, like a divider line: a surface like any container's, so on screen throughout
export const KEPT = `:is([${ATTR_IGNORE}], [${ATTR_IGNORE}] *):empty:not(${media})`;

/** The whole stylesheet, for rendering into a page yourself. */
export const SKULLET_CSS = `
[${ATTR_REVEAL}] {
  position: relative;
}

skullet-reveal {
  display: block;
}

skullet-reveal[loading]:not(:defined) {
  visibility: hidden;
}

[${ATTR_PANE}] {
  display: block;
}

/* Out of flow, a pane holds in its content's top margin: this one meets it and cancels it */
[${ATTR_EXITING}]::before {
  content: "";
  display: block;
  margin-top: var(--skullet-lead, 0);
}

[${ATTR_LOADING}] {
  position: relative;
  -webkit-user-select: none;
  user-select: none;
  pointer-events: none;
}

[${ATTR_INACTIVE}] {
  display: none !important;
}

/* Keep positioned descendants below the later sibling bones layer. */
[${ATTR_LOADING}] > :is([${ATTR_GHOST}], [${ATTR_SNAPSHOT}]) {
  isolation: isolate;
}

[${ATTR_LAYER}] {
  position: absolute;
  inset: 0;
  overflow: visible;
}

[${ATTR_BAR}] {
  display: block;
  background-color: ${BASE};
  background-repeat: no-repeat;
}

/* Holds its own light; no weight, so any position given to it wins */
:where([${ATTR_BAR}]) {
  position: relative;
  isolation: isolate;
}

/* Containers keep their surface; what they hold is drawn by bones, measured before the first paint */
@scope ([${ATTR_LOADING}]) to ([${ATTR_OWN}], [${ATTR_LAYER}]) {
  :scope,
  :scope * {
    color: transparent !important;
    -webkit-text-fill-color: transparent !important;
    text-shadow: none !important;
    text-decoration-color: transparent !important;
  }

  :scope ::placeholder {
    color: transparent !important;
  }

  /* A line to measure in empty text; content only, never a size, or a dot-sized span would grow round it; :where() so an icon's own ::before wins */
  :where(${emptyText})::before {
    content: "000000";
  }
${FILLER}
  /* Sentences kept to one line don't push what's beside them, or the page, wider */
  :where(${awaiting(LONG, `:not(:is(${CELLS} *))`)}) {
    min-width: 0;
    overflow-x: clip;
  }

  /* That line gives a decorative dot a baseline it won't have once loaded; layout containment takes it away */
  ${emptyText}:is([aria-hidden="true"], [${ATTR_BLOCK}]) {
    contain: layout;
  }

  /* Leaves are drawn by bones, so their own paint never shows; visibility, as measuring reads it */
  :scope :is(:not(:has(*)):not(:where(${KEPT})), ${media}, [${ATTR_COVERED}], [${ATTR_BLOCK}]):not(svg *) {
    visibility: hidden !important;
  }

  /* No script to measure: a bar struck through each line of text instead */
  @media (scripting: none) {
    :scope :not(:has(*)):not(svg *) {
      visibility: visible !important;
    }

    :scope,
    :scope * {
      text-decoration: line-through ${BASE} !important;
      text-decoration-thickness: 0.72em !important;
      text-decoration-skip-ink: none !important;
    }

    :scope :is(${media}, [${ATTR_BLOCK}]):not(svg *) {
      visibility: visible !important;
      background: ${BASE} !important;
    }

    :scope svg * {
      fill: transparent !important;
      stroke: transparent !important;
    }

    :scope :is(img, video) {
      object-position: -100vw 0;
    }
  }
}

/* Read by screen readers in the skeleton's place, never seen */
[${ATTR_STATUS}] {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* Debug x-ray: the ghost shown through its bones, to see what was measured */
[${ATTR_XRAY}] [${ATTR_LOADING}] [${ATTR_GHOST}],
[${ATTR_XRAY}] [${ATTR_LOADING}] [${ATTR_GHOST}] *:not(svg *) {
  visibility: visible !important;
  color: rgb(255 0 80 / 0.7) !important;
  -webkit-text-fill-color: rgb(255 0 80 / 0.7) !important;
}

/* Lets addStyles see a stylesheet already on the page, from styles.css or a server render */
:root {
  --skullet: 1;
}`;

let styleEl: HTMLStyleElement | null = null;
let refCount = 0;

let present = false;

/** Already on the page — server-rendered, hoisted by React, or imported as styles.css. Asked once for everything mounting together, and again later, as it can go with the markup it came in. */
export const hasStyles = () => {
  if (present) return true;
  present =
    !styleEl && // Ours goes with its last reference
    !!getComputedStyle(document.documentElement).getPropertyValue("--skullet");
  if (present) queueMicrotask(() => (present = false));
  return present;
};

/** Told as a rendered stylesheet leaves the page with what rendered it; whatever is still drawn gets one of its own. */
export function stylesLeft(nonce?: string) {
  present = false;
  // Still there for now, and may have been seen again since
  queueMicrotask(() => {
    present = false;
    if (!refCount) return;
    refCount--;
    addStyles(nonce);
  });
}

/** In the page while anything holds a reference. One blocked for want of a nonce is replaced by the first caller to bring it. */
export function addStyles(nonce?: string) {
  refCount++;
  if (styleEl && (styleEl.sheet || !nonce)) return;

  if (hasStyles()) return;

  styleEl?.remove();
  styleEl = document.createElement("style");
  if (nonce) styleEl.nonce = nonce;
  styleEl.dataset.skullet = "true";
  styleEl.textContent = SKULLET_CSS;
  document.head.appendChild(styleEl);
}

export function removeStyles() {
  refCount--;
  if (refCount > 0 || !styleEl) return;

  styleEl.remove();
  styleEl = null;
}
