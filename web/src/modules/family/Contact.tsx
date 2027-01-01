// SPDX-License-Identifier: AGPL-3.0-or-later
import { CallButton } from "../../app/call";
import { Card, Facts } from "../../ui/Card";
import { Nothing } from "../../ui/States";
import { Actions } from "./Actions";
import type { CardActions } from "./card-actions";
import type { InfoRow } from "./patient-rows";
import { Value } from "./Value";

/** How to reach the patient. What is empty stands with Patient information. */
export const Contact = ({
  rows,
  who,
  actions,
  onEdit,
}: {
  rows: readonly InfoRow[];
  /** The patient's name, for a call. */
  who: string;
  actions: CardActions;
  onEdit: () => void;
}) => (
  <Card
    title="Contact"
    icon="call"
    actions={
      <Actions of={actions} doing={{ Edit: onEdit }} more="More for the contact">
        {rows.some((row) => row.call) && (
          <CallButton
            who={who}
            numbers={rows.flatMap(({ call }) => (call ? [{ name: call.whom, number: call.number }] : []))}
          />
        )}
      </Actions>
    }
  >
    {rows.length > 0 ? (
      <Facts
        facts={rows.map(({ label, value, look }) => ({ name: label, value: <Value value={value} look={look} /> }))}
      />
    ) : (
      <Nothing>Nothing entered.</Nothing>
    )}
  </Card>
);
