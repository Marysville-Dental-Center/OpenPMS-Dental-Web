// SPDX-License-Identifier: AGPL-3.0-or-later
// The two menus of the header: New, and the one at the person's letters.
import { useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Face } from "../ui/Mark";
import { Menu, MenuButton, type MenuEntries } from "../ui/Menu";
import { panelParts } from "./built";
import { useClinicInMenu } from "./clinicHere";
import { useDictationsInMenu } from "./Dictations";
import { type Density, setDensity, useDensity } from "./density";
import { useAdding } from "./otherProgram";
import { useSidePanel } from "./panel";
import { useOpenPanel } from "./panels";
import { lettersOf, nameOf, usePatient, usePatients } from "./patient";
import { addressFor } from "./places";
import { useRights } from "./rights";
import styles from "./Shell.module.css";
import { useSession } from "./session";

const densities: readonly (readonly [Density, string])[] = [
  ["comfortable", "Comfortable"],
  ["compact", "Compact: more on the screen"],
  ["touch", "Large, for a tablet"],
];

/** What one makes most, for the selected patient, on every page. */
export function NewMenu({ isNarrow }: { isNarrow: boolean }) {
  const router = useRouter();
  const openPanel = useOpenPanel();
  const { PatNum } = usePatient();
  const { rows } = usePatients(PatNum === null ? [] : [PatNum]);
  const row = rows?.[0];
  const { missing } = useRights();
  const adding = useAdding("Select Patient");
  const needed = PatNum === null ? { why: "Select a patient first." } : {};
  const to = (id: string) => router.history.push(addressFor(id, "", PatNum) ?? "/");
  const For = { PatNum: PatNum ?? 0 };
  return (
    <MenuButton
      kind="calling"
      icon="add"
      iconAfter={undefined}
      iconOnly={isNarrow}
      head={row && `For ${nameOf(row)}`}
      entries={[
        { text: "Appointment", icon: "appointments", onSelect: () => to("patient-appointments"), ...needed },
        { text: "Payment", icon: "account", onSelect: () => void openPanel("payment", For), ...needed },
        { text: "Task", icon: "tasks", onSelect: () => void openPanel("task", For), ...needed },
        { text: "Commlog", icon: "edit", onSelect: () => void openPanel("commlog", For), ...needed },
        { text: "Text", icon: "text", onSelect: () => void openPanel("text-message", For), ...needed },
        { text: "Email", icon: "mail", onSelect: () => void openPanel("email-compose", For), ...needed },
        { text: "Letter or label", icon: "letter", onSelect: () => void openPanel("letters", For), ...needed },
        "line",
        {
          text: "New patient",
          icon: "person",
          onSelect: () => void openPanel("patient-edit", { isNew: true }),
          ...adding,
          ...missing("PatientEdit"),
        },
        {
          text: "Task without a patient",
          icon: "tasks",
          onSelect: () => void openPanel("task", { PatNum: null }),
        },
      ]}
    >
      New
    </MenuButton>
  );
}

/** What belongs to the person, and Manage with the time clock, which each has to do with. */
export function PersonMenu({ onHelp }: { onHelp: () => void }) {
  const router = useRouter();
  const { session, lock, logOff } = useSession();
  const { mayLeave } = useSidePanel();
  const density = useDensity();
  const [isOpen, setOpen] = useState(false);
  const at = useRef<HTMLButtonElement>(null);
  const go = (to: string) => () => router.history.push(to);
  const openPanel = useOpenPanel();
  const clock = () =>
    panelParts.ids.includes("time-clock") ? void openPanel("time-clock", {}) : go("/where/time-clock")();
  const name = session.User.UserName;
  const clinic = useClinicInMenu();
  const entries: MenuEntries = [
    ...(clinic.entry ? [clinic.entry, "line" as const] : []),
    ...useDictationsInMenu(),
    { text: "Clock In, Clock Out", icon: "clock", onSelect: clock },
    { text: "Manage", icon: "manage", onSelect: go("/manage") },
    "line",
    { text: "My settings", icon: "settings", onSelect: go("/me") },
    { text: "This computer", icon: "overview", onSelect: go("/setup/this-computer") },
    ...densities.map(([value, text]) => ({ text, isChecked: density === value, onSelect: () => setDensity(value) })),
    "line",
    {
      text: session.Workstation.IsShared ? "Switch user" : "Lock",
      icon: "lock",
      keys: "Ctrl+Alt+L",
      onSelect: lock,
    },
    { text: "Help and keys", icon: "question", keys: "?", onSelect: onHelp },
    { text: "About", icon: "info", onSelect: go("/about") },
    "line",
    { text: "Log Off", icon: "signOut", onSelect: () => void mayLeave().then((may) => may && logOff()) },
  ];
  return (
    <>
      <button
        ref={at}
        type="button"
        className={styles.me}
        aria-label={[name, clinic.name].filter(Boolean).join(", ")}
        title={name}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
      >
        <Face letters={lettersOf(name)} />
      </button>
      {isOpen && <Menu label={name} head={name} entries={entries} at={at} onClose={() => setOpen(false)} />}
    </>
  );
}
