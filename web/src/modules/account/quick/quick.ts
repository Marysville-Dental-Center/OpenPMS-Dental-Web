// SPDX-License-Identifier: AGPL-3.0-or-later
// What Quick Procs enters: procedures of today, completed, from codes alone. What a code needs beside it, as a tooth, is asked before.
import type { Operations } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import type { Asking, Card } from "../../../app/picking/asking";
import type { Entry, Lacking } from "../../../app/picking/server";
import type { Lists } from "../lists";

type Code = ListRows["ProcedureCodes"];
type Body = Operations["createProcedures"]["Body"];
/** The answers to questions of the API, for each entry by its place. */
export type GivenAnswers = ReadonlyMap<number, Readonly<Record<string, "Yes" | "No">>>;

/** The codes of one of the practice's entries: "EX001,EX002". */
export const codesIn = (ItemValue: string): readonly string[] =>
  ItemValue.split(",")
    .map((one) => one.trim())
    .filter(Boolean);

const same = (one: string, other: string) => one.toUpperCase() === other.toUpperCase();

/** Which of them can be entered, and what is to be said about the others. A hidden one among the practice's own stops all of them. */
export function checked(
  texts: readonly string[],
  lists: Lists,
  { isTyped }: { isTyped: boolean },
): { codes: readonly Code[]; says: string } {
  const codes = texts.map((text) => ({
    text,
    code: lists.all("ProcedureCodes").find((one) => same(one.ProcCode, text)),
  }));
  const hidden = codes.flatMap(({ text, code }) =>
    code && lists.find("Defs", "DefNum", code.ProcCat)?.IsHidden ? [text] : [],
  );
  if (hidden.length > 0) {
    const words = isTyped
      ? "Cannot add procedure because it is in a hidden category"
      : "Cannot add the following procedures because they are in a hidden category";
    return { codes: [], says: `${words}: ${hidden.join(",")}` };
  }
  return {
    codes: codes.flatMap(({ code }) => code ?? []),
    says: codes
      .filter(({ code }) => !code)
      .map(({ text }) => `Invalid Procedure Code: ${text}`)
      .join("\n"),
  };
}

const places: Readonly<Record<string, readonly Omit<Lacking, "Entry">[]>> = {
  Surf: [
    { Member: "ToothNum", Kind: "Tooth", Choices: null, Suggested: null },
    { Member: "Surf", Kind: "Surfaces", Choices: null, Suggested: null },
  ],
  Tooth: [{ Member: "ToothNum", Kind: "Tooth", Choices: null, Suggested: null }],
  ToothRange: [{ Member: "ToothRange", Kind: "ToothRange", Choices: null, Suggested: null }],
  Quad: [{ Member: "Surf", Kind: "Quadrant", Choices: ["UR", "UL", "LR", "LL"], Suggested: null }],
  Sextant: [{ Member: "Surf", Kind: "Sextant", Choices: ["1", "2", "3", "4", "5", "6"], Suggested: null }],
  Arch: [{ Member: "Surf", Kind: "Arch", Choices: ["U", "L"], Suggested: null }],
};

/** Each code as an entry, with what it lacks. */
export function startOf(codes: readonly Code[]): Asking {
  const lacksOf = ({ TreatArea, AreaAlsoToothRange }: Code, at: number): Lacking[] => {
    const range = AreaAlsoToothRange && TreatArea !== "ToothRange" ? (places.ToothRange ?? []) : [];
    return [...(places[TreatArea] ?? []), ...range].map((one) => ({ ...one, Entry: at }));
  };
  return {
    picks: [],
    common: { ProcStatus: "C", Priority: null, Dx: null, Prognosis: null },
    entries: codes.map(({ CodeNum }) => ({ CodeNum })),
    cards: codes.map((code, at): Card => ({ lacks: lacksOf(code, at), code: null, refusal: null })),
  };
}

/** One request for all of them, which is one line in the audit trail. Provider, clinic, fee and site are the API's. */
export const bodyOf = (PatNum: number, { entries }: Asking, answers: GivenAnswers): Body => ({
  PatNum,
  Source: "QuickCharge",
  Entries: entries.map(({ AutoCode: _, Pick: __, ...entry }: Entry) => ({ ...entry, ProcStatus: "C" as const })),
  EditedEntries: entries.map(({ AutoCode }, at) => ({
    IsQuickAdd: true,
    Answers: { ...answers.get(at), ...(AutoCode && { auto_code: AutoCode }) },
  })),
});

/** A refusal or a question about one entry, on its card. */
export const withCard = (asking: Asking, at: number, card: Partial<Card>): Asking => ({
  ...asking,
  cards: asking.cards.map((one, place) => (place === at ? { ...one, refusal: null, ...card } : one)),
});

/** What is selected in the account: each procedure once. */
export const procNumsOf = (entries: readonly { Procedure?: { ProcNum: number } | null }[]): readonly number[] => [
  ...new Set(entries.flatMap(({ Procedure }) => Procedure?.ProcNum ?? [])),
];
