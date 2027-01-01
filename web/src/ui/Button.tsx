// SPDX-License-Identifier: AGPL-3.0-or-later
import { type ComponentProps, type ReactNode, type Ref, useId } from "react";
import styles from "./Button.module.css";
import { Icon, type IconName } from "./Icon";

/** Why something can't be done now. It stays in its place and says so, instead of vanishing. */
export interface Blocked {
  /** The permission that is missing, by its name in Open PMS. Of several, any one would be enough. */
  needs?: string | readonly string[] | undefined;
  /** Any other reason, as a sentence. */
  why?: string | undefined;
}

/** The sentence for a blocked button or menu entry, or nothing when it may be used. */
export function blockedText({ needs, why }: Blocked): string | undefined {
  return needs
    ? `You need the permission ${[needs]
        .flat()
        .map((name) => `"${name}"`)
        .join(" or ")}.`
    : why;
}

export interface ButtonProps extends Blocked {
  children: ReactNode;
  onPress?: (() => void) | undefined;
  /** primary: the one thing most people do here. subtle: without a border. danger: can't be undone. calling and
   * onHeader: New, white, and the others in the header. link: blue words in a card or a sentence, as quiet as a link. */
  kind?: "plain" | "primary" | "subtle" | "danger" | "calling" | "onHeader" | "link";
  icon?: IconName;
  /** A second picture behind the words: the arrow of a menu. */
  iconAfter?: IconName | undefined;
  /** Only the picture shows; the words are read out and shown when one points at it. */
  iconOnly?: boolean;
  /** For a button that stays pressed. */
  pressed?: boolean;
  /** Something is being saved: no second click. */
  busy?: boolean;
  type?: "button" | "submit";
  ref?: Ref<HTMLButtonElement>;
  aria?: Pick<
    ComponentProps<"button">,
    "aria-expanded" | "aria-haspopup" | "aria-controls" | "aria-keyshortcuts" | "aria-label"
  >;
  tabIndex?: number;
  /** In a question: the keyboard begins here. */
  isFirst?: boolean;
}

export function Button(props: ButtonProps) {
  const {
    children,
    onPress,
    kind = "plain",
    icon,
    iconAfter,
    iconOnly,
    pressed,
    busy,
    type = "button",
    ref,
    aria,
    tabIndex,
  } = props;
  const reason = blockedText(props);
  const reasonId = useId();
  const button = (
    <button
      ref={ref}
      type={type}
      className={`${styles.button} ${styles[kind] ?? ""} ${iconOnly ? styles.iconOnly : ""}`}
      // Not `disabled`: the button must still be reached by keyboard, to hear why it can't be used.
      aria-disabled={reason || busy ? true : undefined}
      aria-describedby={reason ? reasonId : undefined}
      aria-pressed={pressed}
      aria-busy={busy || undefined}
      tabIndex={tabIndex}
      data-first={props.isFirst || undefined}
      data-danger={kind === "danger" || undefined}
      onClick={(event) => {
        if (reason || busy) event.preventDefault();
        else onPress?.();
      }}
      {...aria}
    >
      {props.needs ? <Icon name="lock" /> : icon && <Icon name={icon} />}
      <span className={iconOnly ? "only-read" : undefined}>{children}</span>
      {iconAfter && !iconOnly && <Icon name={iconAfter} />}
    </button>
  );
  if (!reason && !iconOnly) return button;
  return (
    <span className={styles.wrap} data-danger={kind === "danger" || undefined}>
      {button}
      {/* The words of a picture are its name already; only the reason is said besides. */}
      <span
        id={reasonId}
        className={styles.hint}
        role={reason ? "tooltip" : undefined}
        aria-hidden={reason ? undefined : true}
      >
        {iconOnly && children}
        {iconOnly && reason && ": "}
        {reason}
      </span>
    </span>
  );
}
