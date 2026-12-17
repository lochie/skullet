declare const process: { env: { NODE_ENV?: string } };

export function isDev() {
  try {
    // Bundlers replace the whole expression; with none, `process` doesn't exist
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}

let warned: Set<string> | undefined;

export function warnOnce(id: string, message: string) {
  if (!isDev()) return;
  warned ??= new Set();
  if (warned.has(id)) return;
  warned.add(id);
  // eslint-disable-next-line no-console
  console.warn(`[skullet] ${message}`);
}

export const fill = (value: string) =>
  value.replace(/[A-Z]/g, "X").replace(/[a-z]/g, "x").replace(/\d/g, "0");

const URL_LIKE = /^(https?:|\/|data:|blob:)/;

/** Same keys and lengths as `data`, with every string replaced by filler. */
export function sampleFrom(data: unknown): unknown {
  if (typeof data === "string") return URL_LIKE.test(data) ? "" : fill(data);
  if (Array.isArray(data)) return data.map(sampleFrom);
  if (data instanceof Date) return data;
  if (data && typeof data === "object") {
    return Object.fromEntries(
      Object.entries(data).map(([key, value]) => [key, sampleFrom(value)]),
    );
  }
  return data;
}
