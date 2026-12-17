import { act, type ReactNode } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { bonesIn } from "@skullet/test-cases";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dummyText, forgetShapes } from "../../lib";
import { mask } from "../../lib/visit";
import { Skeleton } from "../Skeleton";
import { renderStandIn } from "../standin";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// Whatever shape an app's data is
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Render = (data: Any) => ReactNode;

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

it("never gives a component a stand-in, in any form", () => {
  const seen = vi.fn();
  const Spy = (props: Record<string, unknown>) => {
    seen(props);
    return null;
  };
  const cases: Render[] = [
    (user) => <Spy user={user} />,
    (user) => <Spy id={user.id} />,
    (user) => <Spy path={`/users/${user.id}`} />,
    (user) => <Spy total={user.count + 1} size={user.count * 2} />,
    (user) => <Spy options={{ deep: [user.id] }} />,
    (user) => <Spy load={() => user.id} />,
    (user) => <Spy>{user.name}</Spy>,
    (user) => (
      <p>
        <Spy {...{ date: new Date(user.date) }} />
      </p>
    ),
  ];
  for (const each of cases) {
    render(
      <Skeleton key={String(each)} data={null as Any}>
        {each}
      </Skeleton>,
    );
    expect(fellBack(), String(each)).toBe(true);
  }
  expect(seen).not.toHaveBeenCalled();
});

it("keeps a component that needs no data", () => {
  const Card = ({ children }: { children?: ReactNode }) => (
    <section>{children}</section>
  );
  const markup = html((user) => (
    <Card>
      <h3>{user.name}</h3>
    </Card>
  ));
  expect(bare(markup)).toBe("<section><h3></h3></section>");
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

it("hydrates what the server drew", () => {
  const ui = (
    <Skeleton id="served" data={null as Any}>
      {(user: Any) => (
        <div className={user.kind}>
          <h3>{user.name}</h3>
          <p>
            {user.city}, joined {user.year}
          </p>
        </div>
      )}
    </Skeleton>
  );
  const server = document.body.appendChild(document.createElement("div"));
  server.innerHTML = renderToString(ui);
  error.mockClear(); // React's, for rendering a layout effect as a server would
  const drawn = server.querySelector("[skullet-ghost]")!;
  const before = drawn.innerHTML;
  expect(bare(before)).toContain("<h3></h3>");
  let hydrated: Root;
  act(() => {
    hydrated = hydrateRoot(server, ui);
  });
  expect(server.querySelector("[skullet-ghost]")).toBe(drawn);
  expect(drawn.innerHTML).toBe(before);
  act(() => hydrated.unmount());
});
