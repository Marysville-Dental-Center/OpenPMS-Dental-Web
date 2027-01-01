// SPDX-License-Identifier: AGPL-3.0-or-later
import { type ReactNode, useEffect, useId, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Button } from "./Button";
import { useAsk } from "./Dialog";
import { useKeys } from "./keys";
import styles from "./Panel.module.css";

let place: HTMLElement | null = null;
const listeners = new Set<() => void>();
const putPlace = (element: HTMLElement | null) => {
  place = element;
  for (const listener of listeners) listener();
};
const usePlace = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => place,
  );

/** A page with a column at its side can give it to a narrow panel: then that stands there as a card, in the place of what was there. */
export const PanelPlace = () => <div ref={putPlace} className={styles.place} />;

/**
 * A short task beside the page, which stays in view and alive. There is one at most; what is large opens as a page. In its foot
 * Save stands first at the left, then Cancel, then what else there is, and Delete at the right. Escape closes, and what isn't saved is asked about once.
 */
export function Panel({
  title,
  about,
  children,
  message,
  buttons,
  onSave,
  isSaving,
  isUnsaved,
  isWide,
  isNarrow,
  onOpenAsPage,
  onClose,
}: {
  title: ReactNode;
  /** The line below the title: when, where, with whom. */
  about?: ReactNode;
  children: ReactNode;
  /** A Bar: why a save was refused. */
  message?: ReactNode;
  /** In the foot, after Save and Cancel. One with `kind="danger"`, as Delete, stands at the right, so it comes last. */
  buttons?: ReactNode;
  /** Saves; the answer says whether it worked. Without it there is no Save button. */
  onSave?: () => Promise<boolean>;
  isSaving?: boolean;
  isUnsaved?: boolean;
  /** For a list with many columns. */
  isWide?: boolean;
  /** Few words, as about one appointment. It takes the page's own place for it (`PanelPlace`), where there is one. */
  isNarrow?: boolean;
  onOpenAsPage?: () => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  const own = usePlace();
  const isCard = isNarrow && own !== null;
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);

  // One goes to the panel when it opens and back to where one was when it closes.
  useEffect(() => {
    const before = document.activeElement;
    const panel = heading.current?.closest("[data-panel]");
    if (!panel?.contains(before)) heading.current?.focus();
    return () => {
      const isHere = document.activeElement === document.body || panel?.contains(document.activeElement);
      if (isHere && before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);

  const close = async () => {
    const leave =
      !isUnsaved ||
      (await ask({
        title: "Leave without saving?",
        text: "What you changed here isn't saved yet.",
        yes: "Leave without saving",
        no: "Stay",
      }));
    if (leave) onClose();
  };
  const save = async (thenClose: boolean) => {
    if (isSaving || !onSave) return;
    if ((await onSave()) && thenClose) onClose();
  };

  useKeys([
    { keys: "Esc", does: "Close the panel", run: () => void close() },
    ...(onSave
      ? [
          { keys: "Ctrl+S", does: "Save", run: () => void save(false) },
          { keys: "Ctrl+Enter", does: "Save and close", run: () => void save(true) },
        ]
      : []),
  ]);

  // Within the page it is a part of it, and beside the page a landmark of its own.
  const Tag = isCard ? "section" : "aside";
  const panel = (
    <Tag
      data-panel=""
      className={`${styles.panel} ${isWide ? styles.wide : ""} ${isNarrow ? styles.narrow : ""} ${isCard ? styles.card : ""}`}
      aria-labelledby={id}
    >
      <header className={styles.head}>
        <div className={styles.title}>
          <h2 id={id} ref={heading} tabIndex={-1}>
            {title}
          </h2>
          {about && <p className={styles.about}>{about}</p>}
        </div>
        {onOpenAsPage && (
          <Button kind="subtle" onPress={onOpenAsPage}>
            Open as page
          </Button>
        )}
        <Button kind="subtle" icon="close" iconOnly onPress={() => void close()}>
          Close
        </Button>
      </header>
      {message && <div className={styles.message}>{message}</div>}
      <div className={styles.body}>{children}</div>
      {(buttons || onSave) && (
        <footer className={styles.foot}>
          {onSave && (
            <>
              <Button kind="primary" busy={isSaving ?? false} onPress={() => void save(false)}>
                {isSaving ? "Saving" : "Save"}
              </Button>
              <Button onPress={() => void close()}>Cancel</Button>
            </>
          )}
          {buttons}
        </footer>
      )}
    </Tag>
  );
  return isCard ? createPortal(panel, own) : panel;
}

/** A part of a panel or page with its own heading. */
export function Section({
  title,
  level = 3,
  children,
  actions,
}: {
  title: string;
  /** Of the heading: 3 in a panel or card, 2 on a page, 4 within another section. */
  level?: 2 | 3 | 4;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const id = useId();
  const Heading = `h${level}` as const;
  return (
    <section className={styles.section} aria-labelledby={id}>
      <div className={styles.sectionHead}>
        <Heading id={id}>{title}</Heading>
        {actions}
      </div>
      {children}
    </section>
  );
}
