type Names = {
  count: number;
  /** `.class`, `#id`, and `@attribute` for one a `::before` prints, so its length takes room. */
  tokens: Set<string>;
  /** Each attribute selector, under the attribute it tests. */
  tests: Map<string, Set<string>>;
  properties?: Set<string>;
};

/** What a page's own selectors can tell apart: the only names and values a stored shape may hold. */
export type Vocabulary = {
  has: (token: string) => boolean;
  hasProperty: (name: string) => boolean;
  testsFor: (attribute: string) => string[];
  /** A stylesheet couldn't be read, so a name missing here may still be one it selects by. */
  partial: boolean;
};

const NAME = String.raw`(?:\\[\da-f]{1,6}\s?|\\.|[\w-]|[^\0-\x7f])+`;
const SELECTOR = new RegExp(
  String.raw`([.#]${NAME})|\[(?:[\w*]*\|)?((${NAME})(?:[^"\]]*"(?:\\.|[^"\\])*")?[^"\]]*\])`,
  "gi",
);

const unescape = (value: string) =>
  value.replace(/\\(?:([\da-f]{1,6})\s?|(.))/gi, (_, hex, character) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : character,
  );

// Throws for a stylesheet from another origin, served without CORS
const readable = (sheet: CSSStyleSheet | null) => {
  try {
    return sheet?.cssRules;
  } catch {
    return null;
  }
};
const rulesOf = (sheet: CSSStyleSheet | null) => readable(sheet) ?? [];

function walk(rules: ArrayLike<CSSRule>, names: Names) {
  for (const rule of Array.from(rules) as (CSSStyleRule &
    CSSImportRule & { start?: string; end?: string })[]) {
    const selector = rule.selectorText ?? `${rule.start} ${rule.end}`;
    for (const [, name, test, attribute] of selector.matchAll(SELECTOR)) {
      if (name) names.tokens.add(unescape(name));
      else {
        const key = unescape(attribute!).toLowerCase();
        const tests = names.tests.get(key) ?? new Set();
        names.tests.set(key, tests.add(`[${test}`));
      }
    }
    for (const [, name] of rule.style?.content?.matchAll(
      /attr\(\s*([\w-]+)/g,
    ) ?? []) {
      names.tokens.add(`@${name!.toLowerCase()}`);
    }
    walk(rule.cssRules ?? rulesOf(rule.styleSheet), names);
  }
}

// Counted, as a CSS-in-JS library adds rules to the one sheet
const known = new WeakMap<CSSStyleSheet, Names>();

function namesIn(sheet: CSSStyleSheet): Names {
  const rules = rulesOf(sheet);
  let names = known.get(sheet);
  if (names?.count !== rules.length) {
    names = { count: rules.length, tokens: new Set(), tests: new Map() };
    walk(rules, names);
    known.set(sheet, names);
  }
  return names!;
}

const propertiesIn = (sheet: CSSStyleSheet) =>
  (namesIn(sheet).properties ??= new Set(
    Array.from(rulesOf(sheet), (rule) => rule.cssText)
      .join("")
      .match(/--[\w-]+/g),
  ));

function once<T>(work: (name: string) => T) {
  const known = new Map<string, T>();
  return (name: string): T => {
    if (!known.has(name)) known.set(name, work(name));
    return known.get(name)!;
  };
}

/** The names in every stylesheet that reaches `element`, or with `hurry` in those read before, as reading one is slow. */
export function vocabularyOf(element: Element, hurry = false): Vocabulary {
  const root = element.getRootNode() as Document;
  const sheets = [
    ...root.styleSheets,
    ...(root.adoptedStyleSheets ?? []),
  ].filter((sheet) => !hurry || known.has(sheet));
  const all = sheets.map((sheet) =>
    hurry ? known.get(sheet)! : namesIn(sheet),
  );
  return {
    // A list asks for the same few names once a row
    has: once((token) => all.some(({ tokens }) => tokens.has(token))),
    hasProperty: once((name) =>
      sheets.some((sheet) => propertiesIn(sheet).has(name)),
    ),
    testsFor: once((name) =>
      all.flatMap(({ tests }) => [...(tests.get(name) ?? [])]),
    ),
    partial: sheets.some((sheet) => readable(sheet) === null),
  };
}

/** A value matching `hits`, the page's own selectors that the real one does, spelled from them alone. */
export function standIn(hits: string[], kept = ""): string {
  const spelled = (operator: RegExp) =>
    hits
      .map((test) => /([~|^$*]?=)\s*"((?:\\.|[^"\\])*)"/.exec(test))
      .filter((parts) => parts && operator.test(parts[1]!))
      .map((parts) => unescape(parts![2]!))
      .sort((a, b) => b.length - a.length);

  return (
    spelled(/^=/)[0] ??
    [spelled(/[|^]/)[0], kept, ...spelled(/[~*]/), spelled(/\$/)[0]]
      .filter(Boolean)
      .join(" ")
  );
}
