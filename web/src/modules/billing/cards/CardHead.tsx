// SPDX-License-Identifier: AGPL-3.0-or-later
// The head of Card Transactions with its views. Those of one card company show only where the practice uses it.
import { useAddress } from "../../../app/address";
import { useLists } from "../../../app/lists";
import { PageHead } from "../../../ui/Card";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";

export const views = ["settle", "all", "online", "carecredit", "xcharge"] as const;
export type View = (typeof views)[number];

export function CardHead({ view, count, entries }: { view: View; count?: number; entries: MenuEntries }) {
  const [, setAddress] = useAddress();
  const programs = useLists("Programs").lists?.Programs;
  const has = (name: string) => programs?.some(({ ProgName, Enabled }) => ProgName === name && Enabled);
  return (
    <PageHead
      title="Card Transactions"
      actions={
        <MenuButton icon="more" iconOnly entries={entries}>
          More in Card Transactions
        </MenuButton>
      }
    >
      <Segments
        label="View"
        value={view}
        segments={[
          { value: "settle", text: count === undefined ? "To settle" : `To settle ${count}` },
          { value: "all", text: "All" },
          { value: "online", text: "Online Payments" },
          ...(has("CareCredit") || view === "carecredit" ? [{ value: "carecredit" as const, text: "CareCredit" }] : []),
          ...(has("Xcharge") || view === "xcharge" ? [{ value: "xcharge" as const, text: "X-Charge" }] : []),
        ]}
        onChange={(next) => setAddress({ view: next, save: undefined })}
      />
    </PageHead>
  );
}
