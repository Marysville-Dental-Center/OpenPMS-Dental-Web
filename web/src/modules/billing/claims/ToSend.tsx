// SPDX-License-Identifier: AGPL-3.0-or-later
// The view "Waiting to Send": filters, the list, what goes with Send, and what became of the last week.

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useOpenPaper } from "../../../app/paper";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import type { Key } from "../../../ui/grid/select";
import { Status } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { PickManyField } from "../../../ui/PickField";
import styles from "../Billing.module.css";
import { clinicsAtFirst, type Words } from "../lists";
import { Find, Foot, useGo, wordsFor } from "../parts";
import { firstQuestion, weekOf } from "./history";
import { ReportFile } from "./ReportFile";
import { importOff } from "./report";
import { WeekSums } from "./Sent";
import { useCarrierLabels } from "./useCarrierLabels";
import { useChecks } from "./useChecks";
import { usePrinting } from "./usePrinting";
import { useSending } from "./useSending";
import { versionOfClaim } from "./version";
import { WaitingList } from "./WaitingList";
import {
  type Claim,
  chosenOf,
  claimName,
  countByClinic,
  countStates,
  countToSend,
  type Filter,
  nextUnsent,
  shownOf,
} from "./waiting";

const nobody: ReadonlySet<Key> = new Set();
const noDefault = "No default claim form is set. Set one in Setup > Family / Insurance > Claim Forms.";
const sentByProgram = "The claims are sent in the Windows app. They can be looked at and corrected here.";

export function ToSend({
  claims,
  words,
  isCanada,
  head,
  reread,
}: {
  claims: readonly Claim[];
  words: Words;
  isCanada: boolean;
  /** The title row of the page, with these buttons. */
  head: (actions: ReactNode) => ReactNode;
  reread: () => Promise<readonly Claim[] | undefined>;
}) {
  const today = useToday();
  const go = useGo();
  const { open } = useSidePanel();
  const { missing } = useRights();
  // FormClaimsSend:178: at the headquarters the claims without a clinic.
  const [filter, setFilter] = useState<Filter>(() => ({ clinics: [...clinicsAtFirst(words, "Unassigned")] }));
  const [marked, setMarked] = useState(nobody);
  const shown = useMemo(() => shownOf(claims, filter, words), [claims, filter, words]);
  const clock = useMemo(() => ({ today }), [today]);
  const { checks, checkedAt, isChecking, validate } = useChecks();

  // Where the practice wants it, everything is checked once when the page opens.
  const isChecked = useRef(!words.isOn("ClaimsSendWindowValidatesOnLoad"));
  useEffect(() => {
    if (isChecked.current) return;
    isChecked.current = true;
    void validate(claims);
  }, [claims, validate]);

  const latest = useRef(reread);
  latest.current = reread;
  const readAgain = useCallback(() => latest.current(), []);
  const onSent = useCallback((nums: readonly number[]) => {
    setMarked((before) => new Set([...before].filter((key) => !nums.includes(Number(key)))));
  }, []);
  const { doing, wrong, setWrong, send } = useSending({
    hasClinics: words.hasClinics,
    checks,
    reread: readAgain,
    validate,
    onSent,
  });
  const { isLooking, print, preview } = usePrinting({ reread: readAgain, onPrinted: onSent, setWrong });
  const { remove, settle } = useRowSaves(setWrong);
  const labels = useCarrierLabels();
  const openPaper = useOpenPaper();
  /** The practice's default claim form, to be filled in by hand (FormClaimsSend:toolBarButBlank_Click). */
  const printBlank = () => {
    const ClaimForm = Number(words.pref("DefaultClaimForm"));
    if (!(ClaimForm > 0)) return setWrong(noDefault);
    openPaper({
      paper: { ClaimForm, Blank: true },
      title: "Blank claim form",
      log: [{ Kind: "BlankClaim" }],
      note: "Only the form's own picture is on it. Of a form that is bought printed there is none, so its paper is empty.",
    });
  };

  const owner = useApi("getClaimsOwner", {}).data?.data;
  const isElsewhere = owner?.LegacyProgram ?? false;
  const nums = useMemo(() => new Set([...marked].map(Number)), [marked]);
  const chosen = chosenOf(shown, nums, "send");
  const count = countToSend(chosen, checks);
  const why = isElsewhere ? sentByProgram : count === 0 ? "No e-claim here can go now." : undefined;
  const toPrint = chosenOf(shown, nums, "print");
  const printOff = isElsewhere
    ? { why: sentByProgram }
    : isLooking
      ? { why: "The claims are being looked at." }
      : toPrint.claims.length + toPrint.stopped.length === 0
        ? { why: "No claim here goes on paper. Mark those that you want to print." }
        : missing("ClaimSend");
  const toCheck = nums.size > 0 ? shown.filter(({ ClaimNum }) => nums.has(ClaimNum)) : shown;
  const check = async () => {
    const answer = await validate(toCheck);
    if (!answer.ok) setWrong(wordsFor(answer.error));
  };
  const sending = doing === "checking" ? "Checking" : doing === "sending" ? "Sending" : null;
  return (
    <>
      {labels.paper}
      {head(
        <>
          <Button
            busy={isChecking}
            onPress={() => void check()}
            why={toCheck.length === 0 ? "No claims here." : undefined}
          >
            Validate Claims
          </Button>
          <Button kind="primary" busy={doing !== null} why={why} onPress={() => void send(chosen)}>
            {sending ?? `Send ${count} ${count === 1 ? "E-Claim" : "E-Claims"}`}
          </Button>
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              { text: "Print", icon: "print", onSelect: () => void print(toPrint), ...printOff },
              {
                text: "Labels",
                icon: "print",
                onSelect: () => void labels.print(shown.filter(({ ClaimNum }) => nums.has(ClaimNum))),
                ...(nums.size === 0
                  ? { why: "Please select a claim first." }
                  : labels.isPrinting && { why: "The labels are being made." }),
              },
              { text: "Blank Form", icon: "print", onSelect: printBlank },
              "line",
              { text: "Claims held", onSelect: () => go("/insurance/held") },
              { text: "Outstanding Claims", onSelect: () => go("/reports/outstanding-insurance-claims") },
              { text: "Procs Not Billed", onSelect: () => go("/reports/procedures-not-billed-to-insurance") },
              "line",
              {
                text: "Import Report File",
                why: importOff(owner),
                onSelect: () => void open(<ReportFile words={words} />),
              },
              { text: "Refresh", onSelect: () => void reread() },
            ]}
          >
            More for Send Claims
          </MenuButton>
        </>,
      )}
      <Filters claims={claims} words={words} filter={filter} onFilter={setFilter} />
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          <span className={styles.words}>{wrong}</span>
        </Bar>
      )}
      <WaitingList
        claims={shown}
        checks={checks}
        clock={clock}
        words={words}
        marked={marked}
        onMark={setMarked}
        onPreview={(claim) => void preview(claim)}
        previewOff={isElsewhere ? { why: sentByProgram } : missing("ClaimSend")}
        onDelete={(claim) => void remove(claim)}
        onSettle={(claim, outcome) => void settle(claim, outcome)}
      />
      <Foot>
        <Sums {...countStates(shown, checks, clock)} at={checkedAt} />
        <Link to="/insurance/held">Claims held</Link>
      </Foot>
      <LastWeek isCanada={isCanada} today={today} />
    </>
  );
}

function Filters({
  claims,
  words,
  filter,
  onFilter,
}: {
  claims: readonly Claim[];
  words: Words;
  filter: Filter;
  onFilter: (filter: Filter) => void;
}) {
  const hasClinics = words.hasClinics;
  const byClinic = countByClinic(claims, filter.tracking);
  const next = nextUnsent(
    words.clinics.map(({ num }) => num),
    filter.clinics ?? [],
    byClinic,
  );
  const trackings = words.defs("ClaimCustomTracking");
  const text = (name: "carrier" | "procedure" | "provider", label: string) => (
    <Find label={label} value={filter[name] ?? ""} onChange={(value) => onFilter({ ...filter, [name]: value })} />
  );
  return (
    <div className={styles.filters}>
      {hasClinics && (
        <>
          <PickManyField
            label="Clinics"
            things="clinics"
            none="All clinics"
            choices={words.clinicChoices.map(({ value, text }) => ({
              value,
              text: `${text} (${byClinic.get(value) ?? 0})`,
            }))}
            values={new Set(filter.clinics)}
            onChange={(clinics) => onFilter({ ...filter, clinics: [...clinics] })}
          />
          <Button
            onPress={() => next !== undefined && onFilter({ ...filter, clinics: [next] })}
            why={next === undefined ? "No other clinic has claims that wait." : undefined}
          >
            Next Unsent
          </Button>
        </>
      )}
      {trackings.length > 0 && (
        <MenuButton
          entries={[
            {
              text: "All",
              isChecked: !filter.tracking,
              onSelect: () => onFilter({ ...filter, tracking: undefined }),
            },
            ...trackings.map(({ num, name }) => ({
              text: name,
              isChecked: filter.tracking === num,
              onSelect: () => onFilter({ ...filter, tracking: num }),
            })),
          ]}
        >
          {`Custom tracking: ${filter.tracking ? words.def(filter.tracking) : "all"}`}
        </MenuButton>
      )}
      {text("carrier", "Carrier")}
      {text("procedure", "Procedure")}
      {text("provider", "Provider")}
    </div>
  );
}

function Sums({
  ready,
  paper,
  missing,
  warning,
  unchecked,
  open,
  at,
}: ReturnType<typeof countStates> & { at: number | null }) {
  const time = at && new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return (
    <>
      <span>
        <strong>{ready}</strong> ready{paper > 0 && `, ${paper} of them on paper`}
      </span>
      {missing > 0 && (
        <span>
          <strong>{missing}</strong> with missing info
        </span>
      )}
      {warning > 0 && (
        <span>
          <strong>{warning}</strong> with a warning
        </span>
      )}
      {unchecked > 0 && <span className={styles.quiet}>{`${unchecked} checked when sent`}</span>}
      {open > 0 && <Status kind="attention">{`${open} being sent`}</Status>}
      {time && <span className={styles.quiet}>{`Checked at ${time}`}</span>}
    </>
  );
}

/** What became of the last week, in one line. */
function LastWeek({ isCanada, today }: { isCanada: boolean; today: string }) {
  const answer = useApi("getClaimHistory", { Query: firstQuestion(today, isCanada) });
  const items = answer.data?.data.Items;
  if (!items) return null;
  return (
    <Foot>
      <strong>History, last 7 days</strong>
      <WeekSums week={weekOf(items)} />
      <Link to="/insurance/claims?view=history">Open History</Link>
    </Foot>
  );
}

const screens = [{ name: "getClaimsToSend" as const, inputs: {} }];

/** Delete, and what became of a claim of which nobody knows whether it went. */
function useRowSaves(setWrong: (wrong: string | null) => void) {
  const ask = useAsk();
  const tell = useTell();
  const { save: deleteClaim } = useSave("deleteClaimWithProcedures");
  const { save: settleSend } = useSave("settleLegacyClaimSend");
  const saveAsking = useSaveAsking();
  const finish = (answer: { ok: true } | { ok: false; error: unknown }, text: string) => {
    if (answer.ok) tell({ kind: "done", text });
    else setWrong(wordsFor(answer.error));
  };
  const remove = async (claim: Claim) => {
    const { ClaimNum } = claim;
    try {
      const etag = await versionOfClaim(ClaimNum);
      const isSure = await ask({ title: "Delete this claim?", text: claimName(claim), yes: "Delete", isDanger: true });
      if (isSure) finish(await deleteClaim({ Path: { ClaimNum } }, { etag, screens }), "The claim is deleted.");
    } catch (error) {
      setWrong(wordsFor(error));
    }
  };
  const settle = async (claim: Claim, Outcome: "Sent" | "NotSent") => {
    const LegacySendNum = claim.LegacySend?.LegacySendNum;
    if (LegacySendNum === undefined) return;
    const isSure =
      Outcome === "Sent" ||
      (await ask({
        title: "Did it not go out?",
        text: `${claimName(claim)}. Say so only when the payer or the clearinghouse told you that it does not have the claim. Then it can be sent again.`,
        yes: "It did not go out",
        no: "Leave it as it is",
        isDanger: true,
      }));
    if (!isSure) return;
    const Body = { Outcome, ClaimNums: [claim.ClaimNum] };
    // A claim that went may be received at once, and then it is asked what becomes of those of the next insurance.
    const { saved, answers } = await saveAsking<"settleLegacyClaimSend", string>((Answers) =>
      settleSend(
        { Path: { LegacySendNum }, Body: { ...Body, ...(Object.keys(Answers).length > 0 && { Answers }) } },
        { screens },
      ),
    );
    if (!saved.ok && isCancelled(saved.error)) return;
    // The server sends and prints none of them here: they wait in this list, and somebody has to go on with them.
    const toDo = { Send: "sent", Print: "printed" }[answers.next_insurance_claims ?? ""];
    const next = toDo ? ` The claims of the next insurance wait here to be ${toDo}.` : "";
    finish(saved, Outcome === "Sent" ? `The claim is marked as sent.${next}` : "The claim can be sent again.");
  };
  return { remove, settle };
}
