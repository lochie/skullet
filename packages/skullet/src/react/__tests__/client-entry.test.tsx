// @vitest-environment node
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

describe("react/client", () => {
  it("server-renders a skeleton without the boot script, until the default entry registers it", async () => {
    const { Skeleton } = await import("../client");
    const ui = (
      <Skeleton loading>
        <p>Ada</p>
      </Skeleton>
    );
    expect(renderToString(ui)).not.toContain("<script");

    await import("..");
    expect(renderToString(ui)).toContain("<script");
  });
});
