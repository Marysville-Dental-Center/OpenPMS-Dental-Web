// SPDX-License-Identifier: AGPL-3.0-or-later
// Ortho Auto Claims: the periodic orthodontic claims that are due, and one button that generates them (docs/pages/ortho-claims.md).
import { useCallback, useMemo, useState } from "react";
import { useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { dollars } from "../../../ui/money";
import { PickManyField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { useWords, type Words } from "../lists";
import * as rules from "../ortho/due";
import { useGenerate } from "../ortho/useGenerate";
import { Foot, Needs, Trouble, useGo, useGoToAccount, wordsFor } from "../parts";
import { useAll } from "../useAll";

export default function OrthoClaims() {
  const { missing } = useRights();
  const { needs } = missing("ClaimView");
  const { words, error, refetch } = useWords();
  const { lists } = useLists("ProcedureCodes", "Defs");
  if (needs) return <Needs title="Ortho Auto Claims" permission={String(needs)} />;
  if (error) return <Trouble error={error} onRetry={refetch} />;
  if (!words || !lists) return <Loading />;
  return <List words={words} lists={lists} />;
}

type Lists = NonNullable<ReturnType<typeof useLists<"ProcedureCodes" | "Defs">>["lists"]>;
const dueKey = ({ PatPlanNum }: rules.Due) => PatPlanNum;
const nobody: ReadonlySet<Key> = new Set();

function List({ words, lists }: { words: Words; lists: Lists }) {
  const today = useToday();
  const ask = useAsk();
  const go = useGo();
  const goToAccount = useGoToAccount();
  const { missing } = useRights();
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const [clinics, setClinics] = useState<ReadonlySet<number>>(new Set());
  const query = useMemo(() => (clinics.size > 0 ? { ClinicNums: [...clinics] } : {}), [clinics]);
  const { items, error, refetch } = useAll("listOrthoAutoClaims", query);

  // All are marked at first, and again for other clinics. One that comes later is not marked by itself.
  const [marks, setMarks] = useState<{ of: object; keys: ReadonlySet<Key> } | null>(null);
  if (items && marks?.of !== query) setMarks({ of: query, keys: new Set(items.map(dueKey)) });
  const marked = marks?.of === query ? marks.keys : nobody;
  const some = (items ?? []).filter((due) => marked.has(dueKey(due)));

  const hiddenCode = useCallback(
    (CodeNum: number) => {
      const code = lists.ProcedureCodes.find((one) => one.CodeNum === CodeNum);
      const category = lists.Defs.find(({ DefNum }) => DefNum === code?.ProcCat);
      return category?.IsHidden ? (code?.ProcCode ?? "") : null;
    },
    [lists],
  );
  const { generate, progress } = useGenerate(hiddenCode);
  const [told, setTold] = useState<{ isGood: boolean; lines: readonly string[] } | null>(null);
  const count = `${some.length} ${some.length === 1 ? "claim" : "claims"}`;
  const fee = dollars(some.reduce((sum, { FeeBilled }) => sum + Math.round(FeeBilled * 100), 0) / 100);

  const start = async () => {
    setTold(null);
    try {
      const results = await generate(some, () =>
        ask({
          title: `Generate ${count}, ${fee} billed?`,
          text: "For each marked row a completed procedure without a fee goes into the account, and its claim into Send Claims.",
          yes: "Generate Claims",
          isCareful: true,
        }),
      );
      if (!results) return;
      const left = results.filter(({ outcome }) => outcome.is !== "made").map(({ due }) => dueKey(due));
      setTold({ isGood: left.length === 0, lines: rules.resultLines(results) });
      setMarks({ of: query, keys: new Set(left) });
    } catch (wrong) {
      setTold({ isGood: false, lines: ["Nothing was generated.", wordsFor(wrong)] });
    }
    void refetch();
  };

  const columns = useMemo((): readonly Column<rules.Due>[] => {
    const less = isNarrow && { isExtra: true };
    const least = isUpright && { isExtra: true };
    return [
      { id: "patient", head: "Patient", width: 130, grow: 2, text: rules.nameOf, look: () => ({ isBold: true }) },
      { id: "carrier", head: "Carrier", width: 140, grow: 2, text: ({ CarrierName }) => CarrierName },
      {
        id: "months",
        head: "TxMonths",
        width: 70,
        align: "right",
        ...less,
        text: ({ MonthsTreat }) => String(MonthsTreat),
        sortBy: ({ MonthsTreat }) => MonthsTreat,
      },
      {
        id: "banding",
        head: "Banding",
        width: 84,
        ...least,
        text: ({ DateBanding }) => shortDate(DateBanding),
        sortBy: ({ DateBanding }) => DateBanding,
      },
      { id: "remaining", head: "MonthsRem", width: 130, ...least, text: (due) => rules.remainingText(due, today) },
      {
        id: "sent",
        head: "#Sent",
        width: 48,
        align: "right",
        text: ({ SentCount }) => String(SentCount),
        sortBy: ({ SentCount }) => SentCount,
      },
      {
        id: "last",
        head: "LastSent",
        width: 84,
        ...less,
        text: ({ DateLastSent }) => shortDate(DateLastSent),
        sortBy: ({ DateLastSent }) => DateLastSent,
      },
      {
        id: "next",
        head: "NextClaim",
        width: 84,
        text: (due) => shortDate(due.OrthoAutoNextClaimDate),
        sortBy: (due) => due.OrthoAutoNextClaimDate,
      },
      ...(words.clinics.length > 0
        ? [{ id: "clinic", head: "Clinic", width: 80, text: (due: rules.Due) => words.clinic(due.ClinicNum) }]
        : []),
    ];
  }, [words, today, isNarrow, isUpright]);
  return (
    <div className={styles.page}>
      <PageHead
        title="Ortho Auto Claims"
        about={`Due until ${shortDate(today)}`}
        actions={
          <>
            <Button onPress={() => go("/insurance/claims")} {...missing("ClaimSend")}>
              Send Claims
            </Button>
            <Button
              kind="primary"
              busy={progress !== null}
              onPress={() => void start()}
              {...(some.length === 0 && { why: "No row is marked." })}
            >
              {some.length === 0 ? "Generate Claims" : `Generate ${count}`}
            </Button>
          </>
        }
      />
      {words.clinics.length > 0 && (
        <div className={styles.filters}>
          <PickManyField
            label="Clinics"
            things="clinics"
            none="All clinics"
            choices={[
              { value: 0, text: "Unassigned" },
              ...words.clinics.map(({ num, name }) => ({ value: num, text: name })),
            ]}
            values={clinics}
            onChange={setClinics}
          />
        </div>
      )}
      {progress && (
        <Bar kind="info">{`${progress.done} of ${progress.of} done. Stay on this page until all are done.`}</Bar>
      )}
      {told && (
        <Bar kind={told.isGood ? "done" : "warning"} onClose={() => setTold(null)}>
          <span className={styles.words}>{told.lines.join("\n")}</span>
        </Bar>
      )}
      {error && !items ? (
        <Trouble error={error} onRetry={() => void refetch()} />
      ) : !items ? (
        <Loading>Loading the claims that are due</Loading>
      ) : (
        <>
          <div className={styles.list} aria-busy={progress !== null}>
            <Grid
              label="Claims to be created"
              rows={items}
              columns={columns}
              rowKey={dueKey}
              selection="many"
              hasChecks
              startsCompact
              selected={marked}
              onSelect={(keys) => !progress && setMarks({ of: query, keys })}
              onOpen={({ PatNum }) => goToAccount(PatNum)}
              menu={([due]) =>
                due
                  ? [
                      {
                        text: "Go to Account",
                        icon: "account",
                        keys: "Enter",
                        onSelect: () => goToAccount(due.PatNum),
                        ...missing("AccountModule"),
                      },
                    ]
                  : []
              }
              empty="No ortho claim is due."
            />
          </div>
          <Foot>
            <span>
              <strong>{items.length}</strong> {items.length === 1 ? "claim is" : "claims are"} due
            </span>
            <span>
              <strong>{some.length}</strong> marked, {fee} billed
            </span>
          </Foot>
        </>
      )}
    </div>
  );
}
