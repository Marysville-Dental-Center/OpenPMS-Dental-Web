// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useMemo } from "react";
import type { Schemas } from "../../api/types";
import { Button } from "../../ui/Button";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { MenuEntries } from "../../ui/Menu";
import { later, laterEntry } from "./later";
import { useLinks } from "./links";
import type { Lists } from "./lists";
import { Part, Whole } from "./Part";
import { type InfoRow, referralRows } from "./patient-rows";

const columns: readonly Column<InfoRow>[] = [
  { id: "label", head: "Kind", width: 100, text: (row) => row.label, isWrapped: true },
  { id: "value", head: "Referral", width: 150, grow: 1, text: (row) => row.value, isWrapped: true },
];
const rowKey = (row: InfoRow) => row.key;
const rowLook = (row: InfoRow) => row.look;

export function Referrals({ answer, lists }: { answer: Schemas["FamilyModule"]; lists: Lists }) {
  const links = useLinks();
  const rows = useMemo(() => {
    const field = lists.fields("PatientInformation").find((one) => one.InternalName === "Referrals");
    return referralRows(answer, lists, field?.Description);
  }, [answer, lists]);
  const menu = useCallback(
    (chosen: readonly InfoRow[]): MenuEntries => [
      laterEntry("Open referrals"),
      ...chosen.flatMap(({ call }) => (call ? [laterEntry(`Call ${call.whom} ${call.number}`, { icon: "call" })] : [])),
      ...links(chosen.map((row) => row.value)),
    ],
    [links],
  );
  return (
    <Part title="Referrals" actions={<Button {...later}>Open referrals</Button>}>
      <Whole>
        <Grid label="Referrals" rows={rows} columns={columns} rowKey={rowKey} rowLook={rowLook} menu={menu} />
      </Whole>
    </Part>
  );
}
