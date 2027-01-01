// SPDX-License-Identifier: AGPL-3.0-or-later
// What the other families of a super family have in their accounts, for Limited Statement Select (AccountModuleReads.ReadEntriesForStatement).
// Only families that are billed with the super family count.
import { useEffect, useMemo, useState } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import type { Entry } from "../entry-words";
import { type Named, peopleOf } from "../words";

type Answer = Schemas["AccountModule"];
type Member = NonNullable<Answer["SuperFamilyMembers"]>[number];

/** Everybody of a family whose guarantor is billed with the super family. */
export function billedTogether(members: readonly Member[]): readonly Member[] {
  const guarantors = new Set(
    members.filter((one) => one.PatNum === one.Guarantor && one.HasSuperBilling).map(({ PatNum }) => PatNum),
  );
  return members.filter(({ Guarantor }) => guarantors.has(Guarantor));
}

/** The account of one family, with its older entries too. */
async function readFamily(
  Guarantor: number,
): Promise<{ entries: readonly Entry[]; people: ReadonlyMap<number, Named> }> {
  let entries: readonly Entry[] = [];
  const people = new Map<number, Named>();
  let before: string | null | undefined;
  do {
    const { data } = await ask("getAccountModule", {
      Path: { PatNum: Guarantor },
      Query: { IsFamily: true, Parts: ["Signatures"], ...(before && { EntriesBefore: before }) },
    });
    entries = [...(data.Entries ?? []), ...entries];
    for (const [number, name] of peopleOf(data)) people.set(number, name);
    before = data.EntriesNext;
  } while (before);
  return { entries, people };
}

interface Read {
  of: string;
  entries: readonly Entry[];
  people: ReadonlyMap<number, Named>;
  error: unknown;
}
/** `isOn`: once somebody wants to see them. The patient's own family is known already. */
export function useSuperFamily(members: readonly Member[], ownGuarantor: number, isOn: boolean) {
  const all = useMemo(() => billedTogether(members), [members]);
  const of = [...new Set(all.map(({ Guarantor }) => Guarantor))].filter((one) => one !== ownGuarantor).join(" ");
  const [read, setRead] = useState<Read | null>(null);
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt reads the same again
  useEffect(() => {
    if (!isOn || !of) return;
    let isHere = true;
    const numbers = of.split(" ").map(Number);
    (async () => {
      const found: Read = { of, entries: [], people: new Map(), error: null };
      // One after the other: a large super family doesn't keep the server from everybody else.
      for (const one of numbers) {
        const { entries, people } = await readFamily(one);
        found.entries = [...found.entries, ...entries];
        found.people = new Map([...found.people, ...people]);
        if (!isHere) return;
      }
      setRead(found);
    })().catch((error: unknown) => isHere && setRead({ of, entries: [], people: new Map(), error }));
    return () => {
      isHere = false;
    };
  }, [isOn, of, attempt]);
  const now = read?.of === of ? read : null;
  return {
    members: all,
    entries: now?.entries ?? [],
    people: now?.people ?? new Map<number, Named>(),
    isComing: isOn && of !== "" && !now,
    error: now?.error ?? null,
    again: () => {
      setRead(null);
      setAttempt((before) => before + 1);
    },
  };
}
