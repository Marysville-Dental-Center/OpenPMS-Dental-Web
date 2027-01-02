// SPDX-License-Identifier: AGPL-3.0-or-later
// The card beside an appointment on which the mouse rests. It lets every click through. Who uses keys or hears the page has all of it in the
// panel, so it is for the eyes only.
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMaySeeAlerts } from "../../../app/alertsShown";
import { isPrefOn, type ListName, useLists } from "../../../app/lists";
import { PatientPicture } from "../../../app/PatientPicture";
import { fromArgb, textOn } from "../../../ui/colors";
import type { Appointment, BookLists, Patient } from "./answers";
import { cardFields, cardOf, hasReferrals } from "./card";
import styles from "./HoverCard.module.css";
import { useReadyLine } from "./ready";

/** So long the mouse rests before it comes, in milliseconds. */
const rest = 280;
const gap = 8;

export function HoverCard({
  book,
  isOn,
  appointments,
  patients,
  lists,
}: {
  book: RefObject<HTMLElement | null>;
  /** Not while something is held. */
  isOn: boolean;
  appointments: readonly Appointment[];
  patients: ReadonlyMap<number, Patient>;
  lists: BookLists;
}) {
  const [over, setOver] = useState<{ AptNum: number; element: Element } | null>(null);
  const isWaiting = isPrefOn(lists.Prefs, "ApptBubbleDelay");
  useEffect(() => {
    const element = book.current;
    if (!element || !isOn) return;
    let timer = 0;
    const hide = () => {
      clearTimeout(timer);
      setOver(null);
    };
    const onOver = (event: PointerEvent) => {
      const box = (event.target as Element).closest<HTMLElement>("[data-appointment], [data-mirror]");
      if (event.pointerType !== "mouse" || event.buttons !== 0 || !box) {
        hide();
        return;
      }
      const AptNum = Number(box.dataset.appointment ?? box.dataset.mirror);
      clearTimeout(timer);
      timer = window.setTimeout(() => setOver({ AptNum, element: box }), isWaiting ? rest : 0);
    };
    element.addEventListener("pointerover", onOver);
    const ends = ["pointerleave", "pointerdown", "scroll", "contextmenu"] as const;
    for (const name of ends) element.addEventListener(name, hide, true);
    window.addEventListener("keydown", hide);
    return () => {
      hide();
      element.removeEventListener("pointerover", onOver);
      for (const name of ends) element.removeEventListener(name, hide, true);
      window.removeEventListener("keydown", hide);
    };
  }, [book, isOn, isWaiting]);
  const appointment = over && appointments.find((one) => one.AptNum === over.AptNum);
  const patient = patients.get(appointment?.PatNum ?? 0);
  if (!over || !appointment || !patient) return null;
  return <Shown key={over.AptNum} beside={over.element} {...{ appointment, patient, lists }} />;
}

function Shown({
  beside,
  appointment,
  patient,
  lists,
}: {
  beside: Element;
  appointment: Appointment;
  patient: Patient;
  lists: BookLists;
}) {
  const fields = cardFields(useLists("DisplayFields").lists?.DisplayFields ?? []);
  const wanted: readonly ListName[] = hasReferrals(fields) ? ["Referrals"] : [];
  const more = useLists(...wanted).lists as { Referrals?: Parameters<typeof cardOf>[1]["referrals"] } | undefined;
  const { maySee: maySeeAlerts } = useMaySeeAlerts();
  const referrals = more?.Referrals ?? [];
  const card = cardOf(fields, { appointment, patient, lists, referrals, isLate: false, maySeeAlerts });
  const ready = useReadyLine(patient.PatNum);
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: its height follows from what is on it
  useLayoutEffect(() => {
    const own = box.current?.getBoundingClientRect();
    const at = beside.getBoundingClientRect();
    if (!own) return;
    const right = at.right + gap;
    const left = right + own.width <= window.innerWidth - gap ? right : Math.max(gap, at.left - gap - own.width);
    setPlace({ left, top: Math.max(gap, Math.min(at.top, window.innerHeight - gap - own.height)) });
  }, [beside, card.lines.length]);
  return (
    <div
      ref={box}
      className={styles.card}
      aria-hidden="true"
      style={place ?? { left: 0, top: 0, visibility: "hidden" }}
    >
      {(card.title || card.hasPicture) && (
        <header>
          {card.hasPicture && <PatientPicture DocNum={patient.PictureDocNum} />}
          {card.title && <strong>{card.title}</strong>}
        </header>
      )}
      {card.lines.map((line, index) =>
        line.kind === "line" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: a line has nothing of its own
          <hr key={index} />
        ) : (
          <p
            key={line.field}
            className={styles[line.tone]}
            style={
              line.color && fromArgb(line.color)
                ? { background: fromArgb(line.color), color: textOn(fromArgb(line.color) ?? "") }
                : undefined
            }
          >
            {line.text}
          </p>
        ),
      )}
      {ready && <p>{ready}</p>}
    </div>
  );
}
