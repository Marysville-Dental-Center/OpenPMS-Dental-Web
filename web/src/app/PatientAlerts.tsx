// SPDX-License-Identifier: AGPL-3.0-or-later
// What nobody may miss about a patient, on each of their pages: premedication, the urgent medical note, allergies, and the popups. It stands
// there whole, at any width and size of letters: it takes the lines that it needs, and the header grows (docs/ui.md). It is never cut off, and never
// a number. Where it is so long that a phone has no room for the page below, each keeps its first line while that page is scrolled.
import { useLocation } from "@tanstack/react-router";
import { Button, blockedText } from "../ui/Button";
import { alertsNotShown, othersNotShown, useMaySeeAlerts, useUrgentAlerts, waitsFor } from "./alertsShown";
import { useApi } from "./data";
import { FromForms, ToForm } from "./FromForms";
import {
  type FormWaits,
  isAny,
  notInChart,
  toLookAt,
  useFormWaits,
  useHealthHistory,
  waitsNotShown,
} from "./healthWaiting";
import { prefOf, useLists } from "./lists";
import { noKnownAllergies, saysNoAllergies } from "./noAllergies";
import styles from "./PatientAlerts.module.css";
import { useOpenPanel } from "./panels";
import { placeAt } from "./places";
import { useRights } from "./rights";
import { useLongAlerts } from "./useLongAlerts";
import { useRoom } from "./useRoom";

export interface Alert {
  name: string;
  text: string;
  /** For its one line while the page is scrolled: each allergy by its name, or the second one would be out of sight. */
  short?: string;
  /** It waits on a form: the way there stands beside it. */
  isOnForm?: boolean;
}

type History = NonNullable<ReturnType<typeof useHealthHistory>["data"]>["data"];

const activeOf = ({ Allergies }: Pick<History, "Allergies">) =>
  Allergies.filter(({ Allergy }) => Allergy.StatusIsActive !== false);
type Row = History["Allergies"][number];
/** `noneNum`: the entry of the practice's list that stands for no allergies. */
const saysNone = ({ Allergy, AllergyDef }: Row, noneNum: number) =>
  saysNoAllergies(
    AllergyDef?.Description ?? "",
    Allergy.Reaction ?? "",
    noneNum > 0 && Allergy.AllergyDefNum === noneNum,
  );

/** Somebody has entered that there are none. An active allergy beside it wins, and an empty list doesn't say it. */
export function isWithoutAllergies(history: Pick<History, "Allergies">, noneNum = 0): boolean {
  const active = activeOf(history);
  return active.length > 0 && active.every((one) => saysNone(one, noneNum));
}

/** From the health history: what is no longer so is not in it. */
export function alertsOf({ Premed, MedUrgNote, Allergies }: History, noneNum = 0): readonly Alert[] {
  const allergies = activeOf({ Allergies })
    .filter((one) => !saysNone(one, noneNum))
    .map(({ Allergy, AllergyDef }) => {
      const name = AllergyDef?.Description || "an allergy whose name is gone";
      return { name, whole: Allergy.Reaction ? `${name} (${Allergy.Reaction})` : name };
    });
  const joined = (part: "name" | "whole") => allergies.map((one) => one[part]).join(", ");
  return [
    ...(Premed ? [{ name: "", text: "Premedicate" }] : []),
    ...(MedUrgNote?.trim() ? [{ name: "Med Urgent", text: MedUrgNote.trim() }] : []),
    ...(allergies.length > 0 ? [{ name: "Allergies", text: joined("whole"), short: joined("name") }] : []),
  ];
}

/** Allergies that wait on a form, after the alerts of the chart. What the chart has in another way is told only where no allergy stands. */
function waitingAlerts({ of }: FormWaits, others: readonly Alert[]): readonly Alert[] {
  const { missing, other } = of.Allergies;
  if (missing.length > 0) return [{ name: notInChart, text: missing.join(", "), isOnForm: true }];
  if (other.length === 0 || others.some(({ name }) => name === "Allergies")) return [];
  return [{ name: toLookAt, text: other.join(", "), isOnForm: true }];
}

/** The alerts of a patient as their header has them, for where they stand elsewhere. */
export function useAlerts(PatNum: number | null) {
  const { maySee } = useMaySeeAlerts();
  const isAllowed = maySee === true;
  const isRefused = maySee === false;
  const place = useLocation({ select: ({ pathname }) => placeAt(pathname)?.place.id });
  const urgent = useUrgentAlerts(PatNum, isRefused ? waitsFor(place) : null);
  const { data, error, isPending, refetch } = useHealthHistory(PatNum ?? 0, isAllowed && PatNum !== null);
  const waits = useFormWaits(PatNum, isAllowed);
  // An answer that isn't one is none: "no alerts" is said by nobody who doesn't know it.
  const { lists } = useLists("Prefs");
  const numberOf = (pref: string) => Number(lists && prefOf(lists.Prefs, pref)) || 0;
  const noneNum = numberOf("AllergiesIndicateNone");
  const noProblem = numberOf("ProblemsIndicateNone");
  // No alert waits for the practice's preferences. Until they are there, an entry for none is known by its name alone.
  const read = data?.data?.Allergies ? data.data : null;
  const own = read && alertsOf(read, noneNum);
  const isUnread = isAllowed && !read && (error !== null || !isPending);
  const isFailed = isUnread || (isRefused && urgent.isFailed);
  return {
    isAllowed,
    /** As the header has them; for who may not read the names what is urgent, in words. `null`: not read, or not yet. */
    alerts: isRefused ? urgent.alerts : own && [...own, ...waitingAlerts(waits, own)],
    /** What is urgent, where an answer on the page has it, until the others are read or where that fails. */
    urgent: urgent.alerts ?? [],
    /** Somebody has entered that there are no known ones. */
    hasNoAllergies: read !== null && isWithoutAllergies(read, noneNum) && !isAny(waits.of.Allergies),
    /** What the patient has said on forms, and nobody has looked at yet. */
    waits,
    /** By name. They are no alerts, and the header doesn't have them. */
    problems:
      read?.Problems.flatMap(({ Disease, DiseaseDef }) =>
        noProblem > 0 && Disease.DiseaseDefNum === noProblem ? [] : DiseaseDef?.DiseaseName || [],
      ) ?? [],
    /** The last change to an allergy, a problem or a medication; a moment. That somebody went through them isn't stored. */
    lastChanged: read?.LastReviewed ?? null,
    /** There can be others, which this person may not read. Not before it is known whether something is urgent. */
    hasUnshown: isRefused && urgent.alerts !== null,
    isFailed,
    /** Neither there nor failed: silence would be taken for a patient without any. */
    isLooking: !isFailed && (isRefused ? urgent.alerts === null : !read || waits.is === "looking"),
    readAgain: () => (isRefused ? urgent.readAgain() : void refetch()),
  };
}

/** What stands beside the alerts, or in their place. */
export function AlertsState({
  of: { alerts, hasNoAllergies, hasUnshown, isFailed, isLooking, readAgain, waits },
  className,
}: {
  of: ReturnType<typeof useAlerts>;
  className?: string | undefined;
}) {
  const { why } = useMaySeeAlerts();
  const { missing } = useRights();
  if (isFailed)
    return (
      <Button kind="danger" icon="warning" onPress={readAgain}>
        Alerts couldn't be read: try again
      </Button>
    );
  if (isLooking) return <span className={className}>Looking for alerts...</span>;
  if (waits.is === "failed") return <FromForms of={waits} only="Allergies" />;
  if (waits.is === "hidden")
    return (
      <span className={className} title={blockedText(missing("ChartModule"))}>
        {hasNoAllergies ? `${noKnownAllergies} in the chart. ${waitsNotShown}` : waitsNotShown}
      </span>
    );
  if (hasNoAllergies) return <span className={className}>{noKnownAllergies}</span>;
  if (!hasUnshown) return null;
  return (
    <span className={className} title={why}>
      {alerts && alerts.length > 0 ? othersNotShown : alertsNotShown}
    </span>
  );
}

export function PatientAlerts({ PatNum, isSmall }: { PatNum: number; isSmall: boolean }) {
  const openPanel = useOpenPanel();
  const all = useAlerts(PatNum);
  const popups = useApi("listFamilyPopups", { Query: { PatNum } }).data?.data?.Items;
  const count = popups?.filter((one) => one.IsForPatient && !one.IsArchived && !one.IsOver).length ?? 0;
  const alerts: readonly Alert[] = all.alerts ?? [];
  // 1: there is no room beside the name for all of them in one line, so they have lines of their own below it.
  const { step, box } = useRoom(1, `${isSmall} ${JSON.stringify(alerts)}`);
  const { isFolded, unfold } = useLongAlerts(box, alerts.length > 0);
  const place = !isSmall || alerts.length === 0 ? undefined : step === 0 ? "beside" : "below";
  return (
    <div
      className={`${styles.alerts} ${isSmall ? styles.small : ""} ${isFolded ? styles.folded : ""}`}
      data-place={place}
    >
      <div ref={box} className={styles.box}>
        {alerts.map(({ name, text, short, isOnForm }) => (
          <p key={name} data-alert="">
            {name && <span className={styles.quiet}>{name}</span>}
            <strong>{isFolded && short ? short : text}</strong>
            {isOnForm && !isFolded && (
              <span className={styles.way}>
                <ToForm of={all.waits} />
              </span>
            )}
          </p>
        ))}
        <AlertsState of={all} className={styles.quiet} />
      </div>
      {isFolded && (
        <Button kind="subtle" icon="down" iconOnly onPress={unfold}>
          Show the alerts whole
        </Button>
      )}
      {count > 0 && (
        <Button kind="subtle" icon="popup" onPress={() => void openPanel("popups", { PatNum })}>
          {count === 1 ? "1 popup" : `${count} popups`}
        </Button>
      )}
    </div>
  );
}
