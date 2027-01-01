// SPDX-License-Identifier: AGPL-3.0-or-later
// Statement and its menu, from the account (docs/pages/account.md, 2.3): what is selected goes along.
import { ask } from "../../../api/client";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { type Day, useToday } from "../../../ui/dates";
import type { Entry } from "../entry-words";
import type { Lists } from "../lists";
import { InvoiceItems } from "./InvoiceItems";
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
  superHead,
  entries,
  lists,
}: {
  PatNum: number;
  guarantor: number;
  from: Day | null;
  to: Day | null;
  balance: number | undefined;
  isByServiceDate: boolean;
  /** The head of the super family that this family is billed with. An invoice with nothing selected is one of all of them. */
  superHead: number | null;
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
    async (selected: readonly Entry[]): Promise<void> => {
      if (kind === "invoice" && selected.length === 0 && superHead !== null) {
        try {
          const { data: head } = await ask("getPatient", { Path: { PatNum: superHead } });
          if (head.HasSuperBilling) {
            const items = { PatNum, SuperFamily: superHead, isByServiceDate, lists };
            void open(<InvoiceItems {...items} onChoose={show} onClose={close} />, { name: `invoice items ${PatNum}` });
            return;
          }
        } catch (error) {
          tell({ kind: "danger", text: `The invoice was not made. ${troubleOf(error).title}` });
          return;
        }
      }
      const made =
        kind === "invoice"
          ? { kind, of: invoiceBody(selected, entries, about, lists) }
          : { kind, of: limitedBody(selected, entries, about, lists) };
      if ("refusal" in made.of) tell({ kind: "info", text: made.of.refusal });
      else show({ kind: made.kind, body: made.of.body } as Making);
    };
  const custom = (selected: readonly Entry[]) =>
    void open(<SelectEntries {...{ PatNum, guarantor, superHead, selected }} onChoose={show} onClose={close} />, {
      name: `limited statement ${PatNum}`,
    });
  return { make, invoice: ofEntries("invoice"), limited: ofEntries("limited"), custom };
}
