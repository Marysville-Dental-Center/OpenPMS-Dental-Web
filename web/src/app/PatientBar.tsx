// SPDX-License-Identifier: AGPL-3.0-or-later
// Whose record it is, the same on every page, with the buttons that the toolbar of the Windows app has at this place.
import { useLocation } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";
import { Button } from "../ui/Button";
import type { IconName } from "../ui/Icon";
import { Icon } from "../ui/Icon";
import { MenuButton } from "../ui/Menu";
import { nameOf, usePatient, usePatients } from "./patient";
import styles from "./Shell.module.css";

const notHere = "Not here yet: use the Windows app.";

const actions: readonly { text: string; icon: IconName }[] = [
  { text: "Commlog", icon: "chat" },
  { text: "E-mail", icon: "mail" },
  { text: "Text", icon: "text" },
  { text: "Letter", icon: "letter" },
  { text: "Forms", icon: "forms" },
  { text: "Popups", icon: "popup" },
];

/** So little room that the buttons are pictures only. */
const narrow = "(max-width: 72rem)";
const useNarrow = () =>
  useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(narrow);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => window.matchMedia(narrow).matches,
  );

export function PatientBar({ onSelectPatient }: { onSelectPatient: () => void }) {
  const { PatNum, follows, setFollows } = usePatient();
  const address = useLocation({ select: (location) => location.href });
  const { rows, isError } = usePatients(PatNum === null ? [] : [PatNum]);
  const row = rows?.[0];
  const isNarrow = useNarrow();
  return (
    <section aria-label="Patient" className={`${styles.patient} ${follows ? "" : styles.stays}`}>
      <Button icon="selectPatient" onPress={onSelectPatient} aria={{ "aria-keyshortcuts": "Control+P F2" }}>
        Select Patient
      </Button>
      <p className={styles.who}>
        {!follows && <Icon name="pin" />}
        {PatNum === null ? (
          <span className={styles.quiet}>No patient is selected</span>
        ) : (
          <>
            <strong>{row ? nameOf(row) : isError ? "The name couldn't be read" : ""}</strong>
            <span>
              {[row?.Age, row && row.PatStatus !== "Patient" && row.PatStatus, `#${PatNum}`]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </>
        )}
      </p>
      {!follows && (
        <Button kind="subtle" icon="pinOff" onPress={() => setFollows(true)}>
          {"Stays on this patient"}
        </Button>
      )}
      <div className={styles.actions}>
        {actions.map(({ text, icon }) => (
          <Button
            key={text}
            kind="subtle"
            icon={icon}
            iconOnly={isNarrow}
            why={PatNum === null ? "Select a patient first." : notHere}
          >
            {text}
          </Button>
        ))}
        <MenuButton
          kind="subtle"
          icon="more"
          iconOnly
          entries={[
            {
              text: "Open in its own window",
              icon: "open",
              onSelect: () => window.open(address, "_blank", "popup,width=1100,height=800"),
            },
            { text: "Show on the right side", onSelect: () => {}, why: "Not here yet: open it in its own window." },
            "line",
            { text: "Follow the selected patient", isChecked: follows, onSelect: () => setFollows(true) },
            { text: "Stay on this patient", isChecked: !follows, onSelect: () => setFollows(false) },
          ]}
        >
          More for this page
        </MenuButton>
      </div>
    </section>
  );
}
