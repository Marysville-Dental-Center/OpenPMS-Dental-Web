// SPDX-License-Identifier: AGPL-3.0-or-later
// A button among those on a picture, and the panel that it opens.
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PillButton } from "../../ui/image-viewer/Controls";
import { usePopover } from "../../ui/popover";
import popover from "../../ui/popover.module.css";
import styles from "./PillPanel.module.css";

export function PillPanel({
  name,
  isOffered = true,
  why,
  children,
}: {
  name: string;
  /** Without, the button goes, but never while its panel is open. */
  isOffered?: boolean;
  why?: string | undefined;
  /** `leave` closes it. */
  children: (leave: () => void) => ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const place = useRef<HTMLSpanElement>(null);
  if (!isOpen && !isOffered) return null;
  const leave = () => setOpen(false);
  const close = () => {
    leave();
    place.current?.querySelector("button")?.focus();
  };
  return (
    <span ref={place}>
      <PillButton opens={isOpen} why={why} onPress={() => setOpen(!isOpen)}>
        {name}
      </PillButton>
      {/* Not within the picture, whose colors it would take. */}
      {isOpen &&
        createPortal(
          <Panel name={name} at={place} onLeave={leave} onClose={close}>
            {children(leave)}
          </Panel>,
          document.body,
        )}
    </span>
  );
}

function Panel({
  name,
  at,
  onLeave,
  onClose,
  children,
}: {
  name: string;
  at: RefObject<HTMLElement | null>;
  onLeave: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = usePopover(at, onLeave);
  useEffect(() => box.current?.querySelector("input")?.focus(), [box]);
  return (
    <div
      ref={box}
      popover="manual"
      role="dialog"
      aria-label={name}
      className={`${popover.box} ${styles.panel}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        event.preventDefault();
        onClose();
      }}
    >
      {children}
    </div>
  );
}
