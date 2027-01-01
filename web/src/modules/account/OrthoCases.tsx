// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { useTell } from "../../app/notice";
import { isInDoubt } from "../../app/saving";
import { CheckField } from "../../ui/Field";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { orthoCaseActions } from "./actions";
import { wordsOf } from "./claims/FinalizePayment";
import { type OrthoCase, orthoCaseColumns, orthoCasesShown } from "./ortho";
import { useCaseSaves } from "./ortho-cases/saves";
import { ActionButton, List, Part, ticked } from "./Part";

const columns = ticked(orthoCaseColumns, "Active", "Transfer");
const rowKey = (row: OrthoCase) => row.OrthoCaseNum ?? 0;

export function OrthoCases({
  answer,
  hidesInactive,
  onHideInactive,
}: {
  answer: Schemas["AccountModule"];
  hidesInactive: boolean;
  onHideInactive: (hides: boolean) => void;
}) {
  const router = useRouter();
  const tell = useTell();
  const saves = useCaseSaves();
  const address = `/patients/${answer.PatNum}/ortho-case`;
  const rows = useMemo(() => orthoCasesShown(answer, hidesInactive), [answer, hidesInactive]);
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const chosen = rows.find((row) => selected.has(rowKey(row)));
  const activate = async () => {
    if (!chosen || chosen.IsActive) return;
    const made = await saves.activate(rowKey(chosen));
    if (made.ok) {
      const { Warnings } = made.data;
      return tell(
        Warnings.length > 0
          ? { kind: "warning", text: Warnings.join(" ") }
          : { kind: "done", text: "The case is active now." },
      );
    }
    tell({
      kind: "danger",
      text: isInDoubt(made.error)
        ? "No answer came, so the case may be active already. Look at the list before you press it again."
        : wordsOf(made.error),
    });
  };
  const runs: Record<string, () => void> = {
    "make-active": () => void activate(),
    "add-ortho-case": () => router.history.push(address),
  };
  const actions = orthoCaseActions({
    isActive: chosen?.IsActive === true,
    hasActive: (answer.Ortho?.OrthoCases ?? []).some((one) => one.IsActive),
    hasSelected: chosen !== undefined,
  });
  return (
    <Part
      title="Ortho Cases"
      actions={
        <>
          <CheckField label="Hide Inactive Ortho Cases" checked={hidesInactive} onChange={onHideInactive} />
          {actions.map((one) => (
            <ActionButton key={one.id} action={one} onPress={runs[one.id]} />
          ))}
        </>
      }
      foot="One case is active at a time. Make Active does this for the selected case; Add Ortho Case is open once no case is active."
      none={
        rows.length === 0 &&
        (answer.IsFamily
          ? "They show for one patient, not for the whole family."
          : answer.Ortho?.OrthoCases?.length
            ? "No active ortho case. The others are hidden."
            : "No ortho case yet.")
      }
    >
      <List>
        <Grid
          label="Ortho Cases"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          selected={selected}
          onSelect={(next) => setSelected(next)}
          onOpen={(row) => router.history.push(`${address}?case=${rowKey(row)}`)}
        />
      </List>
    </Part>
  );
}
