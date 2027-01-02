// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Procedure (FormProcEdit in the Windows app): what staff change daily first, then what goes out on bills, then what is seldom needed. Nothing
// is saved before Save, and then in one request. The note is only shown: notes are written in the progress notes.
import { type ReactNode, useCallback, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { maybeOwnText } from "../../../app/ownSave";
import { useUnsaved } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { troubleOf } from "../../../app/problems";
import { useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { type OwnSave, ownSaveOf, questionOf, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, TextField } from "../../../ui/Field";
import { Status } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { showMoney, toCents } from "../../../ui/money";
import { Panel, Section } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import type { Step } from "../automations/steps";
import { useAutomations } from "../automations/useAutomations";
import { completeIsOff } from "../enter/useEntering";
import { type Lists, useChartLists } from "../lists";
import { dateAndTime, dayOf, groupCode } from "../rows";
import { useChartSaves } from "../saves";
import { AddEstimate, LinkAdjustment } from "./Adding";
import { AttachmentsPart } from "./AttachmentsPart";
import { CanadaPart, type LabFees, labFeesOf } from "./CanadaPart";
import { closingOf, dayForRights, isOnClaim, type Part, whyNotAnyway } from "./closing";
import { bodyOf, changesOf, clashesOf, dayToComplete, type Edit, type Values } from "./editing";
import { amountsOf, noBillOf, rankOf, statusOf } from "./estimates";
import {
  BillingPart,
  CodeField,
  FeePart,
  MedicalPart,
  type PartProps,
  PlacePart,
  placeFault,
  placeOfNumber,
  WhoPart,
} from "./FieldParts";
import styles from "./Procedure.module.css";
import { scheduledFee, useEstimates } from "./useAmounts";

/** `PatientSiteNum` comes with the server after 1.0.0; the type goes when the specification has it. */
type Data = Schemas["ProcedureEditData"] & { PatientSiteNum?: number | null };
type ProcStat = Schemas["ProcStat"];

const title = "Edit Procedure";

export function ProcedurePanel({ ProcNum, onClose }: { ProcNum: number; onClose: () => void }) {
  const { data, error, refetch } = useApi("getProcedureEditData", { Path: { ProcNum } });
  const { lists, error: listsError, refetch: readLists } = useChartLists();
  const { lists: more } = useLists("Carriers", "Sites");
  const fault = error ?? listsError;
  if (data && lists)
    return (
      <Editor
        data={data.data}
        lists={lists}
        carriers={more?.Carriers ?? []}
        sites={more?.Sites ?? []}
        readAgain={async () => (await refetch()).data?.data}
        onClose={onClose}
      />
    );
  return (
    <Panel title={title} onClose={onClose}>
      {fault ? (
        <Failed
          {...troubleOf(fault)}
          onRetry={() => {
            void refetch();
            readLists();
          }}
        />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

const statusWords: Readonly<Record<ProcStat, string>> = {
  TP: "Treatment Planned",
  C: "Complete",
  EC: "Existing-Current Prov",
  EO: "Existing-Other Prov",
  R: "Referred Out",
  Cn: "Condition",
  TPi: "Treatment Planned Inactive",
  D: "Invalidated",
};

/** Those that one can choose, and the one that it has. */
function statusesFor(own: ProcStat | null | undefined, lists: Lists, isInProcess: boolean) {
  const all: readonly ProcStat[] = lists.isOn("EasyHideClinical") ? ["TP", "C"] : ["TP", "C", "EC", "EO", "R", "Cn"];
  return (own && !all.includes(own) ? [...all, own] : all).map((value) => ({
    value,
    text: value === "C" && isInProcess ? "Complete (In Process)" : statusWords[value],
  }));
}

function Editor({
  data,
  lists,
  carriers,
  sites,
  readAgain,
  onClose: leave,
}: {
  data: Data;
  lists: Lists;
  carriers: readonly { CarrierNum: number; CarrierName: string }[];
  sites: readonly { SiteNum: number; Description: string }[];
  readAgain: () => Promise<Data | undefined>;
  onClose: () => void;
}) {
  const isOver = useRef(false);
  /** Once: a save closes it, and what lies below it stays open. */
  const onClose = useCallback(() => {
    if (!isOver.current) leave();
    isOver.current = true;
  }, [leave]);
  const { Procedure: procedure, ProcNum, PatNum, ClaimProcs, Claims, OrthoProcLink } = data;
  const { ETag } = procedure;
  const today = useToday();
  const rights = useRights();
  const ask = useAsk();
  const tell = useTell();
  const saveAsking = useSaveAsking();
  const openPanel = useOpenPanel();
  const { screens, refused, done } = useChartSaves();
  const automations = useAutomations(PatNum);
  const saving = useSave("saveProcedure");
  const deleting = useSave("deleteProcedure");
  const invalidating = useSave("invalidateProcedure");

  const [edited, setEdited] = useState<Values>({});
  const [isFeeTyped, setFeeTyped] = useState(false);
  const [noBill, setNoBill] = useState<boolean | null>(null);
  const [labFees, setLabFees] = useState<LabFees | null>(null);
  const [isAnyway, setAnyway] = useState(false);
  const [faults, setFaults] = useState<Readonly<Record<string, string>>>({});
  const [isFeeAsked, setFeeAsked] = useState(false);
  const [isRunning, setRunning] = useState(false);
  /** As it was when somebody began to change it. A save goes by this, so that the API refuses it when a colleague was faster. */
  const [begun, setBegun] = useState<Data | null>(null);
  /** After such a refusal: what both have changed. `null`: there was none. */
  const [clashes, setClashes] = useState<readonly string[] | null>(null);
  /** No answer came to a save of one's own: a change may be that one. */
  const [ownSave, setOwnSave] = useState<OwnSave>(null);

  const from = begun ?? data;
  const before = from.Procedure as Values;
  const stored = procedure as Values;
  const changes = changesOf(before, edited);
  const values: Values = { ...stored, ...changes };
  const edit: Edit = { changes, isFeeTyped, noBill, labFees };
  const isUnsaved = bodyOf(edit, from.ClaimProcs) !== null;
  // All of it was taken back: what a colleague has stored since shows, and counts.
  if (begun && !isUnsaved) {
    setBegun(null);
    setEdited({});
    setClashes(null);
    setOwnSave(null);
  }
  useUnsaved(isUnsaved);
  const code = lists.code(values.CodeNum);
  const isCanada = lists.pref("LanguageAndRegion").endsWith("CA");
  const status = values.ProcStatus;
  const closed = closingOf({
    procedure,
    status,
    estimates: ClaimProcs,
    isOrtho: OrthoProcLink !== null,
    isAnyway,
    discountType: Number(lists.pref("TreatPlanDiscountAdjustmentType")),
    rights,
    today,
  });
  const estimates = useEstimates(PatNum, ProcNum, { changes, noBill, stored: ClaimProcs });
  const day = dayForRights(procedure);
  const isClaimed = isOnClaim(ClaimProcs, { withPreauth: true });
  const isOnSentKind = isOnClaim(ClaimProcs, { withPreauth: false });
  const isFeeHidden = !rights.isKnown || !rights.may("ProcEditShowFee");
  const fault = placeFault(values, code) ?? Object.values(faults)[0] ?? (code ? null : "The code is gone.");

  const onEdit = (change: Values) => {
    setBegun(from);
    setEdited((before) => ({ ...before, ...change }));
  };
  const onFault = (field: string, words: string | null) =>
    setFaults(({ [field]: _, ...others }) => (words ? { ...others, [field]: words } : others));

  /** The practice's fee for it as it is now. Without an answer nothing changes. */
  const withScheduledFee = async (change: Values) => {
    setFeeAsked(true);
    try {
      const ProcFee = await scheduledFee(PatNum, ProcNum, { ...changes, ...change });
      onEdit({ ...change, ...(ProcFee !== null && { ProcFee }) });
      setFeeTyped(false);
    } catch (error) {
      const { title: what, text } = troubleOf(error);
      tell({ kind: "danger", text: `The fee can't be read, so nothing was changed. ${what}. ${text}` });
    } finally {
      setFeeAsked(false);
    }
  };

  // ---- Complete -----------------------------------------------------------------------------------------------------------------------

  const appointment = {
    AptNum: procedure.AptNum ?? 0,
    AptDateTime: data.AptDateTime ?? null,
    IsAptGone: Boolean(data.IsAptGone),
  };
  const completing = dayToComplete(appointment, today);
  const whyNotComplete = !lists.isOn("AllowSettingProcsComplete")
    ? completeIsOff
    : "why" in completing
      ? completing.why
      : blockedText(rights.missing("ProcComplCreate", { day: completing.day }));

  const chooseStatus = async (next: ProcStat) => {
    if (next === status) return;
    if (next === "C") {
      if (whyNotComplete || "why" in completing) {
        tell({ kind: "warning", text: whyNotComplete ?? "" });
        return;
      }
      onEdit({ ProcStatus: next, ProcDate: completing.day });
    } else if (next === "TP" && !values.ProcFee) await withScheduledFee({ ProcStatus: next });
    else onEdit({ ProcStatus: next });
  };

  // ---- Saves --------------------------------------------------------------------------------------------------------------------------

  const send = async (now: Edit, isLocked = false): Promise<boolean> => {
    // newest: `from` is what one began with
    const etag = from.Procedure.ETag;
    const body = bodyOf(now, from.ClaimProcs, isLocked);
    if (body) {
      const { saved, answers } = await saveAsking<"saveProcedure">((Answers) =>
        saving.save({ Path: { ProcNum }, Body: { ...body, Answers } }, { etag, screens: screens() }),
      );
      if (!saved.ok) {
        setOwnSave(ownSaveOf(saved.error));
        if (questionOf(saved.error)?.code === "auto_code" && answers.auto_code === "No")
          tell({
            kind: "warning",
            text: "Nothing was saved: the practice wants the recommended code. Take it, or change tooth or surfaces.",
          });
        else refused(title, saved.error);
        if (saved.error instanceof ApiError && saved.error.status === 412) {
          const fresh = await readAgain();
          // From here on one has seen it: the next save goes by what stands there now.
          if (fresh) {
            setClashes(clashesOf(before, fresh.Procedure as Values, now.changes));
            setBegun(fresh);
            setEdited(now.changes);
          }
        }
        return false;
      }
      done("Procedure saved.");
      const ProcCode = lists.code(saved.data.CodeNum ?? values.CodeNum)?.ProcCode;
      const steps: readonly Step[] = [
        ...(now.noBill && noBillOf(ClaimProcs) !== true ? [{ Trigger: "DoNotBillInsuranceCheck" as const }] : []),
        ...(now.changes.ProcStatus === "C" && ProcCode
          ? [{ Trigger: "ProcedureComplete" as const, ProcCodes: [ProcCode], ProcNums: [ProcNum] }]
          : []),
      ];
      // What it says stands over this panel, so that stays until then.
      setRunning(true);
      await automations.run(steps, onClose);
      setRunning(false);
    }
    onClose();
    return true;
  };
  const say = (words: string) => tell({ kind: "warning", text: `Nothing was saved. ${words}` });
  const save = async (isLocked = false) => {
    if (fault) {
      say(fault);
      return false;
    }
    return send(edit, isLocked);
  };
  const setComplete = async () => {
    if ("why" in completing) return;
    if (fault) return say(fault);
    if (
      completing.isAptGone &&
      !(await ask({
        title: "Set Complete",
        text: "Appointment has been deleted by another user. Continue with setting this procedure complete?",
        yes: "Set Complete",
      }))
    )
      return;
    const change: Values = {
      ...edited,
      ProcStatus: "C",
      ProcDate: completing.day,
      PlaceService: placeOfNumber(lists.pref("DefaultProcedurePlaceService")),
      // An earlier server fills it in by itself, or leaves it as it is.
      ...(data.PatientSiteNum !== undefined && { SiteNum: data.PatientSiteNum }),
      ...(completing.isAptGone && { AptNum: null }),
    };
    await send({ ...edit, changes: changesOf(before, change) });
  };
  const lock = async () => {
    const isYes = await ask({
      title: "Lock this procedure?",
      text: "It is saved as it stands here. After that it can only be made invalid, and never be unlocked.",
      yes: "Lock",
    });
    if (isYes) await save(true);
  };
  const end = async (what: "Delete" | "Invalidate") => {
    const isYes = await ask({
      title: what === "Delete" ? "Delete Procedure?" : "Invalidate this procedure?",
      text: [code?.Descript, shortDate(dayOf(procedure.ProcDate))].filter(Boolean).join(", "),
      yes: what,
      isDanger: true,
    });
    if (!isYes) return;
    const saved = await (what === "Delete" ? deleting : invalidating).save(
      { Path: { ProcNum } },
      { etag: ETag, screens: screens() },
    );
    if (!saved.ok) return refused(what, saved.error);
    done(what === "Delete" ? "Procedure deleted." : "The procedure is invalid now.");
    onClose();
  };

  // ---- What is closed -----------------------------------------------------------------------------------------------------------------

  const isLocked = Boolean(procedure.IsLocked);
  const entered = dayOf(procedure.DateEntryC);
  const isGone = procedure.ProcStatus === "D";
  const isDone = procedure.ProcStatus === "C";
  const isExisting = procedure.ProcStatus === "EC" || procedure.ProcStatus === "EO";
  const about = { ...(day && { day }) };
  const whyNotDelete = isOnSentKind
    ? "It is on a claim. First it is taken off there."
    : isDone
      ? (blockedText(rights.missing("ProcCompleteStatusEdit", about)) ??
        blockedText(rights.missing("ProcCompleteEdit", about)))
      : blockedText(rights.missing(isExisting ? "ProcExistingEdit" : "ProcDelete", about));
  const whyNotInvalidate = isClaimed
    ? "This procedure is attached to a claim and cannot be invalidated without first deleting the claim."
    : blockedText(rights.missing(isExisting ? "ProcExistingEdit" : "ProcCompleteStatusEdit", about));
  const whyNotEstimate =
    closed("insurance") ??
    (procedure.ProcNumLab
      ? "Estimates cannot be added directly to labs. They are made when those of the parent procedure are calculated."
      : (blockedText(rights.missing("InsWriteOffEdit", { ...(entered && { day: entered }) })) ??
        // It is made from the amount.
        (faults.Amount ? "Please enter a valid amount." : undefined)));
  // As the window asks it: for the adjustment of any day first, and for that of one's choice with its day.
  const whyNotLink = blockedText(rights.missing("AdjustmentEdit")) ?? blockedText(rights.missing("ProcCompleteAddAdj"));
  const parts: readonly Part[] = ["code", "date", "fee", "status", "provider", "diagnosis", "claimNote"];
  const reasons = isClaimed && !isAnyway ? [] : [...new Set(parts.flatMap((part) => closed(part) ?? []))];
  const isChangedMeanwhile = isUnsaved && from.Procedure.ETag !== ETag;
  const both = isChangedMeanwhile ? clashesOf(before, stored, changes) : (clashes ?? []);

  if (code?.ProcCode === groupCode)
    return (
      <Panel title={title} onClose={onClose}>
        <p>This is a group note. It is changed in the Chart's progress notes.</p>
      </Panel>
    );

  const props: PartProps = { values, code, lists, closed, onEdit, onFault };
  const box = noBill ?? noBillOf(ClaimProcs);
  return (
    <Panel
      title={title}
      about={[code?.ProcCode, code?.LaymanTerm || code?.Descript].filter(Boolean).join(" · ")}
      onClose={onClose}
      {...(!isGone && !isLocked && { onSave: () => save() })}
      isSaving={saving.isSaving || isRunning}
      isUnsaved={isUnsaved}
      message={
        isUnsaved &&
        (isChangedMeanwhile || clashes) && (
          <Bar kind="warning">
            {ownSave
              ? `${maybeOwnText("This procedure")} What you see is the new state with your changes over it.`
              : "Somebody else has changed this procedure meanwhile. What you see is the new state with your changes over it: look at it before you save."}
            {both.length > 0 &&
              !ownSave &&
              ` You both changed ${both.join(", ")}: yours stands here, and saved it takes the place of theirs.`}
          </Bar>
        )
      }
      buttons={
        <>
          {!isGone && !isLocked && !isDone && (
            <Button
              busy={saving.isSaving}
              onPress={() => void setComplete()}
              {...((closed("status") ?? whyNotComplete) && { why: closed("status") ?? whyNotComplete })}
            >
              Set Complete
            </Button>
          )}
          {!isGone && (
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                ...(isDone && !isLocked && lists.isOn("ProcLockingIsAllowed")
                  ? [{ text: "Lock", onSelect: () => void lock() }]
                  : []),
                isLocked
                  ? {
                      text: "Invalidate",
                      isDanger: true,
                      onSelect: () => void end("Invalidate"),
                      ...(whyNotInvalidate && { why: whyNotInvalidate }),
                    }
                  : {
                      text: "Delete",
                      isDanger: true,
                      onSelect: () => void end("Delete"),
                      ...(whyNotDelete && { why: whyNotDelete }),
                    },
              ]}
            >
              More for this procedure
            </MenuButton>
          )}
        </>
      }
    >
      <div className={styles.whole}>
        {automations.dialog}
        <div className={styles.marks}>
          <Status kind={isDone ? "good" : isGone ? "danger" : "plain"}>
            {statusWords[procedure.ProcStatus ?? "TP"]}
          </Status>
          {isClaimed && <Status kind="accent">{isOnSentKind ? "On a claim" : "On a preauthorization"}</Status>}
          {isLocked && <Status kind="attention">Locked</Status>}
          {OrthoProcLink && <Status kind="accent">Ortho case</Status>}
          {data.MultiVisit?.IsInProcess && <Status kind="attention">In Process</Status>}
        </div>
        {isClaimed && !isAnyway && !isLocked && !isGone && (
          <Bar
            kind="warning"
            actions={
              <Button
                onPress={() => setAnyway(true)}
                {...(whyNotAnyway(Claims, rights) && { why: whyNotAnyway(Claims, rights) })}
              >
                Edit Anyway
              </Button>
            }
          >
            This procedure is attached to a claim, so certain fields should not be edited.
          </Bar>
        )}
        {reasons.length > 0 && <Bar kind="info">{`Some of it can't be changed. ${reasons.join(" ")}`}</Bar>}

        <Section title="Procedure">
          <Fields>
            <CodeField {...props} isBusy={isFeeAsked} onCode={(CodeNum) => void withScheduledFee({ CodeNum })} />
            <PlacePart {...props} />
            <ChoiceField
              label="Procedure Status"
              value={status ?? "TP"}
              choices={statusesFor(status, lists, Boolean(data.MultiVisit?.IsInProcess))}
              readOnly={closed("status") !== undefined}
              onChange={(next) => void chooseStatus(next)}
            />
            <DateField
              label="Date"
              value={dayOf(values.ProcDate)}
              readOnly={closed("date") !== undefined}
              onChange={(ProcDate, words) => {
                const none = ProcDate || status === "EO" ? null : "Please enter a date first.";
                onFault("Date", words ?? none);
                if (!words) onEdit({ ProcDate });
              }}
            />
            <DateField
              label="Date TP"
              value={dayOf(values.DateTP)}
              readOnly={closed("date") !== undefined}
              onChange={(DateTP, words) => {
                onFault("Date TP", words);
                if (!words) onEdit({ DateTP });
              }}
            />
            <FeePart
              {...props}
              isFeeHidden={isFeeHidden}
              onFee={(fee) => {
                setFeeTyped(true);
                onEdit({ ProcFee: fee ?? 0 });
              }}
            />
            {!isFeeHidden && (procedure.TaxAmt ?? 0) > 0 && (
              <TextField
                label="Tax Est"
                align="right"
                value={showMoney(toCents(procedure.TaxAmt ?? 0))}
                readOnly
                onChange={() => {}}
              />
            )}
            <WhoPart {...props} />
          </Fields>
        </Section>

        <NotePart note={data.Note} lists={lists} />

        <Section
          title="Insurance"
          actions={
            <CheckField
              label="Do Not Bill to Ins"
              checked={box === true}
              readOnly={closed("insurance") !== undefined || ClaimProcs.length === 0}
              onChange={(next) => {
                setBegun(from);
                setNoBill(next);
              }}
            />
          }
        >
          {box === null && <p className={styles.quiet}>Some of them aren't billed to insurance.</p>}
          {estimates.error ? (
            <Bar kind="warning">{`The estimates for what you have changed can't be read. ${troubleOf(estimates.error).title}.`}</Bar>
          ) : (
            isUnsaved &&
            (estimates.isPreview || estimates.isWaiting) && (
              <p className={styles.quiet} role="status">
                {estimates.isWaiting
                  ? "The estimates are being worked out."
                  : "Estimates with your changes, not saved yet."}
              </p>
            )
          )}
          <Estimates rows={estimates.rows} data={data} carriers={carriers} />
          <AddEstimate data={data} changes={changes} why={whyNotEstimate} />
        </Section>

        <AttachmentsPart
          ProcNum={ProcNum}
          hasInsurance={ClaimProcs.length > 0}
          lists={lists}
          onOpen={() => void openPanel("procedure-attachments", { ProcNums: [ProcNum] }, { comesBack: true })}
        />

        <MoneyPart
          data={data}
          lists={lists}
          isPortionShown={!isFeeHidden && !isUnsaved}
          whyNotLink={whyNotLink}
          onPayment={(PayNum) => void openPanel("payment", { PayNum }, { comesBack: true })}
          whyNotAdjust={blockedText(rights.missing("ProcCompleteAddAdj", about))}
          // For the provider that stands here, as in the Windows app, also when that isn't saved yet.
          onNewAdjustment={() =>
            void openPanel(
              "adjustment",
              { PatNum, ProcNum, ...(changes.ProvNum && { ProvNum: changes.ProvNum }) },
              { comesBack: true },
            )
          }
          onAdjustment={(AdjNum) => void openPanel("adjustment", { AdjNum }, { comesBack: true })}
        />

        <Section title="Billing">
          <Fields>
            <BillingPart {...props} sites={sites.map((one) => ({ value: one.SiteNum, text: one.Description }))} />
          </Fields>
        </Section>

        {lists.isOn("ShowFeatureMedicalInsurance") && (
          <Fold title="Medical">
            <MedicalPart {...props} bodySite={data.BodySite} />
          </Fold>
        )}
        {isCanada && (
          <Fold title="Canada">
            <CanadaPart
              {...props}
              stored={data.LabProcedures}
              fees={labFees ?? labFeesOf(data.LabProcedures)}
              onFees={(fees) => {
                setBegun(from);
                const [first, second] = labFeesOf(from.LabProcedures);
                setLabFees(fees[0] === first && fees[1] === second ? null : fees);
              }}
            />
          </Fold>
        )}
        <RestPart
          data={data}
          lists={lists}
          onReferral={() => void openPanel("referrals-patient", { PatNum, ProcNum }, { comesBack: true })}
          onMaterials={() => void openPanel("supplies", { ProcNums: [ProcNum] }, { comesBack: true })}
        />
      </div>
    </Panel>
  );
}

function Fold({ title: words, children }: { title: string; children: ReactNode }) {
  return (
    <details className={styles.fold}>
      <summary>{words}</summary>
      {children}
    </details>
  );
}

/** Notes are written in the progress notes, into the group note of the visit; here one reads what the procedure has of its own. */
function NotePart({ note, lists }: { note: Data["Note"]; lists: Lists }) {
  return (
    <Section title="Notes">
      {note?.Note ? (
        <>
          <p className={styles.note}>{note.Note}</p>
          <p className={styles.quiet}>
            {[
              dateAndTime(note.EntryDateTime),
              lists.user(note.UserNum)?.UserName,
              note.IsSigned ? "signed" : "not signed",
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
        </>
      ) : (
        <p className={styles.quiet}>
          No note of its own. What was noted at the visit stands in its group note, in the progress notes.
        </p>
      )}
    </Section>
  );
}

function Estimates({
  rows,
  data,
  carriers,
}: {
  rows: readonly Schemas["ClaimProc"][];
  data: Data;
  carriers: readonly { CarrierNum: number; CarrierName: string }[];
}) {
  if (rows.length === 0) return <p className={styles.quiet}>No insurance for this procedure.</p>;
  const nameOf = ({ PlanNum }: Schemas["ClaimProc"]) => {
    const plan = data.InsPlans.find((one) => one.PlanNum === PlanNum);
    const carrier = carriers.find((one) => one.CarrierNum === plan?.CarrierNum)?.CarrierName;
    return [carrier, plan?.GroupName].filter(Boolean).join(", ") || "Insurance plan";
  };
  return (
    <ul className={styles.lines}>
      {rows.map((one, place) => (
        <li key={one.ClaimProcNum || `new ${place}`}>
          <div className={styles.head}>
            <strong>{nameOf(one)}</strong>
            <span className={styles.quiet}>
              {[rankOf(one, data), statusOf(one), one.NoBillIns && "not billed"].filter(Boolean).join(" · ")}
            </span>
          </div>
          <dl className={styles.amounts}>
            {amountsOf(one).map(([name, amount]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{amount}</dd>
              </div>
            ))}
          </dl>
          {one.EstimateNote && <span className={styles.quiet}>{one.EstimateNote}</span>}
          {one.Remarks && <span>{one.Remarks}</span>}
        </li>
      ))}
    </ul>
  );
}

function MoneyPart({
  data,
  lists,
  isPortionShown,
  whyNotLink,
  whyNotAdjust,
  onPayment,
  onAdjustment,
  onNewAdjustment,
}: {
  data: Data;
  lists: Lists;
  isPortionShown: boolean;
  whyNotLink: string | undefined;
  onPayment: (PayNum: number) => void;
  onAdjustment: (AdjNum: number) => void;
  whyNotAdjust: string | undefined;
  onNewAdjustment: () => void;
}) {
  const { Procedure: procedure, ProcNum, PatNum, PaySplits, Payments, Adjustments } = data;
  const { data: amounts } = useApi(
    "getProcedureAmounts",
    { Query: { PatNum, ProcNums: [ProcNum] } },
    { isOn: isPortionShown },
  );
  const portion = isPortionShown ? amounts?.data.Items[0]?.PatPortion : undefined;
  const isDone = procedure.ProcStatus === "C";
  return (
    <>
      <Section title="Payments">
        {portion !== undefined && (
          <dl className={styles.amounts}>
            <div>
              <dt>Patient part</dt>
              <dd>
                <strong>{showMoney(toCents(portion))}</strong>
              </dd>
            </div>
          </dl>
        )}
        {PaySplits.length === 0 && <p className={styles.quiet}>Nothing paid yet.</p>}
        {PaySplits.length > 0 && (
          <ul className={styles.lines}>
            {PaySplits.map((split) => {
              const payment = Payments.find((one) => one.PayNum === split.PayNum);
              return (
                <li key={split.SplitNum}>
                  <div className={styles.head}>
                    <Button kind="subtle" onPress={() => onPayment(split.PayNum ?? 0)}>
                      {`Payment ${shortDate(dayOf(split.DatePay))}`}
                    </Button>
                    <span>
                      <strong>{showMoney(toCents(split.SplitAmt ?? 0))}</strong>
                      {` of ${showMoney(toCents(payment?.PayAmt ?? 0))}`}
                    </span>
                  </div>
                  {payment?.PayNote && <span className={styles.quiet}>{payment.PayNote}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      <Section title="Adjustments">
        {Adjustments.length === 0 && <p className={styles.quiet}>None.</p>}
        {Adjustments.length > 0 && (
          <ul className={styles.lines}>
            {Adjustments.map((one) => (
              <li key={one.AdjNum}>
                <div className={styles.head}>
                  <Button kind="subtle" onPress={() => onAdjustment(one.AdjNum ?? 0)}>
                    {`${shortDate(dayOf(one.AdjDate))} ${lists.def(one.AdjType)?.ItemName ?? ""}`}
                  </Button>
                  <strong>{showMoney(toCents(one.AdjAmt ?? 0))}</strong>
                </div>
                {one.AdjNote && <span className={styles.quiet}>{one.AdjNote}</span>}
              </li>
            ))}
          </ul>
        )}
        {isDone && (
          <span className={styles.marks}>
            <Button kind="subtle" icon="add" onPress={onNewAdjustment} {...(whyNotAdjust && { why: whyNotAdjust })}>
              Add New Adj
            </Button>
            <LinkAdjustment data={data} lists={lists} why={whyNotLink} />
          </span>
        )}
      </Section>
    </>
  );
}

const referredWords: Readonly<Record<Schemas["ReferralToStatus"], string>> = {
  None: "",
  Declined: "Declined",
  Scheduled: "Scheduled",
  Consulted: "Consulted",
  InTreatment: "In treatment",
  Complete: "Complete",
};

/** Where it stands, and what has a panel of its own. */
function RestPart({
  data,
  lists,
  onReferral,
  onMaterials,
}: {
  data: Data;
  lists: Lists;
  onReferral: () => void;
  onMaterials: () => void;
}) {
  const { Procedure: procedure, RefAttaches, Materials } = data;
  const [referral] = RefAttaches;
  const who = lists.referral(referral?.ReferralNum);
  const completed = dayOf(procedure.DateComplete);
  const facts: readonly (readonly [string, string])[] = [
    ["Original Date Comp", completed === dayOf(procedure.ProcDate) ? "" : shortDate(completed)],
    ["Date Entry", shortDate(dayOf(procedure.DateEntryC))],
    ["User", lists.user(data.Note?.UserNum || procedure.SecUserNumEntry)?.UserName ?? ""],
    [
      "Referral",
      referral
        ? [
            [who?.LName, who?.FName].filter(Boolean).join(", "),
            dayOf(referral.DateProcComplete)
              ? `done ${shortDate(dayOf(referral.DateProcComplete))}`
              : shortDate(dayOf(referral.RefDate)),
            referredWords[referral.RefToStatus ?? "None"],
          ]
            .filter(Boolean)
            .join(" · ")
        : "None",
    ],
    ["Materials Used", Materials.Count > 0 ? [String(Materials.Count), ...Materials.ImplantLots].join(" · ") : ""],
  ];
  return (
    <Section title="More">
      <dl className={styles.amounts}>
        {facts
          .filter(([, text]) => text)
          .map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
      </dl>
      <span className={styles.marks}>
        <Button onPress={onReferral}>Referral</Button>
        {(lists.tracksStock || Materials.Count > 0) && <Button onPress={onMaterials}>Materials</Button>}
      </span>
    </Section>
  );
}
