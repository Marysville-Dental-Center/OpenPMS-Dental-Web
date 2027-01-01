// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit All Procs: one day, provider or clinic for all marked procedures.
import { useState } from "react";
import { useSidePanel } from "../../../app/panel";
import { useSession } from "../../../app/session";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { type Live, useNow } from "../live";
import { counted } from "../saves";
import { bodyOf, type EditAll, faultOf, isOnClaim, startOf } from "./editAll";
import { useActs } from "./useActs";

const unchanged = 0;

export function EditAllPanel({ live, keys }: { live: Live; keys: readonly string[] }) {
  const { close } = useSidePanel();
  const { User } = useSession().session;
  const { lines: all, lists } = useNow(live);
  const lines = keys.flatMap((key) => all.get(key) ?? []);
  const today = useToday();
  const { editAll, isSaving } = useActs();
  const [start] = useState(() => startOf(lines));
  const [edit, setEdit] = useState<EditAll>(start);
  const [dayFault, setDayFault] = useState<string | null>(null);
  const [isAnyway, setAnyway] = useState(false);
  const isClosed = isOnClaim(lines) && !isAnyway;
  const fault = dayFault ?? faultOf(edit, lines, today, lists.isOn("FutureTransDatesAllowed"));
  const body = bodyOf(edit, lines);
  const keepsOwn = "Different ones now. Left empty, each keeps its own.";
  const save = async () => {
    if (fault) return false;
    const isSaved = body === null || (await editAll(body));
    if (isSaved) close();
    return isSaved;
  };
  // A procedure can be of a clinic that isn't one's own. It stays there as long as nobody chooses another.
  const ofAll = lists.clinic(start.clinic);
  const own = lists.clinicsFor(User.UserNum);
  const clinics = ofAll && !own.includes(ofAll) ? [ofAll, ...own] : own;
  return (
    <Panel
      title="Edit All Procs"
      about={counted(lines.length, "procedure")}
      onClose={close}
      onSave={save}
      isSaving={isSaving}
      isUnsaved={body !== null}
    >
      <p>{lines.map((line) => [line.tooth, line.description].filter(Boolean).join(" ")).join(" · ")}</p>
      <DateField
        label="Date"
        value={edit.day}
        readOnly={isClosed}
        fault={fault}
        {...(start.day === null && { hint: keepsOwn })}
        onChange={(day, found) => {
          setEdit({ ...edit, day });
          setDayFault(found);
        }}
      />
      {isClosed && (
        <Bar kind="warning" actions={<Button onPress={() => setAnyway(true)}>Edit Anyway</Button>}>
          One of them is on a claim or a preauthorization, so the date is better left as it is.
        </Bar>
      )}
      <ChoiceField
        label="Provider"
        value={edit.provider ?? unchanged}
        {...(start.provider === null && { hint: keepsOwn })}
        choices={[
          ...(start.provider === null ? [{ value: unchanged, text: "" }] : []),
          ...lists.providers.map((one) => ({ value: one.ProvNum, text: one.Abbr })),
        ]}
        none={lists.provider(edit.provider)?.Abbr ?? ""}
        onChange={(provider) => setEdit({ ...edit, provider: provider || null })}
      />
      {lists.hasClinics && (
        <ChoiceField
          label="Clinic"
          value={edit.clinic ?? unchanged}
          {...(start.clinic === null && { hint: keepsOwn })}
          choices={[
            ...(start.clinic === null ? [{ value: unchanged, text: "" }] : []),
            ...clinics.map((one) => ({ value: one.ClinicNum, text: one.Abbr })),
          ]}
          none={lists.clinic(edit.clinic)?.Abbr ?? ""}
          onChange={(clinic) => setEdit({ ...edit, clinic: clinic || null })}
        />
      )}
      <p>Empty fields change nothing. Another provider can have other fees: that is asked when you save.</p>
    </Panel>
  );
}
