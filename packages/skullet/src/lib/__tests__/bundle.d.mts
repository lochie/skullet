export type DistFixture = {
  bundle(
    name: string,
    code: string,
    platform?: "browser" | "node",
  ): Promise<{ code: string; warnings: string[] }>;
  importDist(relativePath: string): Promise<Record<string, unknown>>;
  cleanup(): void;
};

export declare function buildDistFixture(): DistFixture;
