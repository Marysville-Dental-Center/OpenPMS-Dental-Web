// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { Bar } from "./Bar";
import { Button } from "./Button";
import { useIsCovered } from "./covered";
import { useAsk } from "./Dialog";
import { useKeys } from "./keys";
import styles from "./Panel.module.css";
import { useWrongFields } from "./wrong";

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

const takesCursor = "a[href], button, input, select, textarea, [tabindex]";

/** Whether the keys can scroll it: nothing is hidden below its edge, or something in it takes the cursor. */
function useReachable(box: RefObject<HTMLElement | null>): boolean {
  const [isReachable, setReachable] = useState(true);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const look = () =>
      setReachable(element.scrollHeight <= element.clientHeight || element.querySelector(takesCursor) !== null);
    look();
    const sizes = new ResizeObserver(look);
    sizes.observe(element);
    const contents = new MutationObserver(look);
    contents.observe(element, { childList: true, subtree: true });
    return () => {
      sizes.disconnect();
      contents.disconnect();
    };
  }, [box]);
  return isReachable;
}

/**
 * A panel has saved and would close. Who shows panels one over the other answers whether this one is still the one that shows, and takes it
 * away from below another: a form may have closed itself already, or opened something else.
 */
export const PanelEnd = createContext<() => boolean>(() => true);
/**
 * Who shows the panels hears whether something in this one isn't saved (`isUnsaved`), and asks before anybody leaves it by another way than its own
 * buttons: another page or patient, another panel in its place, the browser's Back, closing the tab, logging off.
 */
export const PanelTells = createContext<(panel: object, isUnsaved: boolean) => void>(() => {});

/**
 * Leaves this panel by `go`, for the X, Escape and Cancel: at once where everything in it is saved, and else after a question. Who shows the panels
 * knows of every form in it, and of what this one says itself (`isUnsaved`), so that one is asked once. Where nobody gives it, the panel asks about
 * what it says itself.
 */
export const PanelLeave = createContext<((isUnsaved: boolean | undefined, go: () => void) => void) | null>(null);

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
  hasCancel,
  onSave,
  saveText = "Save",
  isSaving,
  isUnsaved,
  asksItself,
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
  /** Without Save: Cancel stands behind `buttons`, and asks as closing does. */
  hasCancel?: boolean;
  /**
   * Saves. Without it there is no Save button. `true`: it is saved and the panel closes, whether by the button, Ctrl+S or Ctrl+Enter.
   * `false`: it isn't saved. `"stays"`: it is saved and there is more to do here; what is new must not be made a second time then.
   */
  onSave?: () => Promise<boolean | "stays">;
  /** In place of "Save" on its button, where that says more: "Book for Rosa Example". */
  saveText?: ReactNode;
  isSaving?: boolean;
  /** Something in it isn't saved. A form inside that says so by `useUnsaved` is asked about without it. */
  isUnsaved?: boolean;
  /** Its `onClose` does something else first with what it has, in words of its own: nobody is asked before that. */
  asksItself?: boolean;
  /** For a list with many columns. */
  isWide?: boolean;
  /** Few words, as about one appointment. It takes the page's own place for it (`PanelPlace`), where there is one. */
  isNarrow?: boolean;
  onOpenAsPage?: () => void;
  onClose: () => void;
}) {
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

  // Below another panel it stays as it is, out of sight and reach. When it shows again one goes on where one was in it.
  const isCovered = useIsCovered();
  const lastIn = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!isCovered) return;
    return () => {
      const now = document.activeElement;
      if (now !== null && now !== document.body) return;
      const last = lastIn.current;
      (last?.isConnected ? last : heading.current)?.focus();
    };
  }, [isCovered]);

  const ask = useAsk();
  const leave = use(PanelLeave);
  /** It is saved and about to close by itself. */
  const isEnding = useRef(false);
  /** Without a question it closes at once, so that one that is opened in the same moment isn't closed in its place. */
  const close = () => {
    if (isEnding.current) return;
    if (asksItself) return onClose();
    // Its save may have closed it while the question stood there.
    const go = () => {
      if (!isEnding.current && heading.current) onClose();
    };
    if (leave) return leave(isUnsaved, go);
    if (!isUnsaved) return go();
    void ask({
      title: "Leave without saving?",
      text: "What you changed here isn't saved yet.",
      yes: "Leave without saving",
      no: "Stay",
    }).then((isSure) => isSure && go());
  };
  const mayEnd = use(PanelEnd);
  const tells = use(PanelTells);
  const self = useRef({});
  useLayoutEffect(() => {
    const panel = self.current;
    tells(panel, isUnsaved === true);
    return () => tells(panel, false);
  }, [tells, isUnsaved]);
  const fields = useWrongFields();
  /** A field of this panel can't be read. */
  const [refused, setRefused] = useState<string | null>(null);
  const [isSaved, setSaved] = useState(false);
  const last = useRef<Promise<boolean | "stays"> | null>(null);
  const save = async () => {
    if (isSaving || !onSave) return;
    const wrong = fields.refuse();
    setRefused(wrong);
    if (wrong) return;
    // Pressed twice: the second time counts only if nothing was saved by the first.
    if (last.current && (await last.current.catch(() => false))) return;
    const saving = onSave();
    last.current = saving;
    try {
      if ((await saving) === true && mayEnd()) {
        isEnding.current = true;
        setSaved(true);
      }
    } finally {
      if (last.current === saving) last.current = null;
    }
  };
  // Only when the page has taken in that it is saved: some take back what is new when they close unsaved.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as it is then
  useEffect(() => {
    if (!isSaved) return;
    isEnding.current = false;
    setSaved(false);
    onClose();
  }, [isSaved]);
  const body = useRef<HTMLDivElement>(null);
  const isReachable = useReachable(body);

  useKeys([
    { keys: "Esc", does: "Close the panel", run: close },
    ...(onSave
      ? [
          { keys: "Ctrl+S", does: "Save", run: () => void save() },
          { keys: "Ctrl+Enter", does: "Save and close", run: () => void save() },
        ]
      : []),
  ]);

  // Within the page it is a part of it, and beside the page a landmark of its own.
  const Tag = isCard ? "section" : "aside";
  const panel = (
    <Tag
      data-panel={isCovered ? undefined : ""}
      hidden={isCovered}
      inert={isCovered}
      onFocus={({ target }) => {
        lastIn.current = target as HTMLElement;
      }}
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
        <Button kind="subtle" icon="close" iconOnly onPress={close}>
          Close
        </Button>
      </header>
      {(refused || message) && (
        <div className={styles.message}>{refused ? <Bar kind="danger">{refused}</Bar> : message}</div>
      )}
      <div ref={body} className={styles.body} tabIndex={isReachable ? undefined : 0} onInput={() => setRefused(null)}>
        {children}
      </div>
      {(buttons || onSave) && (
        <footer className={styles.foot} data-foot={isCovered ? undefined : ""}>
          {onSave && (
            <>
              <Button kind="primary" busy={isSaving ?? false} onPress={() => void save()}>
                {isSaving ? "Saving" : saveText}
              </Button>
              <Button onPress={close}>Cancel</Button>
            </>
          )}
          {buttons}
          {hasCancel && !onSave && <Button onPress={close}>Cancel</Button>}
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
