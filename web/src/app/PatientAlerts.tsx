// SPDX-License-Identifier: AGPL-3.0-or-later
// What nobody may miss about a patient, on each of their pages: premedication, the urgent medical note, allergies, and the popups. It stands
// there whole, at any width and size of letters: it takes the lines that it needs, and the header grows (docs/ui.md). It is never cut off, and never
// a number. Where it is so long that a phone has no room for the page below, each keeps its first line while that page is scrolled.
import { Button } from "../ui/Button";
import { alertsNotShown, othersNotShown, useMaySeeAlerts, useUrgentAlerts } from "./alertsShown";
import { useApi } from "./data";
import styles from "./PatientAlerts.module.css";
import { useOpenPanel } from "./panels";
import { useLongAlerts } from "./useLongAlerts";
import { useRoom } from "./useRoom";

export interface Alert {
  name: string;
  text: string;
  /** For its one line while the page is scrolled: each allergy by its name, or the second one would be out of sight. */
  short?: string;
}

type History = NonNullable<ReturnType<typeof useHistory>["data"]>["data"];

/** From the health history: what is no longer so is not in it. */
export function alertsOf({ Premed, MedUrgNote, Allergies }: History): readonly Alert[] {
  const allergies = Allergies.filter(({ Allergy }) => Allergy.StatusIsActive !== false).map(
    ({ Allergy, AllergyDef }) => {
      const name = AllergyDef?.Description || "an allergy whose name is gone";
      return { name, whole: Allergy.Reaction ? `${name} (${Allergy.Reaction})` : name };
    },
  );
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

/** In their place, for who may not read them. */
export function AlertsNotShown({
  className,
  isBeside = false,
}: {
  className?: string | undefined /** Of some that do. */;
  isBeside?: boolean;
}) {
  const { why } = useMaySeeAlerts();
  return (
    <span className={className} title={why}>
      {isBeside ? othersNotShown : alertsNotShown}
    </span>
  );
}

/** The alerts of a patient as their header has them, for where they stand elsewhere. */
export function useAlerts(PatNum: number | null) {
  const { maySee } = useMaySeeAlerts();
  const isAllowed = maySee === true;
  const { data, error, isPending, refetch } = useHistory(PatNum ?? 0, isAllowed && PatNum !== null);
  // An answer that isn't one is none: "no alerts" is said by nobody who doesn't know it.
  const read = data?.data?.Allergies ? data.data : null;
  return {
    isAllowed,
    /** They are there or not: this person may not read them. */
    isRefused: maySee === false,
    /** `null`: not read, or not yet. */
    alerts: read && alertsOf(read),
    /** By name. They are no alerts, and the header doesn't have them. */
    problems: read?.Problems.flatMap(({ DiseaseDef }) => DiseaseDef?.DiseaseName || []) ?? [],
    /** The last change to an allergy, a problem or a medication; a moment. That somebody went through them isn't stored. */
    lastChanged: read?.LastReviewed ?? null,
    isFailed: isAllowed && !read && (error !== null || !isPending),
    readAgain: () => void refetch(),
  };
}

export function PatientAlerts({ PatNum, isSmall }: { PatNum: number; isSmall: boolean }) {
  const openPanel = useOpenPanel();
  const { isAllowed, isRefused, alerts: read, isFailed, readAgain } = useAlerts(PatNum);
  const popups = useApi("listFamilyPopups", { Query: { PatNum } }).data?.data?.Items;
  const count = popups?.filter((one) => one.IsForPatient && !one.IsArchived && !one.IsOver).length ?? 0;
  const urgent = useUrgentAlerts(isRefused ? PatNum : null);
  const alerts: readonly Alert[] = read ?? urgent;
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
        {isFailed ? (
          <Button kind="danger" icon="warning" onPress={readAgain}>
            Alerts couldn't be read: try again
          </Button>
        ) : (
          isAllowed && !read && <span className={styles.quiet}>Reading the alerts</span>
        )}
        {alerts.map(({ name, text, short }) => (
          <p key={name} data-alert="">
            {name && <span className={styles.quiet}>{name}</span>}
            <strong>{isFolded && short ? short : text}</strong>
          </p>
        ))}
        {isRefused && <AlertsNotShown className={styles.quiet} isBeside={urgent.length > 0} />}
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
