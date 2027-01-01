// SPDX-License-Identifier: AGPL-3.0-or-later
// Mark Mailed, and Cancel Mailing: a few words beside the list.
import { useState } from "react";
import { useSidePanel } from "../../../app/panel";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { type Day, useToday } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import styles from "../Billing.module.css";
import { cancelWrong, trackingWrong } from "./held";

export function MarkMailed({ count, onSave }: { count: number; onSave: (day: Day, tracking: string) => void }) {
  const { close } = useSidePanel();
  const today = useToday();
  const [day, setDay] = useState<Day | null>(today);
  const [fault, setFault] = useState<string | null>(null);
  const [tracking, setTracking] = useState("");
  const wrong = trackingWrong(tracking);
  const save = () => {
    if (fault || wrong) return;
    close();
    onSave(day ?? today, tracking.trim());
  };
  return (
    <Panel
      title="Mark Mailed"
      about={`${count} ${count === 1 ? "mailing" : "mailings"}`}
      onClose={close}
      buttons={
        <Button kind="primary" onPress={save}>
          Mark Mailed
        </Button>
      }
    >
      <div className={styles.stack}>
        <DateField
          label="Date mailed"
          value={day}
          onChange={(value, why) => {
            setDay(value);
            setFault(why);
          }}
        />
        <TextField label="Tracking number" hint="Optional" value={tracking} onChange={setTracking} fault={wrong} />
      </div>
    </Panel>
  );
}

export function CancelMailing({ onSave }: { onSave: (reason: string) => void }) {
  const { close } = useSidePanel();
  const [reason, setReason] = useState("");
  const [isTried, setTried] = useState(false);
  const wrong = cancelWrong(reason);
  const save = () => {
    setTried(true);
    if (wrong) return;
    close();
    onSave(reason.trim());
  };
  return (
    <Panel
      title="Cancel Mailing"
      onClose={close}
      buttons={
        <Button kind="danger" onPress={save}>
          Cancel Mailing
        </Button>
      }
    >
      <TextField
        label="Why will this mailing not be sent?"
        hint="For example: Sent another way"
        required
        value={reason}
        onChange={setReason}
        fault={isTried ? wrong : undefined}
      />
    </Panel>
  );
}
