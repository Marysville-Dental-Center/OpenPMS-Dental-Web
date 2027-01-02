// SPDX-License-Identifier: AGPL-3.0-or-later
// Claims that were paid short: a person looks at each, and enters what is missing in the claim, or says that it is right as it is.
import { useMemo, useState } from "react";
import { useInPractice } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { narrow, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { MenuEntries } from "../../../ui/Menu";
import { showMoney, toCents } from "../../../ui/money";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { useGo, wordsFor } from "../parts";
import { kindText, notInEras, type Short, type ShortClaim, settledText, settleQuestion } from "./short";

const rowKey = ({ ClaimNum }: ShortClaim) => ClaimNum;

export function ShortClaims({
  words,
  short,
  isOld,
  reread,
}: {
  words: Words;
  short: Short;
  isOld: boolean;
  reread: () => Promise<void>;
}) {
  const go = useGo();
  const ask = useAsk();
  const tell = useTell();
  const today = useToday();
  const inPractice = useInPractice();
  const { missing } = useRights();
  const { save, isSaving } = useSave("updateEtransNote");
  const [wrong, setWrong] = useState<string | null>(null);
  const [withSettled, setWithSettled] = useState(false);
  const isNarrow = useMedia(narrow);
  const rows = useMemo(
    () => (withSettled ? short.claims : short.claims.filter(({ Settled }) => !Settled)),
    [short, withSettled],
  );
  const settle = async (claim: ShortClaim) => {
    const isBack = claim.Settled !== null;
    const isSure =
      isBack ||
      (await ask({
        title: "Is this claim right as it is?",
        text: settleQuestion(claim),
        yes: "It is right",
        isCareful: true,
      }));
    if (!isSure) return;
    const { EtransNum, ClaimNum, Missing } = claim;
    const ClaimsSettled = [{ ClaimNum, Missing: isBack ? null : Missing }];
    const saved = await save({ Path: { EtransNum }, Body: { ClaimsSettled } });
    setWrong(saved.ok ? null : wordsFor(saved.error));
    if (saved.ok) tell({ kind: "done", text: isBack ? "The claim is counted again." : "The claim is settled." });
    await reread();
  };
  const columns = useMemo((): readonly Column<ShortClaim>[] => {
    const amount = (id: string, head: string, of: (claim: ShortClaim) => number): Column<ShortClaim> => ({
      id,
      head,
      width: 84,
      align: "right",
      text: (claim) => showMoney(toCents(of(claim))),
      sortBy: (claim) => toCents(of(claim)),
    });
    return [
      {
        id: "patient",
        head: "Patient Name",
        width: 130,
        grow: 1,
        isFixed: true,
        text: ({ PatName }) => PatName,
        look: () => ({ isBold: true }),
      },
      {
        id: "date",
        head: "Date of Service",
        width: 100,
        text: ({ DateService }) => shortDate(DateService),
        sortBy: ({ DateService }) => DateService,
      },
      {
        id: "carrier",
        head: "Carrier Name",
        width: 130,
        grow: 1,
        ...(isNarrow && { isExtra: true }),
        text: (one) => one.PayerName,
      },
      amount("pays", "ERAs pay", ({ ErasPay }) => ErasPay),
      amount("entered", "Entered", ({ Entered }) => Entered),
      amount("missing", "Missing", ({ Missing }) => Missing),
      {
        id: "how",
        head: "How",
        width: 190,
        grow: 1,
        text: ({ Kind, Settled }) =>
          Settled
            ? settledText(Settled, words.user(Settled.UserNum), inPractice(Settled.DateTime).day)
            : kindText[Kind],
      },
    ];
  }, [words, isNarrow, inPractice]);
  const open = ({ ClaimNum }: ShortClaim) => go(`/claims/${ClaimNum}`);
  const menu = ([claim]: readonly ShortClaim[]): MenuEntries =>
    claim
      ? [
          { text: "Edit Claim", icon: "open", keys: "Enter", onSelect: () => open(claim), ...missing("ClaimView") },
          ...claim.EtransNums.toReversed().map((number, at) => ({
            text: at === 0 ? "Open the ERA" : `Open the ERA before it${at > 1 ? `, ${at}` : ""}`,
            onSelect: () => go(`/insurance/eras?era=${number}`),
          })),
          "line",
          {
            text: claim.Settled ? "Count it again" : "Right as it is",
            onSelect: () => void settle(claim),
            ...missing("InsPayCreate", { day: today }),
          },
        ]
      : [];
  return (
    <>
      <Bar kind="info">{notInEras}</Bar>
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {short.sums.SettledClaims > 0 && (
        <CheckField label="Show those that somebody settled" checked={withSettled} onChange={setWithSettled} />
      )}
      <div className={styles.list} aria-busy={isOld}>
        <Grid
          label="Claims paid short"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          selection="one"
          onOpen={(claim) => (missing("ClaimView").needs ? undefined : open(claim))}
          menu={menu}
          actions={([claim]) =>
            claim && (
              <Button busy={isSaving} onPress={() => void settle(claim)} {...missing("InsPayCreate", { day: today })}>
                {claim.Settled ? "Count it again" : "Right as it is"}
              </Button>
            )
          }
          empty="No claim has less than its ERAs pay in these days."
        />
      </div>
    </>
  );
}
