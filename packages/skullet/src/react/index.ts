import { INLINE_SCRIPT, INLINE_STUB } from "../lib/inline.generated";
import { registerBootScript } from "./boot-script";

registerBootScript(INLINE_SCRIPT, INLINE_STUB);

export * from "./client";
