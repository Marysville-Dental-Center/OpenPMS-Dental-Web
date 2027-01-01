// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import type { AnySaved } from "../../app/form";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useToday } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { MenuButton } from "../../ui/Menu";
import { asMenu, autoOrthoActions } from "./actions";
import { PlanPanel, TreatmentPanel } from "./auto-ortho/AutoOrthoPanels";
import { defaultMonths } from "./auto-ortho/auto-ortho";
import { useAutoOrthoSaves } from "./auto-ortho/saves";
import { wordsOf } from "./claims/FinalizePayment";
import type { Lists } from "./lists";
import { autoOrthoRows, type OrthoRow } from "./ortho";
import { List, Part, striped } from "./Part";

const own: readonly Column<OrthoRow>[] = [
  { id: "label", head: "Field", width: 120, grow: 1, text: (row) => row.label, isWrapped: true },
  { id: "value", head: "Value", width: 120, grow: 1, text: (row) => row.value, isWrapped: true },
];
const columns = striped(own, (row) => row.strip);
const rowKey = (row: OrthoRow) => row.key;
const rowLook = (row: OrthoRow) => row.look;

const notPeriodic =
  "To view this setup window, the insurance plan must be set to have an Ortho Claim Type of Initial Plus Periodic.";

export function AutoOrtho({ answer, lists }: { answer: Schemas["AccountModule"]; lists: Lists }) {
  const { PatNum, Insurance = [] } = answer;
  const { open, close } = useSidePanel();
  const tell = useTell();
  const saves = useAutoOrthoSaves();
  const today = useToday();
  const { missing } = useRights();
  const rows = useMemo(() => autoOrthoRows(answer, lists, today), [answer, lists, today]);
  const version = answer.ETags?.find((one) => one.Resource === "patientnotes" && one.Key === PatNum)?.ETag;
  const treatment = () =>
    void open(<TreatmentPanel PatNum={PatNum} lists={lists} onClose={close} />, { name: `ortho info ${PatNum}` });
  const setDefault = async (saving: Promise<AnySaved | { ok: false; error: unknown }>, done: string) => {
    const saved = await saving;
    tell(saved.ok ? { kind: "done", text: done } : { kind: "danger", text: wordsOf(saved.error) });
  };
  const doing = {
    "placement-default": () =>
      void setDefault(
        saves.noteNow(PatNum, { DateOrthoPlacementOverride: null }, version),
        "The day of the first ortho procedure counts.",
      ),
    "placement-override": treatment,
    "months-default": () =>
      void setDefault(
        saves.noteNow(PatNum, { OrthoMonthsTreatOverride: defaultMonths(lists) }, version),
        `The treatment takes ${defaultMonths(lists)} months.`,
      ),
    "months-override": treatment,
  };
  /** Only the rows of a plan open something. */
  const openRow = ({ isPeriodic, PatPlanNum }: OrthoRow) => {
    if (isPeriodic === undefined || !PatPlanNum) return;
    if (!isPeriodic) return tell({ kind: "info", text: notPeriodic });
    const of = Insurance.flatMap(({ Items }) => Items).find((one) => one.PatPlan.PatPlanNum === PatPlanNum);
    if (!of) return;
    void open(<PlanPanel PatPlanNum={PatPlanNum} of={of} lists={lists} onClose={close} />, {
      name: `ortho setup ${PatPlanNum}`,
    });
  };
  return (
    <Part
      title="Auto Ortho"
      actions={
        <MenuButton entries={asMenu(autoOrthoActions, missing, doing)} icon="more" iconOnly>
          More for Auto Ortho
        </MenuButton>
      }
    >
      <List>
        <Grid
          label="Auto Ortho"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          rowLook={rowLook}
          startsCompact
          keepsOrder
          onOpen={openRow}
        />
      </List>
    </Part>
  );
}
