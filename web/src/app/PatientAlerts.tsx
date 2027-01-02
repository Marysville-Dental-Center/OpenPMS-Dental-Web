// SPDX-License-Identifier: AGPL-3.0-or-later
// What nobody may miss about a patient, on each of their pages: premedication, the urgent medical note, allergies, and the popups. It stands
// there whole, at any width and size of letters: it takes the lines that it needs, and the header grows (docs/ui.md). It is never cut off, and never
// a number. Where it is so long that a phone has no room for the page below, each keeps its first line while that page is scrolled.
import { useLocation } from "@tanstack/react-router";
import { Button } from "../ui/Button";
import { alertsNotShown, othersNotShown, useMaySeeAlerts, useUrgentAlerts, waitsFor } from "./alertsShown";
import { useApi } from "./data";
import { prefOf, useLists } from "./lists";
import { noKnownAllergies, saysNoAllergies } from "./noAllergies";
import styles from "./PatientAlerts.module.css";
import { useOpenPanel } from "./panels";
import { placeAt } from "./places";
import { useLongAlerts } from "./useLongAlerts";
import { useRoom } from "./useRoom";

export interface Alert {
  name: string;
  text: string;
  /** For its one line while the page is scrolled: each allergy by its name, or the second one would be out of sight. */
  short?: string;
}

type History = NonNullable<ReturnType<typeof useHistory>["data"]>["data"];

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

const useHistory = (PatNum: number, isOn: boolean) =>
  useApi(
    "getChartHealthHistory",
    { Path: { PatNum } },
    { isOn, old: { types: ["patient.*", "patientnote.*", "allergy.*", "allergydef.*"], PatNum } },
  );

/** The alerts of a patient as their header has them, for where they stand elsewhere. */
export function useAlerts(PatNum: number | null) {
  const { maySee } = useMaySeeAlerts();
  const isAllowed = maySee === true;
  const isRefused = maySee === false;
  const place = useLocation({ select: ({ pathname }) => placeAt(pathname)?.place.id });
  const urgent = useUrgentAlerts(PatNum, isRefused ? waitsFor(place) : null);
  const { data, error, isPending, refetch } = useHistory(PatNum ?? 0, isAllowed && PatNum !== null);
  // An answer that isn't one is none: "no alerts" is said by nobody who doesn't know it.
  const { lists } = useLists("Prefs");
  const numberOf = (pref: string) => Number(lists && prefOf(lists.Prefs, pref)) || 0;
  const noneNum = numberOf("AllergiesIndicateNone");
  const noProblem = numberOf("ProblemsIndicateNone");
  // No alert waits for the practice's preferences. Until they are there, an entry for none is known by its name alone.
  const read = data?.data?.Allergies ? data.data : null;
  const isUnread = isAllowed && !read && (error !== null || !isPending);
  const isFailed = isUnread || (isRefused && urgent.isFailed);
  return {
    isAllowed,
    /** As the header has them; for who may not read the names what is urgent, in words. `null`: not read, or not yet. */
    alerts: isRefused ? urgent.alerts : read && alertsOf(read, noneNum),
    /** What is urgent, where an answer on the page has it, until the others are read or where that fails. */
    urgent: urgent.alerts ?? [],
    /** Somebody has entered that there are no known ones. */
    hasNoAllergies: read !== null && isWithoutAllergies(read, noneNum),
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
    isLooking: !isFailed && (isRefused ? urgent.alerts === null : !read),
    readAgain: () => (isRefused ? urgent.readAgain() : void refetch()),
  };
}

/** What stands beside the alerts, or in their place. */
export function AlertsState({
  of: { alerts, hasNoAllergies, hasUnshown, isFailed, isLooking, readAgain },
  className,
}: {
  of: ReturnType<typeof useAlerts>;
  className?: string | undefined;
}) {
  const { why } = useMaySeeAlerts();
  if (isFailed)
    return (
      <Button kind="danger" icon="warning" onPress={readAgain}>
        Alerts couldn't be read: try again
      </Button>
    );
  if (isLooking) return <span className={className}>Looking for alerts...</span>;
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
        {alerts.map(({ name, text, short }) => (
          <p key={name} data-alert="">
            {name && <span className={styles.quiet}>{name}</span>}
            <strong>{isFolded && short ? short : text}</strong>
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
