import {
  act,
  Component,
  createContext,
  forwardRef,
  Fragment,
  lazy,
  memo,
  type ReactNode,
  StrictMode,
  Suspense,
  useContext,
  useEffect,
  useImperativeHandle,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { bonesIn } from "@skullet/test-cases";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";
import { dummyText, forgetShapes, SKULLET_CSS } from "../../lib";
import { mask } from "../../lib/visit";
import { Skeleton } from "../Skeleton";
import { renderStandIn } from "../standin";
import { log, Page } from "./served";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// Whatever shape an app's data is
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Render = (data: Any) => ReactNode;

declare module "vitest/browser" {
  interface BrowserCommands {
    serve: () => Promise<string>;
  }
}

let root: Root | null = null;
let container: HTMLElement;

const render = (ui: ReactNode) => act(() => root!.render(ui));
const ghost = () => container.querySelector("[skullet-ghost]")!;
const fellBack = () =>
  ghost().hasAttribute("skullet-inactive") && !ghost().childElementCount;
const html = (fn: Render) => {
  const node = renderStandIn(fn);
  return node === null ? null : renderToString(<>{node}</>);
};

// Less the lengths picked for its empty text
const bare = (markup: string | null) =>
  markup?.replace(/ skullet-dummy="[^"]*"/g, "");

let error: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  error = vi.spyOn(console, "error");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  container = document.body.appendChild(document.createElement("div"));
  container.style.width = "340px";
  root = createRoot(container);
});

afterEach(() => {
  act(() => root?.unmount());
  expect(error).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  forgetShapes();
  document.body.replaceChildren();
});

it("draws a function's own markup, with three rows to a list", async () => {
  render(
    <Skeleton data={null as Any}>
      {(post: Any) => (
        <article>
          <h2>{post.title}</h2>
          <p>{post.body}</p>
          <ul>
            {post.tags.map((tag: Any) => (
              <li key={tag.id}>{tag.name.toUpperCase()}</li>
            ))}
          </ul>
        </article>
      )}
    </Skeleton>,
  );
  await Promise.resolve();
  expect(bare(ghost().innerHTML)).toBe(
    "<article><h2></h2><p></p><ul><li></li><li></li><li></li></ul></article>",
  );
  expect(ghost().hasAttribute("skullet-inactive")).toBe(false);
  expect(bonesIn(container).length).toBeGreaterThan(5);
});

it("takes made-up values out of attributes, and keeps the rest", () => {
  expect(
    html((user) => (
      <a
        href={`/users/${encodeURIComponent(user.id)}`}
        id={user.id}
        title="Profile"
        className={`row is-${user.status}`}
        style={{ width: `${user.score * 10}%`, color: "red" }}
        onClick={() => user.open()}
      >
        <img src={user.avatar} alt={user.name} width={40} height={40} />
      </a>
    )),
  ).toBe(
    `<a title="Profile" class="row" style="color:red"><img width="40" height="40" alt=""/></a>`,
  );
  expect(
    html((user) => (
      <input value={user.name} checked={false} onChange={() => {}} />
    )),
  ).toBe(`<input/>`);
});

it("keeps fixed words beside made-up ones, and fills a div that has only those", () => {
  expect(html((user) => <p>Joined {user.year}</p>)).toContain("Joined ");
  expect(bare(html((user) => <p>{`${user.first} ${user.last}`}</p>))).toBe(
    "<p></p>",
  );
  expect(bare(html((user) => <p>${user.price * 2}</p>))).toBe("<p></p>");
  expect(html((user) => <div>{user.name}</div>)).toMatch(
    /^<div>0+( 0+)+<\/div>$/,
  );
});

it("gives each item of a list its own lengths, whatever its tag, and the same ones every time", () => {
  const lengths = (Item: "div" | "li" | "span") => {
    const markup = () =>
      html((rows) => (
        <section>
          {rows.map((row: Any) => (
            <Item key={row.id}>
              <b>{row.name}</b>
              <p>{row.text}</p>
              <i>by {row.author}</i>
            </Item>
          ))}
          <p>{rows.summary}</p>
        </section>
      ))!;
    expect(markup()).toBe(markup());
    const template = document.createElement("template");
    template.innerHTML = markup();
    const read = (selector: string, kind: "line" | "word") =>
      [...template.content.querySelectorAll(selector)].map((each) => {
        const [group, nth] = (each.getAttribute("skullet-dummy") ?? "").split(
          "-",
        );
        return group
          ? dummyText(Number(nth), group === "row")[kind]
          : each.textContent;
      });
    return {
      names: read("b", "word"),
      lines: read("p", "line"),
      authors: read("i", "word"),
    };
  };
  const { names, lines, authors } = lengths("div");
  expect(new Set(names).size).toBe(3);
  expect(new Set(authors).size).toBe(3);
  expect(new Set(lines).size).toBe(4);
  // On its own, a paragraph says more than in a list
  const alone = lines.pop()!;
  for (const line of lines) expect(line!.length).toBeLessThan(alone.length);
  expect(lengths("li").names).toEqual(names);
  expect(lengths("span").names).toEqual(names);
});

it("keeps a page's own paragraphs long", () => {
  const markup = html((post) => (
    <article>
      {post.body.map((text: Any, i: number) => (
        <p key={i}>{text}</p>
      ))}
    </article>
  ))!;
  const lines = Array.from(
    markup.matchAll(/skullet-dummy="text-(\d)"/g),
    ([, nth]) => dummyText(Number(nth), false).line,
  );
  expect(lines).toHaveLength(3);
  expect(new Set(lines).size).toBe(3);
  for (const line of lines) expect(line.length).toBeGreaterThan(75);
});

describe("components of the author's", () => {
  const ran: string[] = [];
  const Size = createContext("small");
  const useEverything = () => {
    const [count] = useState(() => 1);
    const ref = useRef<unknown>(null);
    useMemo(() => count * 2, [count]);
    useInsertionEffect(() => void ran.push("insertion effect"));
    useLayoutEffect(() => void ran.push("layout effect"));
    useEffect(() => void ran.push("effect"));
    useImperativeHandle(ref, () => ran.push("handle"));
    return useSyncExternalStore(
      () => {
        ran.push("subscribe");
        return () => {};
      },
      () => count,
    );
  };
  const Name = memo(function Name({ children }: { children: ReactNode }) {
    useEverything();
    return <h3 ref={() => void ran.push("ref")}>{children}</h3>;
  });
  const Photo = forwardRef<HTMLImageElement, { src: string }>(
    function Photo(props, ref) {
      useEverything();
      return <img ref={ref} alt="" {...props} />;
    },
  );
  const Both = memo(
    forwardRef<HTMLElement, { text: string }>(function Both({ text }, ref) {
      return <b ref={ref}>{text}</b>;
    }),
  );
  const Card = ({ user }: Any) => {
    useEverything();
    return (
      <section className={useContext(Size)}>
        <Photo src={user.photo} />
        <Name>{user.name}</Name>
        <Both text={user.role} />
        <p>{user.bio}</p>
      </section>
    );
  };
  const CARD = `<section class="large"><img alt=""><h3></h3><b></b><p></p></section>`;

  beforeEach(() => void ran.splice(0));

  it.each([
    ["", Fragment],
    [" in StrictMode", StrictMode],
  ])("draws what they hold, and runs no effect%s", async (_, Mode) => {
    const ui = (size: string) => (
      <Mode>
        <Size.Provider value={size}>
          <Skeleton data={null as Any} remember={false}>
            {(user) => <Card user={user} />}
          </Skeleton>
        </Size.Provider>
      </Mode>
    );
    render(ui("large"));
    await Promise.resolve();
    expect(bare(ghost().innerHTML)).toBe(CARD);
    expect(bonesIn(container).length).toBeGreaterThan(4);
    // A context it read changes while it's loading
    render(ui("larger"));
    expect(bare(ghost().innerHTML)).toBe(CARD);
    render(null);
    expect(ran).toEqual([]);
  });

  it("draws a component for each item of a list", () => {
    render(
      <Skeleton data={null as Any} remember={false}>
        {(users) =>
          users.map((user: Any) => <Card key={user.id} user={user} />)
        }
      </Skeleton>,
    );
    expect(ghost().querySelectorAll("section")).toHaveLength(3);
    const names = [...ghost().querySelectorAll("h3")];
    expect(
      new Set(names.map((name) => name.getAttribute("skullet-dummy"))).size,
    ).toBe(3);
    expect(ran).toEqual([]);
  });

  class Panel extends Component<{ title?: string; children?: ReactNode }> {
    render() {
      return (
        <div title={this.props.title}>
          <Size.Provider value="large">{this.props.children}</Size.Provider>
        </div>
      );
    }
  }
  const Sized = () => <i>{useContext(Size)}</i>;

  it("mounts a class or a provider that's given nothing made up, with what reads its context", () => {
    expect(
      bare(
        html((user) => (
          <Panel title="Profile">
            <Sized />
            <Both text={user.role} />
          </Panel>
        )),
      ),
    ).toBe(`<div title="Profile"><i>large</i><b></b></div>`);
  });

  it.each<[string, Render]>([
    ["a class", (user) => <Panel title={user.name} />],
    ["a class's children", (user) => <Panel>{user.name}</Panel>],
    ["a provider", (user) => <Size.Provider value={user.size} />],
    [
      "a lazy component",
      (user) => {
        const Lazy = lazy(async () => ({ default: Card }));
        return <Lazy user={user} />;
      },
    ],
    [
      "a component with a skeleton of its own",
      (user) => {
        const Own = Object.assign(({ user }: Any) => <p>{user.name}</p>, {
          Skeleton: () => <p>Own</p>,
        });
        return <Own user={user} />;
      },
    ],
  ])("falls back rather than give %s made-up data", (_, each) => {
    render(
      <Skeleton data={null as Any} remember={false}>
        {each}
      </Skeleton>,
    );
    expect(fellBack()).toBe(true);
  });

  it("falls back when one throws, waits or never ends, with nothing in the console", () => {
    const Dated = ({ at }: Any) => <p>{new Date(at).toISOString()}</p>;
    const Waits = () => {
      throw new Promise(() => {});
    };
    const Nested = ({ user }: Any): ReactNode => (
      <ul>
        <Nested user={user} />
      </ul>
    );
    const cases: Render[] = [
      (user) => <Dated at={user.joined} />,
      () => <Waits />,
      (user) => <Nested user={user} />,
    ];
    cases.forEach((each, i) => {
      render(
        <Skeleton key={i} data={null as Any} remember={false}>
          {each}
        </Skeleton>,
      );
      expect(fellBack()).toBe(true);
    });
  });
});

it("holds back nothing else that's waiting, nor waits itself", async () => {
  const scope = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  scope.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    let resolve = () => {};
    let ready = false;
    const waiting = new Promise<void>((done) => {
      resolve = () => {
        ready = true;
        done();
      };
    });
    const Waits = () => {
      if (!ready) throw waiting;
      return skeleton("late");
    };
    const skeleton = (id: string) => (
      <div id={id}>
        <Skeleton data={null as Any} remember={false}>
          {(user) => <p>{user.name}</p>}
        </Skeleton>
      </div>
    );
    const ui = (shown: boolean) => (
      <>
        <Suspense fallback={<i>Waiting</i>}>
          <Waits />
        </Suspense>
        {shown && skeleton("early")}
      </>
    );
    root!.render(ui(false));
    // Past the time React leaves after the fallback itself
    await wait(700);
    root!.render(ui(true));
    await expect.poll(() => container.querySelector("#early")).toBeTruthy();
    const start = performance.now();
    resolve();
    await expect
      .poll(() => container.querySelector("#late [skullet-ghost] p"), {
        interval: 5,
      })
      .toBeTruthy();
    expect(performance.now() - start).toBeLessThan(200);
  } finally {
    scope.IS_REACT_ACT_ENVIRONMENT = true;
  }
});

it.each<[string, Render]>([
  [
    "throws",
    () => {
      throw new Error("No");
    },
  ],
  ["formats a date", (post) => <p>{new Date(post.date).toISOString()}</p>],
  [
    "follows fields for ever",
    (node) => {
      while (node) node = node.next;
      return <p />;
    },
  ],
  [
    "loops on a field",
    (queue) => {
      while (queue.length) queue.pop();
      return <p />;
    },
  ],
  [
    "catches the limit and carries on",
    (queue) => {
      try {
        while (queue.length) queue.pop();
      } catch {
        return <p>Fine</p>;
      }
    },
  ],
  [
    "draws a tree of itself",
    function tree(node: Any): ReactNode {
      return <ul>{node.children.map((child: Any) => tree(child))}</ul>;
    },
  ],
  [
    "makes too much",
    () => Array.from({ length: 5000 }, () => <br key="same" />),
  ],
])("falls back to the generic lines when it %s", (_, each) => {
  render(<Skeleton data={null as Any}>{each}</Skeleton>);
  expect(fellBack()).toBe(true);
});

it("calls the function with nothing made up when there's something better", async () => {
  const made = vi.fn();
  const name = (user: Any) => {
    if (typeof user === "function") made();
    return <p>{user.name}</p>;
  };
  const ada = { name: "Ada" };

  render(
    <Skeleton data={null as Any} sample={ada}>
      {name}
    </Skeleton>,
  );
  expect(ghost().textContent).toBe("Ada");

  const ui = (data: Any) => (
    <Skeleton key="shown" id="user" data={data}>
      {name}
    </Skeleton>
  );
  render(ui(ada));
  render(ui(null));
  expect(ghost().textContent).toBe("Ada");

  // Away and back, so only the remembered shape is left
  render(null);
  render(ui(null));
  expect(container.querySelector("[skullet-snapshot]")!.textContent).toBe(
    mask("Ada"),
  );
  expect(made).not.toHaveBeenCalled();
});

it("keeps what the server drew as it hydrates, then reveals over it", async () => {
  const styles = document.createElement("style");
  styles.textContent = SKULLET_CSS;
  const server = document.createElement("div");
  document.body.append(styles, server);
  server.innerHTML = await commands.serve();
  const drawn = server.querySelector("[skullet-ghost] section")!;
  const before = server.querySelector("[skullet-ghost]")!.innerHTML;
  const { height } = server.getBoundingClientRect();
  expect(bare(drawn.outerHTML)).toContain("<h3></h3><p></p>");
  let hydrated: Root;
  const recovered = vi.fn();
  act(() => {
    hydrated = hydrateRoot(server, <Page />, { onRecoverableError: recovered });
  });
  act(() => hydrated.render(<Page />));
  expect(server.querySelector("[skullet-ghost] section")).toBe(drawn);
  expect(server.querySelector("[skullet-ghost]")!.innerHTML).toBe(before);
  expect(server.getBoundingClientRect().height).toBe(height);
  expect(recovered).not.toHaveBeenCalled();
  expect(log).toEqual([]);
  await expect.poll(() => bonesIn(server).length).toBeGreaterThan(4);

  const user = { name: "Ada", bio: "Wrote the first program.", tags: ["a"] };
  act(() => hydrated.render(<Page user={user} />));
  expect(server.textContent).toContain("Wrote the first program.");
  act(() => hydrated.unmount());
});

it("leaves nothing that can be read in a store written to while rendering, nor the page's title", async () => {
  document.title = "Team";
  const shared = { once: "", last: "" };
  const Store = createContext({ once: "", last: "" });
  const given = { once: "", last: "" };
  const Writer = ({ user }: Any) => {
    for (const store of [shared, useContext(Store)]) {
      store.last = document.title = `${user.name}`;
      store.once ||= store.last;
    }
    return (
      <p>
        {user.name} {shared.once}
      </p>
    );
  };
  const show = (data: unknown) =>
    act(async () =>
      root!.render(
        <Store.Provider value={given}>
          <Skeleton data={data}>
            {(user: Any) => <Writer user={user} />}
          </Skeleton>
        </Store.Provider>,
      ),
    );
  await show(null);
  expect(ghost().querySelector("p")).not.toBeNull();
  expect(document.title).toBe("Team");
  for (const { once } of [shared, given]) {
    expect(once).not.toMatch(/[\x20-\x7e]/);
  }
  await show({ name: "Ada" });
  expect([shared.last, given.last, document.title]).toEqual(
    Array(3).fill("Ada"),
  );
  expect(container.textContent).toMatch(/Ada [^\x20-\x7e]*$/);
});
