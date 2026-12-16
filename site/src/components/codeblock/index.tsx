import { useEffect, useLayoutEffect, useState } from "react";
import { useWebHaptics } from "web-haptics/react";

import { useSfx } from "@/hooks/useSfx";
import { COPIED_FOR, SOUNDS } from "@/utils/consts";

import { highlight, tokenize } from "./highlight";
import styles from "./styles.module.scss";
import { TextMorph } from "torph/react";

const PLUGINS = [highlight()];
const MAX_LINES = 14; // Any more scroll, under a fade

const Tokens = ({ code }: { code: string }) =>
  tokenize(code).map(({ string, kind }, i) =>
    kind ? (
      <span key={i} data-kind={kind}>
        {string}
      </span>
    ) : (
      string
    ),
  );

const Morph = ({ code }: { code: string }) => {
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- TextMorph boxes its text only once mounted, so this swaps it in before paint
  useLayoutEffect(() => setMounted(true), []);
  return mounted ? (
    <TextMorph plugins={PLUGINS}>{code}</TextMorph>
  ) : (
    <Tokens code={code} />
  );
};

export const CodeBlock = ({
  code,
  lang,
  morph,
  children,
}: {
  code: string;
  /** `bash` stays plain. */
  lang?: "bash";
  /** Morphs between values of `code`, still highlighted. */
  morph?: boolean;
  children?: React.ReactNode;
}) => {
  const [isCopied, setIsCopied] = useState(false);
  const { trigger } = useWebHaptics();
  const copySound = useSfx({ src: SOUNDS.click });

  useEffect(() => {
    if (!isCopied) return;
    const timeout = window.setTimeout(() => setIsCopied(false), COPIED_FOR);
    return () => window.clearTimeout(timeout);
  }, [isCopied]);

  const lines = code.split("\n");
  return (
    <div
      className={styles.container}
      data-long={lines.length > MAX_LINES || undefined}
      style={{ "--first": lines[0].length } as React.CSSProperties}
    >
      <button
        className={styles.copy}
        onClick={() => {
          setIsCopied(true);
          navigator.clipboard.writeText(code);
          trigger("success");
          copySound.play();
        }}
      >
        <TextMorph>{isCopied ? `Copied` : `Copy`}</TextMorph>
      </button>
      <pre>
        {children ??
          (lang === "bash" ? (
            code
          ) : morph ? (
            <Morph code={code} />
          ) : (
            <Tokens code={code} />
          ))}
      </pre>
    </div>
  );
};
