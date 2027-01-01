// SPDX-License-Identifier: AGPL-3.0-or-later
// The long note that an import of benefits leaves with a subscription. One of another subscriber can be read and not changed.
import { useState } from "react";
import { ask as read } from "../../../api/client";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { NoteField } from "../../../ui/Field";
import { faultText } from "../insurance/FamilyPanel";
import styles from "./Plan.module.css";
import type { PlanForm } from "./usePlan";

export function BenefitNotes({ form, readOnly }: { form: PlanForm; readOnly: boolean }) {
  const { edit, draft, change, opened } = form;
  const InsSubNum = edit.InsSub?.InsSubNum;
  const [other, setOther] = useState<{ note: string } | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [isReading, setReading] = useState(false);
  if (!InsSubNum) return null;
  const find = async () => {
    setReading(true);
    setTrouble(null);
    try {
      const { data } = await read("getInsPlanBenefitNotes", {
        Path: { PlanNum: opened.PlanNum },
        Query: { ExceptInsSubNum: InsSubNum },
      });
      setOther({ note: data.BenefitNotes });
    } catch (error) {
      setTrouble(faultText(error));
    }
    setReading(false);
  };
  const hasOwn = Boolean(edit.InsSub?.BenefitNotes);
  return (
    <Card
      title="Benefit notes"
      icon="text"
      actions={
        !hasOwn &&
        !other && (
          <Button busy={isReading} onPress={() => void find()}>
            Look at other subscribers
          </Button>
        )
      }
    >
      {hasOwn ? (
        <NoteField
          label="Benefit notes"
          labelHidden
          rows={8}
          readOnly={readOnly}
          value={draft.Sub.BenefitNotes}
          onChange={(BenefitNotes) => change((now) => ({ ...now, Sub: { ...now.Sub, BenefitNotes } }))}
        />
      ) : other?.note ? (
        <NoteField
          label="Benefit notes of another subscriber"
          hint="A note was found for another subscriber of this plan. It can be viewed here and not changed."
          rows={8}
          readOnly
          value={other.note}
          onChange={() => {}}
        />
      ) : (
        <p className={styles.quiet}>
          {trouble ??
            (other
              ? "No benefit note found. Benefit notes are created when importing benefit information. Store your own notes in the subscriber note instead."
              : "This subscriber has no benefit note.")}
        </p>
      )}
    </Card>
  );
}
