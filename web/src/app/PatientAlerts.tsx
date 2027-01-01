// SPDX-License-Identifier: AGPL-3.0-or-later
// What nobody may miss about a patient, on each of their pages: premedication, the urgent medical note, allergies, and the popups. It stands
// there whole, or a red button says how many there are and opens them (docs/ui.md). It is never cut off.
import { Button } from "../ui/Button";
import { Panel } from "../ui/Panel";
import { useApi } from "./data";
import styles from "./PatientAlerts.module.css";
import { useSidePanel } from "./panel";
import { useOpenPanel } from "./panels";
import { useRights } from "./rights";
import { useRoom } from "./useRoom";

export interface Alert {
  name: string;
  text: string;
}

type History = NonNullable<ReturnType<typeof useHistory>["data"]>["data"];

/** From the health history: what is no longer so is not in it. */
export function alertsOf({ Premed, MedUrgNote, Allergies }: History): readonly Alert[] {
  const allergies = Allergies.filter(({ Allergy }) => Allergy.StatusIsActive !== false).map(
    ({ Allergy, AllergyDef }) => {
      const name = AllergyDef?.Description || "an allergy whose name is gone";
      return Allergy.Reaction ? `${name} (${Allergy.Reaction})` : name;
    },
  );
  return [
    ...(Premed ? [{ name: "", text: "Premedicate" }] : []),
    ...(MedUrgNote?.trim() ? [{ name: "Med Urgent", text: MedUrgNote.trim() }] : []),
    ...(allergies.length > 0 ? [{ name: "Allergies", text: allergies.join(", ") }] : []),
  ];
}

const useHistory = (PatNum: number, isOn: boolean) =>
  useApi(
    "getChartHealthHistory",
    { Path: { PatNum } },
    { isOn, old: { types: ["patient.*", "patientnote.*", "allergy.*", "allergydef.*"], PatNum } },
  );

export function PatientAlerts({ PatNum, isSmall }: { PatNum: number; isSmall: boolean }) {
  const { missingAny, isKnown } = useRights();
  const { open } = useSidePanel();
  const openPanel = useOpenPanel();
  // The API tells them only to who may see the chart or the family.
  const isAllowed = isKnown && !missingAny(["ChartModule", "FamilyModule"]).needs;
  const { data, error, isPending, refetch } = useHistory(PatNum, isAllowed);
  const popups = useApi("listFamilyPopups", { Query: { PatNum } }).data?.data?.Items;
  const count = popups?.filter((one) => one.IsForPatient && !one.IsArchived && !one.IsOver).length ?? 0;
  // An answer that isn't one is none: "no alerts" is said by nobody who doesn't know it.
  const read = data?.data?.Allergies ? data.data : null;
  const alerts = read ? alertsOf(read) : [];
  // 1: as a number.
  const { step, box } = useRoom(1, `${isSmall} ${JSON.stringify(alerts)}`);
  const number = alerts.length === 1 ? "1 alert" : `${alerts.length} alerts`;
  return (
    <div className={`${styles.alerts} ${isSmall ? styles.small : ""}`}>
      <div ref={box} className={styles.box}>
        {isAllowed && !read && (error || !isPending) ? (
          <Button kind="danger" icon="warning" onPress={() => void refetch()}>
            Alerts couldn't be read: try again
          </Button>
        ) : (
          isAllowed && !read && <span className={styles.quiet}>Reading the alerts</span>
        )}
        {alerts.length > 0 &&
          (step === 0 ? (
            alerts.map(({ name, text }) => (
              <p key={name} data-alert="">
                {name && <span className={styles.quiet}>{name}</span>}
                <strong>{text}</strong>
              </p>
            ))
          ) : (
            <Button
              kind="danger"
              icon="warning"
              onPress={() => void open(<AlertsPanel PatNum={PatNum} />, { name: `alerts ${PatNum}` })}
            >
              {number}
            </Button>
          ))}
      </div>
      {count > 0 && (
        <Button kind="subtle" icon="popup" onPress={() => void openPanel("popups", { PatNum })}>
          {count === 1 ? "1 popup" : `${count} popups`}
        </Button>
      )}
    </div>
  );
}

function AlertsPanel({ PatNum }: { PatNum: number }) {
  const { close } = useSidePanel();
  const { data } = useHistory(PatNum, true);
  return (
    <Panel title="Alerts" onClose={close}>
      {(data ? alertsOf(data.data) : []).map(({ name, text }) => (
        <p key={name} data-alert="" className={styles.one}>
          {name && <span className={styles.quiet}>{name}</span>}
          <strong>{text}</strong>
        </p>
      ))}
    </Panel>
  );
}
