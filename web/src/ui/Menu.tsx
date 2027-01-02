// SPDX-License-Identifier: AGPL-3.0-or-later
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { type Blocked, Button, type ButtonProps, blockedText } from "./Button";
import { Icon, type IconName } from "./Icon";
import styles from "./Menu.module.css";
import { type Point, usePopover } from "./popover";
import popover from "./popover.module.css";

export interface MenuEntry extends Blocked {
  text: string;
  /** A quiet line below it: what it does, in few words. */
  note?: string;
  onSelect: () => void;
  icon?: IconName;
  /** The key that does the same, for those who want to learn it. */
  keys?: string;
  /** Chosen already: the view that shows, the filter that is on. */
  isChecked?: boolean;
  isDanger?: boolean;
  /** One of several that are on or off (with `isChecked`): the menu stays open, so that one can choose more of them. */
  staysOpen?: boolean;
}

/** Above a group of entries: what they are. */
export interface MenuHeading {
  heading: string;
}

/** Opens more entries in the place of these: "Print", with a label, a card and a routing slip. The arrow to the left goes back. */
export interface MenuMore extends Blocked {
  text: string;
  /** In few words what is in it. */
  note?: string;
  icon?: IconName;
  entries: MenuEntries;
}

/** Entries, lines between groups of them, headings of groups, and entries with more in them. */
export type MenuEntries = readonly (MenuEntry | MenuMore | MenuHeading | "line")[];

/** A menu at a button or at the mouse. Arrow keys move, a letter jumps, Enter chooses, Escape closes. */
export function Menu({
  label,
  head,
  entries,
  at,
  onClose,
}: {
  label: string;
  /** A quiet line above the entries: for whom they are. It is part of the menu's name for those who hear the page. */
  head?: string | undefined;
  entries: MenuEntries;
  at: RefObject<HTMLElement | null> | Point;
  onClose: () => void;
}) {
  const box = usePopover(at, onClose);
  const [more, setMore] = useState<string | null>(null);
  const inside = entries.find(
    (one): one is MenuMore => typeof one === "object" && "entries" in one && one.text === more,
  );
  const shown = inside?.entries ?? entries;
  const last = useRef(more);
  const typed = useRef({ text: "", at: 0 });
  const items = () => [...(box.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];

  useEffect(() => {
    const before = document.activeElement;
    box.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, [box]);

  // Into the other entries, and back to the one that they came from.
  useEffect(() => {
    if (last.current === more) return;
    const all = [...(box.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const from = all.find((item) => item.dataset.more === last.current);
    (more ? (all[1] ?? all[0]) : (from ?? all[0]))?.focus();
    last.current = more;
  }, [box, more]);

  const onKeyDown = (event: KeyboardEvent) => {
    const all = items();
    const now = all.indexOf(document.activeElement as HTMLElement);
    let to: HTMLElement | null | undefined;
    // Who goes on by another key begins a new name afterwards.
    if (event.key.length > 1 && event.key !== "Shift") typed.current = { text: "", at: 0 };
    const isTyping = event.timeStamp - typed.current.at <= 700 && typed.current.text !== "";
    if (event.key === "ArrowDown") to = all[(now + 1) % all.length];
    else if (event.key === "ArrowUp") to = all.at(Math.max(now, 0) - 1);
    else if (event.key === "Home") to = all[0];
    else if (event.key === "End") to = all.at(-1);
    else if (event.key === "ArrowLeft" && inside) setMore(null);
    else if (event.key === "ArrowRight" && all[now]?.dataset.more) all[now]?.click();
    else if (event.key === "Escape" || event.key === "Tab") onClose();
    // A space belongs to the name that somebody is typing: "set c". Otherwise it runs the entry, as Enter does.
    else if (
      event.key.length === 1 &&
      (event.key !== " " || isTyping) &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey
    ) {
      typed.current = { text: (isTyping ? typed.current.text : "") + event.key.toLowerCase(), at: event.timeStamp };
      const start = typed.current.text.length === 1 ? now + 1 : Math.max(now, 0);
      // What fits nothing leaves every entry: with "dex" Enter would run Delete.
      to =
        [...all.slice(start), ...all.slice(0, start)].find((item) =>
          item.textContent?.toLowerCase().startsWith(typed.current.text),
        ) ?? box.current;
    }
    // On no entry there is nothing to run, and nothing behind the menu gets the key.
    else if (now >= 0 || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    event.stopPropagation();
    to?.focus();
  };

  return (
    <div
      ref={box}
      popover="manual"
      role="menu"
      tabIndex={-1}
      aria-label={head ? `${label}, ${head}` : label}
      className={`${popover.box} ${styles.menu}`}
      onKeyDown={onKeyDown}
    >
      {head && (
        <div className={styles.head} aria-hidden="true">
          {head}
        </div>
      )}
      {inside && (
        <button type="button" role="menuitem" tabIndex={-1} className={styles.back} onClick={() => setMore(null)}>
          <span className={styles.picture}>
            <Icon name="left" />
          </span>
          {inside.text}
        </button>
      )}
      {shown.map((entry, index) => {
        // biome-ignore lint/suspicious/noArrayIndexKey: a line has nothing of its own, and the order never changes while it is open
        if (entry === "line") return <hr key={index} className={styles.line} />;
        if ("heading" in entry)
          return (
            <div key={`heading ${entry.heading}`} className={styles.head} role="presentation">
              {entry.heading}
            </div>
          );
        const reason = blockedText(entry);
        if ("entries" in entry)
          return (
            <button
              key={entry.text}
              type="button"
              role="menuitem"
              data-more={entry.text}
              aria-disabled={reason ? true : undefined}
              tabIndex={-1}
              className={styles.entry}
              onClick={() => !reason && setMore(entry.text)}
            >
              <span className={styles.picture}>
                {entry.needs ? <Icon name="lock" /> : entry.icon && <Icon name={entry.icon} />}
              </span>
              <span>
                {entry.text}
                {reason && <span className={styles.reason}> {reason}</span>}
              </span>
              <span className={styles.keys}>
                {entry.note}
                <Icon name="right" />
              </span>
            </button>
          );
        const role =
          entry.isChecked === undefined ? "menuitem" : entry.staysOpen ? "menuitemcheckbox" : "menuitemradio";
        return (
          // biome-ignore lint/a11y/useAriaPropsSupportedByRole: aria-checked is there only when the role is menuitemradio
          <button
            key={entry.text}
            type="button"
            role={role}
            aria-checked={entry.isChecked}
            aria-disabled={reason ? true : undefined}
            tabIndex={-1}
            className={`${styles.entry} ${entry.isDanger ? styles.danger : ""}`}
            onClick={() => {
              if (reason) return;
              if (!entry.staysOpen) onClose();
              entry.onSelect();
            }}
          >
            <span className={styles.picture}>
              {entry.needs ? (
                <Icon name="lock" />
              ) : entry.isChecked ? (
                <Icon name="check" />
              ) : (
                entry.icon && <Icon name={entry.icon} />
              )}
            </span>
            <span>
              {entry.text}
              {reason ? (
                <span className={styles.reason}> {reason}</span>
              ) : (
                entry.note && <span className={styles.note}> {entry.note}</span>
              )}
            </span>
            {entry.keys && <kbd className={styles.keys}>{entry.keys}</kbd>}
          </button>
        );
      })}
    </div>
  );
}

/** A button that opens a menu. */
export function MenuButton({
  entries,
  head,
  label,
  children,
  ...button
}: Omit<ButtonProps, "onPress" | "ref" | "aria" | "children"> & {
  entries: MenuEntries;
  head?: string | undefined;
  /** What one hears instead of the words, where these alone don't say what is chosen: "View: Everybody". */
  label?: string | undefined;
  children: string;
}) {
  const [isOpen, setOpen] = useState(false);
  const at = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        iconAfter="down"
        {...button}
        ref={at}
        aria={{ "aria-haspopup": "menu", "aria-expanded": isOpen, "aria-label": label }}
        onPress={() => setOpen(!isOpen)}
      >
        {children}
      </Button>
      {isOpen && (
        <Menu label={label ?? children} head={head} entries={entries} at={at} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

/**
 * Two buttons in one: the words do the usual thing, the arrow opens the other ways to do it. Each is reached with Tab by itself; arrow down
 * on the words opens the menu too. `entries` may be used although the usual thing is blocked.
 */
export function SplitButton({
  entries,
  children,
  menuLabel,
  ...button
}: Omit<ButtonProps, "ref" | "aria" | "children" | "iconAfter" | "iconOnly" | "pressed"> & {
  entries: MenuEntries;
  children: string;
  /** What the arrow is called: "Other claims". Without it "More: New Claim". */
  menuLabel?: string;
}) {
  const [isOpen, setOpen] = useState(false);
  const at = useRef<HTMLButtonElement>(null);
  const label = menuLabel ?? `More: ${children}`;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the two buttons in it have the focus
    <span
      className={styles.split}
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" || isOpen) return;
        event.preventDefault();
        setOpen(true);
      }}
    >
      <Button {...button}>{children}</Button>
      <Button
        ref={at}
        kind={button.kind ?? "plain"}
        icon="down"
        iconOnly
        aria={{ "aria-haspopup": "menu", "aria-expanded": isOpen }}
        onPress={() => setOpen(!isOpen)}
      >
        {label}
      </Button>
      {isOpen && <Menu label={label} entries={entries} at={at} onClose={() => setOpen(false)} />}
    </span>
  );
}
