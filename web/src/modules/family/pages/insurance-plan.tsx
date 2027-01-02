// SPDX-License-Identifier: AGPL-3.0-or-later
// One insurance plan, and the patient's coverage by it when it was opened from there.
import { useLocation, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useAutomations } from "../../../app/automations/useAutomations";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { isPrefOn } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { elsewhere, useOnlyShown } from "../../../app/otherProgram";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { addressFor } from "../../../app/places";
import { useRights } from "../../../app/rights";
import { useWhose } from "../../../app/whose";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { RadioField } from "../../../ui/Field";
import { useKeys } from "../../../ui/keys";
import { Mark } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { Empty, Failed, Loading, Nothing } from "../../../ui/States";
import { useFamily } from "../data";
import { useFamilyScreen } from "../edit/usePatientForm";
import { Adjustments } from "../insurance/Adjustments";
import { faultText } from "../insurance/FamilyPanel";
import { HistoryPanel } from "../insurance/HistoryPanel";
import { CoverageChanges } from "../insurance/PlansForFamily";
import { NotAuthorized } from "../lock";
import { AuditTrail } from "../plan/AuditTrail";
import { BenefitNotes } from "../plan/BenefitNotes";
import { BenefitsSection } from "../plan/BenefitsSection";
import { CoverageCard, NoteCard, VerifiedFields } from "../plan/CoverageCards";
import { isCovered } from "../plan/draft";
import { unfinishedText, useDeletePlan, useDropCoverage, useRemoveUnfinished } from "../plan/endings";
import { type Fresh, freshEdit, freshIn } from "../plan/fresh";
import { type Beside, besideIn, coverageIn, isFinished, type Made, madeNow, planAddress } from "../plan/opened";
import { PickPlan } from "../plan/PickPlan";
import styles from "../plan/Plan.module.css";
import {
  CarrierCard,
  FeeSchedulesCard,
  OrthoCard,
  OtherInfoCard,
  PickButton,
  PlanCard,
  SubscribersCard,
} from "../plan/PlanParts";
import { SubstCodesCard } from "../plan/SubstCodes";
import { useGoTo } from "../plan/useGoTo";
import { type PlanLists, type Read, readOf, usePlan, usePlanLists } from "../plan/usePlan";
import { useTakeBack } from "../plan/useTakeBack";
import { nameFL } from "../words";

const title = "Insurance plan";

export default function InsurancePlanPage({ number, page }: PageProps) {
  const search = useLocation({ select: (location) => location.searchStr });
  const beside = besideIn(search);
  const fresh = page === "new" ? freshIn(search) : null;
  const familyScreen = useFamilyScreen();
  // Here, as the plan may get another address with the save.
  const automations = useAutomations({ screens: familyScreen, readAgain: () => {} });
  const onBillingType = (PatNum: number) => void automations.run(PatNum, [{ Trigger: "BillingTypeSet" }]);
  if (fresh)
    return (
      <div className={styles.whole}>
        <ReadingFresh key={search} {...{ fresh, onBillingType }} />
        {automations.dialog}
      </div>
    );
  if (!number)
    return (
      <div className={styles.whole}>
        <PageHead title={title} />
        <Empty title="No plan">
          <p>A plan is opened from the insurance of a patient.</p>
        </Empty>
      </div>
    );
  return (
    <div className={styles.whole}>
      <Reading
        key={`${number} ${beside.PatPlanNum} ${beside.InsSubNum}`}
        PlanNum={number}
        beside={beside}
        onBillingType={onBillingType}
      />
      {automations.dialog}
    </div>
  );
}

interface Which {
  PlanNum: number;
  beside: Beside;
  /** The save has given the patient the billing type of the plan. */
  onBillingType: (PatNum: number) => void;
}

function Reading({ PlanNum, beside, onBillingType }: Which) {
  const { lists, error, refetch } = usePlanLists();
  const read = useApi("getInsPlanEdit", readOf(PlanNum, beside));
  useTakeBack(beside.PatPlanNum);
  useWhose(read.data?.data.PatPlan?.PatNum, "family");
  // After it was dropped or deleted there is no answer any more; until the page is left, what was there stays.
  const isNow = read.isFetchedAfterMount && !read.isFetching;
  if (lists && read.data)
    return <Plan {...{ beside, lists, onBillingType, isNow }} isOld={read.isError} read={read.data} />;
  const trouble = error ?? read.error;
  const retry = () => {
    refetch();
    void read.refetch();
  };
  return (
    <>
      <PageHead title={title} />
      {trouble ? (
        <Failed title="The plan cannot be shown now." onRetry={retry}>
          <p>{faultText(trouble)}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </>
  );
}

/** A new plan: who is to be covered is read, and nothing is stored before the first save. */
function ReadingFresh({ fresh, onBillingType }: { fresh: Fresh; onBillingType: Which["onBillingType"] }) {
  const { PatNum, Subscriber } = fresh;
  const { lists, error, refetch } = usePlanLists();
  const { lists: family, answer, lock, trouble } = useFamily(PatNum, { isBeside: true });
  const own = useApi("getPatientFamily", { Path: { PatNum: Subscriber } });
  useWhose(PatNum, "family");
  const patient = answer?.Family.Members.find((one) => one.PatNum === PatNum);
  const isReady = lists && answer && own.data && patient;
  // As it was when the page was opened: what is typed since stands over it.
  const [read, setRead] = useState<Read | null>(null);
  if (isReady && !read) {
    const data = freshEdit(fresh, { patient, family: own.data.data.Members, ...lists });
    setRead({ data, etag: null });
  }
  const stop: [string, string] | null = family?.isFamilyElsewhere
    ? [elsewhere, "Insurance is not added here then."]
    : answer?.DiscountPlanSub
      ? ["Cannot add insurance if patient has a discount plan.", "Drop the discount plan first."]
      : null;
  if (stop)
    return (
      <>
        <PageHead title={title} />
        <Empty title={stop[0]}>
          <p>{stop[1]}</p>
        </Empty>
      </>
    );
  if (isReady && read) {
    const count = answer.Insurance?.find((one) => one.PatNum === PatNum)?.Items.length ?? 0;
    return (
      <Plan
        {...{ lists, fresh, read, onBillingType }}
        given={{ Relationship: fresh.Relationship, Ordinal: Math.min(fresh.Ordinal, count + 1) }}
        beside={besideIn("")}
        isNow
        isOld={false}
      />
    );
  }
  const fault = error ?? trouble?.error ?? own.error;
  const retry = () => {
    refetch();
    trouble?.again();
    void own.refetch();
  };
  return (
    <>
      <PageHead title={title} />
      {lock ? (
        <NotAuthorized lock={lock} />
      ) : fault ? (
        <Failed title="A new plan cannot be made now." onRetry={retry}>
          <p>{faultText(fault)}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </>
  );
}

const sections = [
  "Plan",
  "Benefits",
  "Fee schedules",
  "Other Ins Info",
  "Ortho",
  "Subst Codes",
  "Subscribers",
  "Audit Trail",
] as const;
type Section = (typeof sections)[number];

interface Shown extends Omit<Which, "PlanNum"> {
  read: Read;
  lists: PlanLists;
  /** It was read since the page is at this address, and not only kept from before. */
  isNow: boolean;
  /** It couldn't be read again. */
  isOld: boolean;
  /** Nothing of it is stored yet; and what was chosen before its page opened. */
  fresh?: Fresh;
  given?: Made["given"];
}

function Plan({ read, beside, lists, onBillingType, isNow, isOld, fresh, given }: Shown) {
  // As it was when the page was opened: once saved it is a coverage as any other.
  const [begun, setBegun] = useState(
    (): Made =>
      fresh ? { isNewPlan: true, isNewCoverage: true, ...(given && { given }) } : madeNow(beside.PatPlanNum),
  );
  const form = usePlan({ read, beside, made: begun, lists, ...(fresh && { fresh }) });
  const { edit, opened, draft, fault, isUnsaved, isFresh } = form;
  /** It is being added: here, or by somebody who has never saved it. */
  const made = opened;
  const isLeftOver = opened.isNewCoverage && !begun.isNewCoverage;
  useTakeBack(form.made);
  const { missing } = useRights();
  const ask = useAsk();
  const { open, close } = useSidePanel();
  const openPanel = useOpenPanel();
  const router = useRouter();
  const tell = useTell();
  const familyScreen = useFamilyScreen();
  const { drop, isSaving: isDropping } = useDropCoverage(familyScreen);
  const { deleteIt, isSaving: isDeleting } = useDeletePlan();
  const { remove, isSaving: isRemoving } = useRemoveUnfinished(familyScreen);
  const [at, setAt] = useState<Section>("Plan");
  const [isPicking, setPicking] = useState(false);
  const { goTo } = useGoTo(isUnsaved);
  const faultAt = useRef<HTMLDivElement>(null);

  const PatNum = edit.PatPlan?.PatNum ?? null;
  const family = PatNum === null ? null : addressFor("patient-insurance", "", PatNum);
  const back = family ?? addressFor("insurance-plans") ?? "/";
  const eligibility = PatNum === null ? null : addressFor("eligibility", "", PatNum);
  const name = draft.Plan.GroupName || draft.EmployerName || draft.Carrier.CarrierName || "New plan";
  /** These need the room of the patient's cards too. */
  const isWide = at === "Benefits" || at === "Audit Trail";
  const mayNotEdit = missing("InsPlanEdit").needs !== undefined;
  const others = edit.OtherSubscriptionCount;
  // A plan that was opened from the list of all plans, without anybody's insurance, is the practice's own.
  const onlyShown = useOnlyShown();
  const off = edit.InsSub && !beside.isVerifying ? onlyShown : {};

  const save = async () => {
    if (off.why) return;
    const { saved, fault: stop } = await form.save();
    if (stop) faultAt.current?.scrollIntoView?.({ block: "nearest" });
    if (!saved) return;
    if (opened.PatPlanNum !== null) isFinished(opened.PatPlanNum);
    setBegun({ isNewPlan: false, isNewCoverage: false });
    const billing = lists.Defs.find((one) => one.DefNum === saved.SetBillingType)?.ItemName;
    const told = [
      saved.Written === "InsertCopy" && "Saved. This subscriber has a plan of their own now.",
      billing && `The plan set the patient's billing type to ${billing}.`,
      ...saved.Warnings,
    ].filter(Boolean);
    tell({ kind: saved.Warnings.length > 0 ? "warning" : "done", text: told.join("\n") || "Saved." });
    const PlanNum = saved.Edit.Plan.PlanNum ?? opened.PlanNum;
    if (saved.SetBillingType && PatNum !== null) onBillingType(PatNum);
    const at = fresh ? { PatPlanNum: saved.Edit.PatPlan?.PatPlanNum ?? null } : beside;
    if (PlanNum !== read.data.Plan.PlanNum) goTo(planAddress(PlanNum, at), { isInstead: true });
  };
  const leaveAfter = (trouble: string | undefined, text: string, onThere?: () => void) => {
    if (trouble === "") return;
    if (trouble) return form.setFault(trouble);
    if (opened.PatPlanNum !== null) isFinished(opened.PatPlanNum);
    tell({ kind: "done", text });
    goTo(back, { ...(onThere && { onThere }) });
  };
  const openHistory = (of: number, InsSubNum: number) =>
    void open(
      <HistoryPanel PatNum={of} {...{ InsSubNum }} screens={familyScreen} onSaved={() => {}} onClose={close} />,
      {
        keepsPage: true,
        name: "insurance history",
      },
    );
  /** A new one that is given up goes by itself when the page is left, unless it may be saved already. */
  const giveUp = () => goTo(back);
  const isInDoubt = () => madeNow(opened.PatPlanNum).isInDoubt === true;
  const removeIt = async () => {
    const { isGone, text } = await remove(opened);
    leaveAfter(isGone ? undefined : text, text);
  };
  const dropIt = async () => {
    if (isLeftOver) return removeIt();
    if ((made.isNewCoverage && !isInDoubt()) || !edit.PatPlan) return giveUp();
    const hasCarrier = Boolean(edit.Carrier);
    const trouble = await drop({ PatPlan: edit.PatPlan, title: name, hasCarrier });
    const isPopupWanted =
      trouble === undefined &&
      beside.hasEnded &&
      (await ask({
        title: "Add a popup?",
        text: "Would you like to add a popup to collect new insurance information from patient?",
        yes: "Add popup",
        no: "No",
      }));
    const Text = "Insurance expired.  Collect new insurance information.";
    leaveAfter(
      trouble,
      "Dropped.",
      isPopupWanted && PatNum !== null ? () => void openPanel("popups", { PatNum, Text }) : undefined,
    );
  };
  const deletePlan = async () => {
    if (isLeftOver) return removeIt();
    if (made.isNewPlan && !isInDoubt()) return giveUp();
    leaveAfter(await deleteIt(edit), "Deleted.");
  };
  const pick = async ({ PlanNum }: { PlanNum: number }) => {
    const text =
      "Are you sure you want to use the selected plan?  You should NOT use this if the patient is changing insurance.  Use the Drop button instead.";
    if (!made.isNewPlan && !(await ask({ title: "Use this plan?", text, yes: "Use this plan", isCareful: true })))
      return;
    const trouble = await form.pickPlan(PlanNum);
    close();
    if (trouble) form.setFault(trouble);
    setPicking(false);
  };
  const startOver = async () => {
    const text = "The fields of the plan begin empty. Nothing is stored before you save.";
    if (!made.isNewPlan && !(await ask({ title: "Blank Plan?", text, yes: "Blank Plan", isCareful: true }))) return;
    form.startOver();
    close();
    setPicking(false);
  };
  // An address from before: the coverage has another plan since. A save from here would move it back.
  const own = isUnsaved ? undefined : edit.InsSub?.PlanNum;
  const isElsewhere = !isOld && Boolean(own) && own !== opened.PlanNum;
  // What was kept from before says nothing about where it is now: two such answers would send each other back and forth for ever.
  const goes = isElsewhere && isNow;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each plan that it is on
  useEffect(() => {
    if (own && goes) goTo(planAddress(own, { ...beside, hasEnded: false }), { isInstead: true });
  }, [own, goes]);
  useKeys(isPicking ? [] : [{ keys: "Ctrl+S", does: "Save", run: () => void save() }]);
  const mayPick = made.isNewPlan ? undefined : missing("InsPlanPickListExisting").needs;
  const coverage = {
    PlanNum: opened.PlanNum,
    PatPlanNum: opened.PatPlanNum ?? 0,
    InsSubNum: edit.InsSub?.InsSubNum ?? 0,
  };

  /** What belongs to a stored coverage. */
  const notYet = isFresh ? { why: "Save this insurance first." } : {};
  // Until it is saved there is nothing to ask about.
  const askable = made.isNewCoverage
    ? { why: "Save this insurance first." }
    : !eligibility && { why: "Open the plan from a patient: a payer is asked about one patient's insurance." };

  if (isElsewhere) return <Loading />;
  return (
    <>
      <PageHead
        title={name}
        actions={
          <>
            <Button
              {...askable}
              onPress={() =>
                router.history.push(`${eligibility}${coverageIn(opened.PatPlanNum ?? 0, beside.isVerifying)}`)
              }
            >
              Request benefits
            </Button>
            <Button kind="primary" busy={form.isSaving} onPress={() => void save()} {...off}>
              Save
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                {
                  text: "Label",
                  icon: "print",
                  onSelect: () => PatNum !== null && void openPanel("letters", { PatNum, tab: "labels" }),
                  ...(PatNum === null && {
                    why: "Open the plan from a patient: the labels are in the patient's Letters.",
                  }),
                },
                {
                  text: "Delete",
                  icon: "delete",
                  isDanger: true,
                  onSelect: () => void deletePlan(),
                  ...missing("InsPlanEdit"),
                  ...off,
                },
              ]}
            >
              More for this plan
            </MenuButton>
          </>
        }
      >
        {family && edit.Patient && <Link to={family}>{`Insurance of ${nameFL(edit.Patient)}`}</Link>}
        {made.isNewPlan ? <Mark kind="accent">New</Mark> : <Mark>{counted(others + (edit.InsSub ? 1 : 0))}</Mark>}
      </PageHead>
      <div ref={faultAt}>
        {fault && <Bar kind="danger">{fault}</Bar>}
        {(isDropping || isDeleting || isRemoving) && <Bar kind="info">One moment...</Bar>}
        {form.isForMany && <ForMany />}
        {off.why && <Bar kind="info">{`${off.why} This insurance is only shown here, and not saved.`}</Bar>}
        {isLeftOver && (
          <Bar
            kind="warning"
            actions={
              <Button kind="subtle" onPress={() => void removeIt()} {...off}>
                Remove
              </Button>
            }
          >
            {unfinishedText} Fill it in and save it, or remove it.
          </Bar>
        )}
      </div>
      {isPicking ? (
        <div className={`${styles.page} ${styles.isPicking}`}>
          <PickPlan
            begin={{ EmpName: draft.EmployerName, CarrierName: draft.Carrier.CarrierName }}
            onPick={pick}
            onBlank={() => void startOver()}
            onCancel={() => setPicking(false)}
          />
        </div>
      ) : (
        <div className={styles.page}>
          <nav className={styles.sections} aria-label="Sections">
            {sections
              .filter((one) => one !== "Ortho" || isPrefOn(lists.Prefs, "OrthoEnabled"))
              .map((one) => (
                <button
                  key={one}
                  type="button"
                  aria-current={one === at ? "true" : undefined}
                  onClick={() => setAt(one)}
                >
                  {one}
                </button>
              ))}
          </nav>
          <div className={`${styles.middle} ${isWide ? styles.wide : ""}`}>
            {mayNotEdit && (
              <Bar kind="info">
                No Insurance Plan Edit permission. Patient and Subscriber Information can still be saved.
              </Bar>
            )}
            {!mayNotEdit && edit.InsSub && others > 0 && (
              <div className={styles.choice}>
                <RadioField
                  label="What a change of the plan is for"
                  value={form.forAll ? "all" : "new"}
                  choices={[
                    { value: "all", text: "Change Plan for all subscribers" },
                    { value: "new", text: "Create new Plan if needed" },
                  ]}
                  onChange={(value) => form.setForAll(value === "all")}
                />
              </div>
            )}
            {at === "Plan" && (
              <>
                <PlanCard
                  form={form}
                  onPick={edit.InsSub && !mayNotEdit && <PickButton needs={mayPick} onPress={() => setPicking(true)} />}
                />
                <CarrierCard form={form} />
              </>
            )}
            {at === "Benefits" && (
              <>
                <BenefitsSection form={form} readOnly={mayNotEdit} />
                <BenefitNotes form={form} readOnly={mayNotEdit} />
              </>
            )}
            {at === "Fee schedules" && <FeeSchedulesCard form={form} />}
            {at === "Other Ins Info" && <OtherInfoCard form={form} />}
            {at === "Ortho" && <OrthoCard form={form} />}
            {at === "Subst Codes" && <SubstCodesCard form={form} readOnly={mayNotEdit} />}
            {at === "Audit Trail" &&
              (isFresh ? <Nothing>Nothing is stored yet.</Nothing> : <AuditTrail PlanNum={opened.PlanNum} />)}
            {at === "Subscribers" && <SubscribersCard form={form} />}
          </div>
          {!isWide && (
            <div className={styles.side}>
              {edit.InsSub && (
                <>
                  <CoverageCard
                    form={form}
                    entries={[
                      ...(PatNum === null || !isCovered(opened)
                        ? []
                        : [
                            {
                              text: "Insurance history",
                              ...notYet,
                              ...off,
                              onSelect: () => openHistory(PatNum, coverage.InsSubNum),
                            },
                            {
                              text: "Changes of this coverage",
                              ...notYet,
                              onSelect: () =>
                                void open(<CoverageChanges coverage={{ ...coverage, title: name }} onClose={close} />, {
                                  keepsPage: true,
                                  name: "changes of the coverage",
                                }),
                            },
                          ]),
                      ...(PatNum !== null && isPrefOn(lists.Prefs, "OrthoEnabled")
                        ? [
                            {
                              text: "Ortho setup",
                              onSelect: () => goTo(addressFor("account", "", PatNum) ?? "/"),
                              // It counts for the plan as it is stored.
                              ...(edit.Plan.OrthoType !== "InitialPlusPeriodic" && {
                                why: "It needs the Ortho Claim Type Initial Plus Periodic.",
                              }),
                            },
                          ]
                        : []),
                      {
                        text: "Drop",
                        isDanger: true,
                        onSelect: () => void dropIt(),
                        ...(!isCovered(opened) && {
                          why: "The plan was not opened from a patient who is covered by it.",
                        }),
                        ...off,
                      },
                    ]}
                  />
                  <NoteCard form={form} />
                </>
              )}
              <VerifiedFields form={form} />
              {isFresh ? (
                <Card title="Adjustments" icon="account">
                  <Nothing>Save this insurance first.</Nothing>
                </Card>
              ) : (
                PatNum !== null && edit.InsSub && <Adjustments isCard PatNum={PatNum} coverage={coverage} off={off} />
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** One person may have several: the list of plans counts the persons. */
const counted = (count: number): string => `${count} ${count === 1 ? "subscription" : "subscriptions"}`;

/** Only when it takes longer than a moment. */
function ForMany() {
  const [isLong, setLong] = useState(false);
  useEffect(() => {
    const wait = setTimeout(() => setLong(true), 1000);
    return () => clearTimeout(wait);
  }, []);
  return isLong && <Bar kind="info">Changing the plan for all its subscribers. This can take some minutes...</Bar>;
}
