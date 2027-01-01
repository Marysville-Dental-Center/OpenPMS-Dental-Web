// SPDX-License-Identifier: AGPL-3.0-or-later
// Search IDs: which electronic ID a payer has, by any part of its name. From the practice's list of payer IDs, and from the payers of the
// clearinghouse where the practice sends through the API.
import { useMemo, useState } from "react";
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import type { ListRows } from "../../../app/lists";
import { TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Panel } from "../../../ui/Panel";
import { type FoundID, findIDs } from "./payer-ids";

const columns: readonly Column<FoundID>[] = [
  { id: "name", head: "Payer", width: 190, grow: 1, isWrapped: true, text: (one) => one.name },
  { id: "id", head: "Electronic ID", width: 96, text: (one) => one.id },
];

/** Without the clearinghouse, or without a permission of claims. */
const isNotForMe = (error: unknown): boolean => error instanceof ApiError && [403, 404].includes(error.status);

export function SearchIDs({
  name,
  ids,
  onChoose,
  onClose,
}: {
  /** The carrier, with which the search begins. */
  name: string;
  ids: readonly ListRows["ElectIDs"][];
  onChoose: (ElectID: string) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState(name.split(" ")[0] ?? "");
  // Without the clearinghouse of the API there are none, and the practice's own list is there all the same.
  const payers = useApi("listClearinghousePayers", { Query: { Limit: 1000 } });
  const found = useMemo(() => findIDs(typed, ids, payers.data?.data.Items ?? []), [typed, ids, payers.data]);
  return (
    <Panel title="Search IDs" about="Choose a payer with a double click or Enter." onClose={onClose}>
      <TextField label="Payer or ID" value={typed} onChange={setTyped} />
      {payers.isError && !isNotForMe(payers.error) && (
        <p>The clearinghouse's payers can't be read now. These are from the practice's own list.</p>
      )}
      <Grid
        label="Payers"
        rows={found}
        columns={columns}
        rowKey={(one) => `${one.id} ${one.name}`}
        selection="one"
        onOpen={(one) => {
          onChoose(one.id);
          onClose();
        }}
        empty="No payer has this in its name or ID."
      />
    </Panel>
  );
}
