// SPDX-License-Identifier: AGPL-3.0-or-later
// Labels and postcards to those of the Confirmation List (butLabels_Click and butPostcards_Click in FormConfirmList.cs, Appointments.MakeAddrTable).
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { wordsFor } from "../../../app/form";
import { prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { type PostKind, PostPanel } from "../../../app/post/PostPanel";
import { addressLines, cardSheets, hasAddress, type LeftOut, labelSheets, type Piece } from "../../../app/post/post";
import { useSave } from "../../../app/saving";
import { familyLine, filled, type MessageLists } from "../reach/message";
import type { Row } from "./rows";

type Person = Schemas["ConfirmationListPatient"];
/** `log`: whom the commlog is of, and what stands in it. */
type Card = Piece & { log: { PatNum: number; Note: string } };

const top = 75;
const perCall = 500;

const addressOf = ({ Address = "", Address2 = "", City = "", State = "", Zip = "" }: Person) => ({
  Address,
  Address2,
  City,
  State,
  Zip,
});
const fullName = ({ FName, MiddleI, LName }: Person) => [FName, MiddleI, LName].filter(Boolean).join(" ");

/** In the order of the list; a family stands where its first visit stands. */
export function cardsFor(
  rows: readonly Row[],
  personOf: (PatNum: number) => Person | undefined,
  isGrouped: boolean,
  lists: MessageLists,
): { pieces: readonly Card[]; left: readonly LeftOut[] } {
  const groups = new Map<number, { row: Row; who: Person }[]>();
  for (const row of rows) {
    const who = personOf(row.PatNum);
    if (!who) continue;
    const key = isGrouped ? who.Guarantor : -row.AptNum;
    groups.set(key, [...(groups.get(key) ?? []), { row, who }]);
  }
  const pieces: Card[] = [];
  const left: LeftOut[] = [];
  for (const all of groups.values()) {
    const [first] = all;
    const last = all.at(-1);
    if (!first || !last) continue;
    const guarantor = personOf(first.who.Guarantor);
    const isFamily = all.length > 1;
    const reached = isFamily ? guarantor : first.who;
    const name = isFamily ? `${(guarantor ?? first.who).LName} Household` : fullName(first.who);
    const key = all.map(({ row }) => row.AptNum).join();
    const address = reached && addressOf(reached);
    if (!reached || !hasAddress(address)) {
      left.push({ key, name, why: "No address" });
      continue;
    }
    const body = isFamily
      ? prefOf(lists.Prefs, "ConfirmPostcardFamMessage").replaceAll("[FamilyApptList]", () =>
          all.map(({ row, who }) => familyLine(who, row, lists)).join("\n"),
        )
      : filled(prefOf(lists.Prefs, "ConfirmPostcardMessage"), first.who, first.row, lists);
    pieces.push({
      key,
      name,
      address,
      ClinicNum: reached.ClinicNum,
      body,
      // As it always was: one for a family, at the last of them.
      log: {
        PatNum: last.who.PatNum,
        Note: [
          `Confirmation postcard printed for ${last.who.LName}, ${last.who.FName}`,
          ...addressLines(address),
          "",
        ].join("\r\n"),
      },
    });
  }
  return { pieces, left };
}

export function usePost(isGrouped: boolean, lists: MessageLists) {
  const tell = useTell();
  const { open, close } = useSidePanel();
  const { save: writeLogs } = useSave("createCommlogs");
  /** Without marked rows labels are for all of the list, and cards for those who want mail, or haven't said how. */
  return async (
    kind: PostKind,
    marked: readonly Row[],
    shown: readonly Row[],
    whoOf: (PatNum: number) => Pick<Person, "PreferConfirmMethod"> | undefined,
  ) => {
    const isMailed = ({ PatNum }: Row) => ["Mail", "None"].includes(whoOf(PatNum)?.PreferConfirmMethod ?? "");
    const wanted = marked.length > 0 ? marked : kind === "labels" ? shown : shown.filter(isMailed);
    if (wanted.length === 0) {
      tell({
        kind: "info",
        text: "No postcards necessary because contact method is not set to Mail for anyone in the list.",
      });
      return;
    }
    const numbers = wanted.map((row) => row.AptNum);
    const rows = new Map<number, Row>();
    const people = new Map<number, Person>();
    try {
      for (let at = 0; at < numbers.length; at += perCall) {
        const AptNums = numbers.slice(at, at + perCall);
        const Query = { AptNums, Parts: ["Addresses" as const], Limit: AptNums.length };
        const { data } = await read("listConfirmations", { Query });
        for (const row of data.Items) rows.set(row.AptNum, row);
        for (const one of data.Patients) people.set(one.PatNum, one);
      }
    } catch (error) {
      tell({ kind: "danger", text: wordsFor(error) });
      return;
    }
    // One that was deleted meanwhile is left out.
    const now = numbers.flatMap((number) => rows.get(number) ?? []);
    const { pieces, left } = cardsFor(now, (PatNum) => people.get(PatNum), isGrouped, lists);
    await open(
      <PostPanel
        kind={kind}
        pieces={pieces}
        left={left}
        log={kind === "labels" ? "ConfirmationLabels" : "ConfirmationPostcards"}
        sheetsFor={(free) =>
          kind === "labels"
            ? labelSheets(pieces, free, top)
            : cardSheets(pieces, Number(prefOf(lists.Prefs, "RecallPostcardsPerSheet")), lists)
        }
        after={
          kind === "labels"
            ? undefined
            : {
                question: "Did all the postcards finish printing correctly? Then each has a commlog.",
                yes: "Yes, write the commlogs",
                run: async () => {
                  for (let at = 0; at < pieces.length; at += perCall) {
                    const Items = pieces.slice(at, at + perCall).map(({ log }) => ({
                      ...log,
                      Mode_: "Mail" as const,
                      SentOrReceived: "Sent" as const,
                    }));
                    const saved = await writeLogs({ Body: { Origin: "Postcard", Items } });
                    if (!saved.ok)
                      return `The postcards are printed, but their commlogs were not made. ${wordsFor(saved.error)}`;
                  }
                  return null;
                },
              }
        }
        onClose={close}
      />,
      { name: `${kind} ${numbers.join()}` },
    );
  };
}
