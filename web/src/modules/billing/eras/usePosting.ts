// SPDX-License-Identifier: AGPL-3.0-or-later
// Auto Process: one ERA after the other, and then what came of it.
import { useState } from "react";
import type { Rights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import type { Blocked } from "../../../ui/Button";
import { wordsFor } from "../parts";
import { type Done, type EraRow, type Posting, seriesOf } from "./list";

/** A payment is made for today, and a deposit with it where the practice has them made by themselves. */
export function missingToPost(missing: Rights["missing"], day: string, makesDeposit: boolean): Blocked {
  const create = missing("InsPayCreate", { day });
  if (create.needs || create.why || !makesDeposit) return create;
  return missing("DepositSlips", { day });
}

export function usePosting(refetch: () => Promise<void>) {
  const { save } = useSave("autoProcessEra");
  const [isPosting, setPosting] = useState(false);
  const [report, setReport] = useState<ReturnType<typeof seriesOf> | null>(null);
  const one = async (EtransNum: number): Promise<{ posting: Posting } | { refused: string }> => {
    const saved = await save({ Path: { EtransNum } });
    return saved.ok ? { posting: saved.data } : { refused: wordsFor(saved.error) };
  };
  const post = async (eras: readonly EraRow[]) => {
    if (isPosting) return;
    setPosting(true);
    setReport(null);
    const done: Done[] = [];
    for (const era of eras) done.push({ era, ...(await one(era.EtransNum ?? 0)) });
    setReport(seriesOf(done));
    setPosting(false);
    await refetch();
  };
  return { isPosting, report, close: () => setReport(null), post, one, missing: missingToPost };
}
