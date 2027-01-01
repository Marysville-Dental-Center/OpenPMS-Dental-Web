// SPDX-License-Identifier: AGPL-3.0-or-later
// The claims that wait to be sent, each with what it lacks.
import { useMemo } from "react";
import { useRights } from "../../../app/rights";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import type { Blocked } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { type MarkKind, Status } from "../../../ui/Mark";
import type { MenuEntries } from "../../../ui/Menu";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { useGo, useGoToAccount } from "../parts";
import {
  type Checks,
  type Claim,
  type Clock,
  factsOf,
  factsText,
  isPaper,
  medTypeText,
  ordinalText,
  type RowState,
} from "./waiting";

const kinds: Record<RowState, MarkKind> = {
  open: "attention",
  paper: "good",
  unchecked: "plain",
  missing: "danger",
  warning: "attention",
  ready: "good",
};
const claimKey = ({ ClaimNum }: Claim) => ClaimNum;

export function WaitingList({
  claims,
  checks,
  clock,
  words,
  marked,
  onMark,
  onPreview,
  previewOff,
  onDelete,
  onSettle,
}: {
  claims: readonly Claim[];
  checks: Checks;
  clock: Clock;
  words: Words;
  marked: ReadonlySet<Key>;
  onMark: (marked: ReadonlySet<Key>) => void;
  onPreview: (claim: Claim) => void;
  previewOff: Blocked;
  onDelete: (claim: Claim) => void;
  /** Of a claim of which nobody knows whether it went. */
  onSettle: (claim: Claim, outcome: "Sent" | "NotSent") => void;
}) {
  const go = useGo();
  const goToAccount = useGoToAccount();
  const { missing } = useRights();
  // On a small screen what a claim lacks goes before how it is sent. The other columns are in the menu of a head.
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const columns = useMemo((): readonly Column<Claim>[] => {
    const less = isNarrow && { isExtra: true };
    const least = isUpright && { isExtra: true };
    const facts = (claim: Claim) => factsOf(claim, checks, clock);
    // Where the column with the clearinghouse is away, this one says that a claim goes on paper.
    const textOf = (claim: Claim) => factsText(facts(claim)) + (isNarrow && isPaper(claim) ? ", on paper" : "");
    return [
      {
        id: "patient",
        head: "Patient Name",
        width: 120,
        grow: 1,
        isFixed: true,
        text: (claim) => claim.PatName,
        look: () => ({ isBold: true }),
      },
      {
        id: "date",
        head: "DateService",
        width: 82,
        text: (claim) => shortDate(claim.DateService),
        sortBy: (claim) => claim.DateService,
      },
      { id: "carrier", head: "Carrier Name", width: 130, grow: 1, text: (claim) => claim.CarrierName },
      ...(words.clinics.length > 0
        ? [{ id: "clinic", head: "Clinic", width: 80, text: (claim: Claim) => words.clinic(claim.ClinicNum) }]
        : []),
      { id: "ordinal", head: "Ordinal", width: 56, ...least, text: (claim) => ordinalText(claim.Ordinal) },
      { id: "provider", head: "Provider", width: 76, ...least, text: (claim) => words.provider(claim.ProvTreat) },
      { id: "type", head: "M/D", width: 40, ...less, text: (claim) => medTypeText(claim.MedType) },
      {
        id: "clearinghouse",
        head: "Clearinghouse",
        width: 146,
        ...less,
        text: (claim) => (isPaper(claim) ? "Paper" : words.clearinghouse(claim.ClearinghouseNum)),
      },
      { id: "codes", head: "ProcCodes", width: 96, text: (claim) => claim.ProcCodes.join(", ") },
      {
        id: "facts",
        head: "Warnings, Missing Info",
        width: 190,
        grow: 2,
        isWrapped: true,
        text: textOf,
        show: (claim) => <Status kind={kinds[facts(claim).state]}>{textOf(claim)}</Status>,
      },
    ];
  }, [checks, clock, words, isNarrow, isUpright]);
  const menu = ([claim, ...others]: readonly Claim[]): MenuEntries => {
    if (!claim || others.length > 0) return [];
    return [
      { text: "Edit Claim", icon: "open", keys: "Enter", onSelect: () => go(`/claims/${claim.ClaimNum}`) },
      {
        text: "Go to Account",
        icon: "account",
        onSelect: () => goToAccount(claim.PatNum),
        ...missing("AccountModule"),
      },
      { text: "Preview", icon: "print", onSelect: () => onPreview(claim), ...previewOff },
      ...(claim.LegacySend?.State === "Unknown"
        ? ([
            "line",
            { text: "It went out", onSelect: () => onSettle(claim, "Sent") },
            { text: "It did not go out", onSelect: () => onSettle(claim, "NotSent") },
          ] as const)
        : []),
      "line",
      {
        text: "Delete claim",
        icon: "delete",
        isDanger: true,
        onSelect: () => onDelete(claim),
        ...missing("ClaimDelete"),
      },
    ];
  };
  return (
    <div className={styles.list}>
      <Grid
        label="Claims waiting to be sent"
        rows={claims}
        columns={columns}
        rowKey={claimKey}
        selection="many"
        hasChecks
        startsCompact
        selected={marked}
        onSelect={onMark}
        onOpen={(claim) => go(`/claims/${claim.ClaimNum}`)}
        menu={menu}
        empty="No claims wait to be sent."
      />
    </div>
  );
}
