// SPDX-License-Identifier: AGPL-3.0-or-later
// Everything else about the patient, as the practice has chosen its fields. Who may can see the number and the birth date that are masked.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useCallEntry } from "../../app/call";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card, Facts } from "../../ui/Card";
import { Actions } from "./Actions";
import type { CardActions } from "./card-actions";
import styles from "./Family.module.css";
import { inTwo } from "./information";
import type { InfoRow } from "./patient-rows";
import { Value } from "./Value";
import { date, ssn } from "./words";

const masked = {
  ssn: { Field: "SSN", permission: "PatientSSNView", action: "View SS#" },
  birthdate: { Field: "Birthdate", permission: "PatientDOBView", action: "View DOB" },
} as const;
type Masked = keyof typeof masked;
const isMasked = (kind: string): kind is Masked => kind in masked;

/** What was shown on request. It is kept only as long as the page is there, and never for another patient. */
function useView(PatNum: number) {
  const tell = useTell();
  const { save, isSaving } = useSave("showPatientField", { isAside: true });
  const [seen, setSeen] = useState<Partial<Record<Masked, string>>>({});
  const view = async (kind: Masked) => {
    const { Field } = masked[kind];
    const shown = await save({ Path: { PatNum }, Body: { Field, Place: "FamilyModule" } });
    if (shown.ok) setSeen((now) => ({ ...now, [kind]: ssn(shown.data.SSN ?? "") || date(shown.data.Birthdate) }));
    else {
      const { title, text } = troubleOf(shown.error);
      tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ") });
    }
  };
  const hide = (kind: Masked) => setSeen((now) => ({ ...now, [kind]: undefined }));
  return { seen, view, hide, isSaving };
}

export function PatientInformation({
  PatNum,
  rows,
  actions,
  onEdit,
  onReferrals,
}: {
  PatNum: number;
  rows: readonly InfoRow[];
  actions: CardActions;
  onEdit: () => void;
  /** Goes to the card that has them. */
  onReferrals: () => void;
}) {
  const { may } = useRights();
  const router = useRouter();
  const { seen, view, hide, isSaving } = useView(PatNum);
  const entryOf = useCallEntry();
  const shownOf = ({ kind, label, value, look }: InfoRow) => {
    if (!value) return "";
    if (kind === "referral" && value !== "None")
      return (
        <Button kind="link" onPress={onReferrals}>
          {value}
        </Button>
      );
    if (!isMasked(kind)) return <Value value={value} look={look} />;
    const plain = seen[kind];
    return (
      <span className={styles.masked}>
        <Value value={plain ?? value} look={look} />
        {may(masked[kind].permission) && (
          <Button kind="link" busy={isSaving} onPress={() => (plain ? hide(kind) : void view(kind))}>
            {plain ? "Hide" : "View"}
            <span className="only-read">{` ${label}`}</span>
          </Button>
        )}
      </span>
    );
  };
  const kinds = rows.map((row) => row.kind).filter(isMasked);
  // Only what is masked can be asked for.
  const menu = actions.menu.filter(
    ({ name }) =>
      !Object.values(masked).some((one) => one.action === name) || kinds.some((one) => masked[one].action === name),
  );
  // The emergency contact and who referred the patient. The patient's own numbers stand with Contact.
  const calls = rows.flatMap(({ call }) => {
    if (!call) return [];
    const entry = entryOf(call.number, call.whom);
    return [{ ...entry, text: `Call ${call.whom} ${call.number}` }];
  });
  const doing = {
    Edit: onEdit,
    "Workflow history": () => router.history.push(`/workflow?tab=history&patient=${PatNum}`),
    ...Object.fromEntries(kinds.map((kind) => [masked[kind].action, () => void view(kind)])),
  };
  return (
    <Card
      title="Patient information"
      icon="forms"
      actions={<Actions of={{ ...actions, menu }} doing={doing} entries={calls} more="More for patient information" />}
    >
      <div className={styles.halves}>
        {inTwo(rows).map((half, at) => (
          <Facts
            // biome-ignore lint/suspicious/noArrayIndexKey: the first and the second half
            key={at}
            facts={half.map((row) => ({ name: row.label, value: shownOf(row) }))}
          />
        ))}
      </div>
    </Card>
  );
}
