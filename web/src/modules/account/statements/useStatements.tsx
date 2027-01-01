// SPDX-License-Identifier: AGPL-3.0-or-later
// Statement and its menu, from the account (docs/pages/account.md, 2.3): what is selected goes along.
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { type Day, useToday } from "../../../ui/dates";
import { later } from "../actions";
import type { Entry } from "../entry-words";
import type { Lists } from "../lists";
import { type About, invoiceBody, limitedBody, type Making, type StatementKind, statementBody } from "./make";
import { NewStatement } from "./NewStatement";
import { SelectEntries } from "./SelectEntries";

export function useStatements({
  PatNum,
  guarantor,
  from,
  to,
  balance,
  isByServiceDate,
  hasSuperBilling,
  entries,
  lists,
}: {
  PatNum: number;
  guarantor: number;
  from: Day | null;
  to: Day | null;
  balance: number | undefined;
  isByServiceDate: boolean;
  /** An invoice with nothing selected is one of the super family. */
  hasSuperBilling: boolean;
  entries: readonly Entry[];
  lists: Lists;
}) {
  const today = useToday();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const about: About = {
    PatNum,
    guarantor,
    today,
    balance,
    isByServiceDate,
    ...(from && { from }),
    ...(to && { to }),
  };
  const show = (making: Making) => void open(<NewStatement making={making} onClose={close} />);
  const make = (kind: StatementKind) => () => show({ kind, body: statementBody(kind, about, lists) });
  const ofEntries =
    (kind: "invoice" | "limited") =>
    (selected: readonly Entry[]): void => {
      if (kind === "invoice" && selected.length === 0 && hasSuperBilling) {
        tell({ kind: "info", text: `Invoice of the super family: ${later} Or select the entries first.` });
        return;
      }
      const made =
        kind === "invoice"
          ? { kind, of: invoiceBody(selected, entries, about, lists) }
          : { kind, of: limitedBody(selected, entries, about, lists) };
      if ("refusal" in made.of) tell({ kind: "info", text: made.of.refusal });
      else show({ kind: made.kind, body: made.of.body } as Making);
    };
  const custom = (selected: readonly Entry[]) =>
    void open(<SelectEntries {...{ PatNum, guarantor, selected }} onChoose={show} onClose={close} />, {
      name: `limited statement ${PatNum}`,
    });
  return { make, invoice: ofEntries("invoice"), limited: ofEntries("limited"), custom };
}
