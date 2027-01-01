// SPDX-License-Identifier: AGPL-3.0-or-later
// The bell in the header: how many alerts are new, and a dot while a light of the office messages is on. Below it both, without leaving the page.
import { Link, useLocation } from "@tanstack/react-router";
import { type RefObject, useEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { usePopover } from "../ui/popover";
import { Segments } from "../ui/Segments";
import styles from "./Bell.module.css";
import { useCounts } from "./counts";
import { Inside } from "./Inside";

type Tab = "alerts" | "messages";

export function Bell() {
  const counts = useCounts();
  const [alerts, lights] = [counts.get("alerts") ?? 0, counts.get("messages") ?? 0];
  const [isOpen, setOpen] = useState(false);
  const at = useRef<HTMLButtonElement>(null);
  const path = useLocation({ select: (location) => location.pathname });
  // biome-ignore lint/correctness/useExhaustiveDependencies: on another page it is done
  useEffect(() => setOpen(false), [path]);
  const said = [
    alerts > 0 && `${alerts} new`,
    lights > 0 && `${lights} ${lights === 1 ? "light is" : "lights are"} on`,
  ].filter(Boolean);
  return (
    <>
      <button
        ref={at}
        type="button"
        className={styles.bell}
        aria-label={["Alerts and messaging", ...said].join(", ")}
        title="Alerts and messaging"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
      >
        <Icon name="alert" />
        {alerts > 0 && <span className={styles.count}>{alerts > 99 ? "99+" : alerts}</span>}
        {lights > 0 && <span className={styles.light} />}
      </button>
      {isOpen && (
        <Below
          at={at}
          alerts={alerts}
          lights={lights}
          starts={alerts === 0 && lights > 0 ? "messages" : "alerts"}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function Below({
  at,
  alerts,
  lights,
  starts,
  onClose,
}: {
  at: RefObject<HTMLElement | null>;
  alerts: number;
  lights: number;
  starts: Tab;
  onClose: () => void;
}) {
  const box = usePopover(at, onClose);
  const [tab, setTab] = useState(starts);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("input:checked")?.focus();
  }, [box]);
  const numbered = (name: string, count: number) => (count > 0 ? `${name} ${count}` : name);
  return (
    <div
      ref={box}
      popover="manual"
      role="dialog"
      aria-label="Alerts and messaging"
      className={styles.below}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
        at.current?.focus();
      }}
    >
      <div className={styles.tabs}>
        <Segments<Tab>
          label="Which"
          value={tab}
          segments={[
            { value: "alerts", text: numbered("Alerts", alerts) },
            { value: "messages", text: numbered("Messaging", lights) },
          ]}
          onChange={setTab}
        />
      </div>
      <div className={styles.list}>
        {tab === "alerts" ? <Inside id="alert-list" onLeave={onClose} /> : <Inside id="office-messaging" />}
      </div>
      {tab === "alerts" && (
        <div className={styles.foot}>
          <Link to="/alerts" onClick={onClose}>
            All alerts
          </Link>
        </div>
      )}
    </div>
  );
}
