// SPDX-License-Identifier: AGPL-3.0-or-later
// Who belongs to the family, and what each of them owes. A click selects that patient, or all of them.
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { Link } from "../../app/Link";
import { usePatient } from "../../app/patient";
import { CheckField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import styles from "./Account.module.css";
import type { Lists } from "./lists";
import { headOfSuperFamily } from "./looks";
import { type Member, members, type SuperFamilyRow, superFamily } from "./members";
import { Part, Whole } from "./Part";

const rowKey = (row: { PatNum: number }) => row.PatNum;
const memberLook = ({ isBold }: Member) => ({ isBold });
const addressOf = (PatNum: number) => `/patients/${PatNum}/account`;

const memberColumns = (PatNum: number): readonly Column<Member>[] => [
  {
    id: "Patient",
    head: "Patient",
    width: 120,
    grow: 1,
    isWrapped: true,
    text: (row) => [row.name, row.specialty].filter(Boolean).join("\n"),
    show: (row) => (
      <>
        <Link to={row.PatNum ? addressOf(row.PatNum) : `${addressOf(PatNum)}?family=1`} className={styles.person}>
          {row.name}
        </Link>
        {row.specialty && <span className={styles.other}>{row.specialty}</span>}
      </>
    ),
  },
  { id: "Bal", head: "Bal", width: 70, align: "right", text: (row) => row.balance },
];

export function Patients({
  answer,
  lists,
  onFamily,
}: {
  answer: Schemas["AccountModule"];
  lists: Lists;
  onFamily: (isFamily: boolean) => void;
}) {
  const { select } = usePatient();
  const { PatNum, IsFamily } = answer;
  const rows = useMemo(() => members(answer, lists), [answer, lists]);
  const columns = useMemo(() => memberColumns(PatNum), [PatNum]);
  const selected = useMemo(() => new Set([IsFamily ? 0 : PatNum]), [IsFamily, PatNum]);
  const choose = (row: Member) => {
    if (row.PatNum === 0) onFamily(true);
    else if (row.PatNum === PatNum) onFamily(false);
    else void select(row.PatNum);
  };
  return (
    <Part title="Patients">
      <Whole>
        <Grid
          label="Patients"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          rowLook={memberLook}
          selected={selected}
          onOpen={choose}
          menu={([row]) =>
            row ? [{ text: row.PatNum ? "Select this patient" : "Entire Family", onSelect: () => choose(row) }] : []
          }
        />
      </Whole>
    </Part>
  );
}

const familyColumns: readonly Column<SuperFamilyRow>[] = [
  {
    id: "Name",
    head: "Name",
    width: 180,
    grow: 1,
    isWrapped: true,
    text: (row) => [row.name, ...row.others.map((one) => `   ${one}`)].join("\n"),
    show: (row) => (
      <>
        <Link to={`${addressOf(row.PatNum)}?super=1`} className={styles.person}>
          {row.name}
        </Link>
        {row.others.map((one, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two can have the same name
          <span key={index} className={styles.other}>
            {one}
          </span>
        ))}
      </>
    ),
  },
];
const familyLook = ({ isHead }: SuperFamilyRow) => (isHead ? headOfSuperFamily() : undefined);

/** Instead of the family: all families that belong together. */
export function SuperFamily({
  answer,
  onChoose,
}: {
  answer: Schemas["AccountModule"];
  onChoose: (PatNum: number) => void;
}) {
  const rows = useMemo(() => superFamily(answer), [answer]);
  const guarantor = answer.Family?.Guarantor ?? 0;
  const selected = useMemo(() => new Set([guarantor]), [guarantor]);
  return (
    <Part title="SuperFamily">
      <Whole>
        <Grid
          label="SuperFamily"
          rows={rows}
          columns={familyColumns}
          rowKey={rowKey}
          rowLook={familyLook}
          selected={selected}
          onOpen={(row) => onChoose(row.PatNum)}
          menu={([row]) => (row ? [{ text: "Select this family", onSelect: () => onChoose(row.PatNum) }] : [])}
          empty="Nobody else belongs to this super family."
        />
      </Whole>
    </Part>
  );
}

/** The switch between the two. Only for a patient who belongs to a super family. */
export function ShowSuperFamily({
  answer,
  lists,
  isSuper,
  onSuper,
}: {
  answer: Schemas["AccountModule"];
  lists: Lists;
  isSuper: boolean;
  onSuper: (isSuper: boolean) => void;
}) {
  if (!hasSuperFamily(answer, lists)) return null;
  return <CheckField label="Show SuperFamily" checked={isSuper} onChange={onSuper} />;
}

export const hasSuperFamily = ({ Family }: Schemas["AccountModule"], lists: Lists): boolean =>
  lists.isOn("ShowFeatureSuperfamilies") && Boolean(Family?.SuperFamily);
