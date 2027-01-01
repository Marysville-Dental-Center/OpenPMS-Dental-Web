// SPDX-License-Identifier: AGPL-3.0-or-later
// In Edit Procedure: what the payers want for it, how far that is, and whom its claim waits for. It is chosen in a panel of its own, as it is saved by
// itself and not with the procedure. Nothing stands here where the payers want nothing, or with a server that doesn't keep it.
import { useApi } from "../../../app/data";
import { hasFeature } from "../../../app/picking/server";
import { Button } from "../../../ui/Button";
import { Mark } from "../../../ui/Mark";
import { Section } from "../../../ui/Panel";
import { Unread } from "../../../ui/States";
import { kindsText, needsOf } from "../attachments/choice";
import { myProvNum, title } from "../attachments/ForClaim";
import type { Lists } from "../lists";
import { dateAndTime } from "../rows";
import styles from "./Procedure.module.css";

const states = {
  Needed: { text: "Needed", kind: "attention" },
  Draft: { text: "Draft", kind: "attention" },
  Completed: { text: "Completed", kind: "good" },
} as const;

export function AttachmentsPart({
  ProcNum,
  hasInsurance,
  lists,
  onOpen,
}: {
  ProcNum: number;
  hasInsurance: boolean;
  lists: Lists;
  onOpen: () => void;
}) {
  const parts = useApi("getCapabilities", {}).data?.data.Parts;
  const isOn = hasInsurance && parts !== undefined && hasFeature(parts, "/procedurelogs", "ProcedureAttachments");
  const { data, error, refetch } = useApi("getProcedureAttachments", { Path: { ProcNum } }, { isOn });
  const kept = data?.data;
  if (!isOn || kept?.State === "NotNeeded") return null;
  if (!kept)
    return error ? (
      <Section title={title}>
        <Unread onRetry={() => void refetch()} />
      </Section>
    ) : null;
  const state = states[kept.State];
  const provider = lists.provider(kept.ProvNum)?.Abbr || "the procedure's provider";
  const isMine = myProvNum(lists) === kept.ProvNum;
  const { Missing, State } = kept;
  return (
    <Section title={title} actions={<Button onPress={onOpen}>{State === "Completed" ? "Open" : "Choose"}</Button>}>
      <div className={styles.marks}>
        <Mark kind={state.kind}>{state.text}</Mark>
      </div>
      <dl className={styles.amounts}>
        {needsOf([{ kept }]).map(([payer, words]) => (
          <div key={payer}>
            <dt>{payer}</dt>
            <dd>{words}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.quiet}>
        {State === "Completed"
          ? ["Completed", kept.DateTimeCompleted && dateAndTime(kept.DateTimeCompleted)].filter(Boolean).join(" ")
          : [
              Missing.length > 0 && `Still missing: ${kindsText(Missing)}.`,
              isMine
                ? "A claim with this procedure is held until you have completed them."
                : `Waiting for ${provider}: a claim with this procedure is held until they have completed them.`,
            ]
              .filter(Boolean)
              .join(" ")}
      </p>
    </Section>
  );
}
