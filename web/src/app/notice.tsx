// SPDX-License-Identifier: AGPL-3.0-or-later
// A word about what was just done, for ten seconds, and the way back where there is one. It stands over the page and moves nothing.
import { createContext, type ReactNode, use, useCallback, useMemo, useRef, useState } from "react";
import { Bar, type BarKind } from "../ui/Bar";
import { Button } from "../ui/Button";
import styles from "./notice.module.css";
import { useNoticePlace } from "./noticePlace";
import { useWhile } from "./useWhile";

export interface Notice {
  kind: BarKind;
  text: string;
  /** Takes it back. Only where the API can. */
  undo?: () => void;
  /** It has to be read: it stands until somebody closes it, also beside the next ones and on another page. */
  stays?: boolean;
}

const seconds = 10;
const Context = createContext<((notice: Notice) => void) | null>(null);

/** `tell({ kind: "done", text: "Arrived", undo })`. The next one takes the place of the last, but of one that `stays`. What went wrong stays until it is closed. */
export function useTell(): (notice: Notice) => void {
  const tell = use(Context);
  if (!tell) throw new Error("useTell needs a NoticeProvider around it");
  return tell;
}

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<readonly { notice: Notice; key: number }[]>([]);
  const count = useRef(0);
  const tell = useCallback((notice: Notice) => {
    count.current += 1;
    const next = { notice, key: count.current };
    setShown((all) => [...all.filter((one) => one.notice.stays && one.notice.text !== notice.text), next]);
  }, []);
  const close = useCallback((key: number) => setShown((all) => all.filter((one) => one.key !== key)), []);
  const place = useRef<HTMLDivElement>(null);
  useNoticePlace(place, shown.length > 0);
  return (
    <Context value={tell}>
      {children}
      {/* Always there, so that what comes into it is read out. */}
      <div ref={place} className={styles.place} role="status">
        {useMemo(
          () => shown.map(({ notice, key }) => <Shown key={key} {...notice} onClose={() => close(key)} />),
          [shown, close],
        )}
      </div>
    </Context>
  );
}

function Shown({ kind, text, undo, stays = false, onClose }: Notice & { onClose: () => void }) {
  // Who points at it, or has gone to its button, is still reading.
  const hold = useWhile(stays || kind === "danger" ? null : seconds * 1000, onClose);
  return (
    <div className={styles.notice} {...hold}>
      <Bar
        kind={kind}
        isDark={kind === "done" || kind === "info"}
        onClose={onClose}
        actions={
          undo && (
            <Button
              icon="undo"
              onPress={() => {
                onClose();
                undo();
              }}
            >
              Undo
            </Button>
          )
        }
      >
        {text}
      </Bar>
    </div>
  );
}
