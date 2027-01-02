// SPDX-License-Identifier: AGPL-3.0-or-later
// The pinboard: appointments that are on their way to another place. From here they are dragged into the book, or put there by key.
import { type PointerEvent, useMemo, useRef } from "react";
import { useMaySeeAlerts } from "../../../app/alertsShown";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { usePatient } from "../../../app/patient";
import { unpin, usePins } from "../../../app/pins";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useToday } from "../../../ui/dates";
import { MenuButton } from "../../../ui/Menu";
import { type Appointment, type BookLists, lengthOf, type Patient, patientsOf } from "../book/answers";
import { nameIn } from "../book/facts";
import { stripOf } from "../book/look";
import { ChangeProvider } from "./ChangeProvider";
import styles from "./DaySide.module.css";

const none: readonly never[] = [];
/** So far the mouse moves before it is more than a click, in pixels. */
const slack = 7;

export interface Pinned {
  appointments: readonly Appointment[];
  patients: readonly Patient[];
  /** What lies there now is here, and not what lay there before. */
  isRead: boolean;
}

/** One read for all that is on the pinboard, whatever day the book shows. */
export function usePinned(): Pinned {
  const pins = usePins();
  const today = useToday();
  const { maySee } = useMaySeeAlerts();
  const { data, isPlaceholderData } = useApi(
    "getAppointmentPeriod",
    {
      Query: {
        DateFrom: today,
        DateTo: today,
        PinnedAptNums: [...pins],
        Parts: maySee ? ["Appointments", "MedicalAlerts"] : ["Appointments"],
      },
    },
    { isOn: pins.length > 0 && maySee !== null, keepsLast: true },
  );
  const patients = useMemo(() => (data ? patientsOf(data.data) : none), [data]);
  if (pins.length === 0) return { appointments: none, patients: none, isRead: true };
  const rows = (data?.data.Appointments ?? none) as readonly Appointment[];
  return {
    // In the order in which they were put there.
    appointments: pins.flatMap((number) => rows.find((one) => one.AptNum === number) ?? none),
    patients,
    isRead: data !== undefined && !isPlaceholderData,
  };
}

/** One that never had a place is no appointment without the pinboard: clearing it deletes it, as in the Windows app. */
const isNew = ({ AptStatus, AptDateTime }: Appointment) =>
  AptStatus !== "Planned" && (!AptDateTime || AptDateTime < "1880");

export function Pinboard({
  pinned,
  lists,
  onPlace,
  onDrag,
}: {
  pinned: Pinned;
  lists: BookLists;
  /** By key, where there is a book to put it in. */
  onPlace: ((one: Appointment) => void) | undefined;
  onDrag: (event: PointerEvent, one: Appointment) => void;
}) {
  const { appointments } = pinned;
  const tell = useTell();
  const { select } = usePatient();
  const openPanel = useOpenPanel();
  const panel = useSidePanel();
  const { save } = useSave("deleteAppointments");
  const from = useRef<{ x: number; y: number; one: Appointment } | null>(null);
  const patientOf = (one: Appointment) => pinned.patients.find(({ PatNum }) => PatNum === one.PatNum);

  const open = async (one: Appointment) => {
    if (one.PatNum) await select(one.PatNum);
    await openPanel("appointment", { AptNum: one.AptNum });
  };
  const find = (one: Appointment) => void openPanel("appointment-search", { AptNum: one.AptNum });
  const clear = async (one: Appointment) => {
    if (isNew(one)) {
      const saved = await save({ Body: { AptNums: [one.AptNum], Source: "PinboardClear" } });
      if (!saved.ok) {
        const { title, text } = troubleOf(saved.error);
        tell({ kind: "danger", text: `It stays on the pinboard: ${title}. ${text}` });
        return;
      }
    }
    unpin(one.AptNum);
  };
  const pulled = (event: React.PointerEvent) => {
    const start = from.current;
    if (!start) return;
    if (event.buttons === 0) from.current = null;
    else if (Math.hypot(event.clientX - start.x, event.clientY - start.y) >= slack) {
      from.current = null;
      onDrag(event, start.one);
    }
  };
  return (
    <section className={styles.part} aria-label="Pinboard" data-pinboard="">
      <header>
        <h2>Pinboard</h2>
        {appointments[0] && (
          <Button kind="link" onPress={() => appointments[0] && find(appointments[0])}>
            Find a time
          </Button>
        )}
      </header>
      {appointments.length === 0 ? (
        <p className={styles.quiet}>Nothing is on it. Drag an appointment here to take it to another day.</p>
      ) : (
        <ul className={styles.pins}>
          {appointments.map((one) => {
            const name = nameIn(patientOf(one));
            const provider = lists.Providers.find(({ ProvNum }) => ProvNum === one.ProvNum)?.Abbr;
            return (
              <li
                key={one.AptNum}
                style={{ "--strip": stripOf(one, lists) } as React.CSSProperties}
                onPointerDown={(event) => {
                  // A finger scrolls; its way is the menu.
                  if (event.button === 0 && event.pointerType !== "touch")
                    from.current = { x: event.clientX, y: event.clientY, one };
                }}
                onPointerMove={(event) => pulled(event)}
                // A quick hand is out of it before it has moved within.
                onPointerLeave={(event) => pulled(event)}
                onPointerUp={() => {
                  from.current = null;
                }}
              >
                <button type="button" onClick={() => void open(one)}>
                  <strong>{name}</strong>
                  <small>{[one.ProcDescript, `${lengthOf(one)} min`, provider].filter(Boolean).join(" · ")}</small>
                </button>
                <MenuButton
                  icon="more"
                  iconOnly
                  kind="subtle"
                  entries={[
                    {
                      text: "Put in the book",
                      onSelect: () => onPlace?.(one),
                      ...(!onPlace && { why: "Show the day or the week first." }),
                    },
                    { text: "Find a time", onSelect: () => find(one) },
                    {
                      text: "Change Provider",
                      onSelect: () =>
                        void panel.open(
                          <ChangeProvider appointment={one} name={name} lists={lists} onClose={panel.close} />,
                          { name: `provider ${one.AptNum}` },
                        ),
                    },
                    { text: "Clear", onSelect: () => void clear(one) },
                  ]}
                >
                  {`More for ${name} on the pinboard`}
                </MenuButton>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
