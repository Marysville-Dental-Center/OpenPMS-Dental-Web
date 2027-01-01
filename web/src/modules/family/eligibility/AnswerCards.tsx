// SPDX-License-Identifier: AGPL-3.0-or-later
// A payer's answer in words, each line beside what the plan has now, and the save of those that somebody ticks.
import { useMemo, useState } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { changedElsewhere, useBegun } from "../../../app/begun";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { isPrefOn, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useOnlyShown } from "../../../app/otherProgram";
import { listOf, usePrintList } from "../../../app/PrintList";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { addressFor } from "../../../app/places";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { isInDoubt, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { shortDate, useToday } from "../../../ui/dates";
import { RadioField } from "../../../ui/Field";
import { Nothing, Unread } from "../../../ui/States";
import { useFamilyScreen } from "../edit/usePatientForm";
import { faultSentence, faultText } from "../insurance/FamilyPanel";
import type { Lists } from "../lists";
import { categoryNum } from "../plan/benefits";
import type { Benefit } from "../plan/draft";
import { EditBenefit } from "../plan/EditBenefit";
import { planAddress } from "../plan/opened";
import { usePlanLists } from "../plan/usePlan";
import { isChanged } from "../useDraft";
import { nameFL, spaced } from "../words";
import { answerOf, type Options, type Reading, readingOf } from "./answer";
import { services } from "./codes";
import { dateLines, type Item, subWith, visitLines } from "./dates";
import styles from "./Eligibility.module.css";
import { LineTable, type Row } from "./Lines";
import {
  type About,
  againstIt,
  bothWords,
  changedTo,
  effectOf,
  excludesWhat,
  ownedBy,
  takenOver,
  thingOf,
  widerAgainst,
  widerWords,
} from "./rule";
import { benefitWords } from "./words";
import { groupNumOf, masked, messageOf } from "./x12";

type Plan = Schemas["InsPlanEdit"];
type Edit = Schemas["EtransEdit"];

interface Props {
  PatNum: number;
  PatPlanNum: number;
  /** As it is read now, with its version. */
  plan: Plan;
  etag: string | null;
  readPlan: () => Promise<unknown>;
  answer: Edit;
  ack: Schemas["EtransWithText"];
  about: About;
  /** Whose answer it is, for the way to their page. */
  aboutNum: number | null;
  lists: Lists;
}

const needed = Object.values(services).flatMap(({ is }) => (is && is !== "None" ? [is] : []));
const nothing: ReadonlySet<string> = new Set();
const unchanged: ReadonlyMap<string, Benefit> = new Map();
const others =
  "Somebody else has changed the plan meanwhile. Before and After are worked out anew: look at them, and save again.";

/** As a new one on the plan's page begins. */
const fresh = ({ Plan }: Plan, lists: Parameters<typeof categoryNum>[0]): Benefit => ({
  BenefitType: "CoInsurance",
  CoverageLevel: "None",
  TimePeriod: Plan.MonthRenew === 0 ? "CalendarYear" : "ServiceYear",
  CovCatNum: categoryNum(lists, "General") ?? null,
});

export function AnswerOfPayer({ plan, etag, answer, ack, about, aboutNum, lists, ...props }: Props) {
  const { PatNum, PatPlanNum, readPlan } = props;
  const today = useToday();
  const { may, missing } = useRights();
  const onlyShown = useOnlyShown();
  const tell = useTell();
  const familyScreen = useFamilyScreen();
  const saveAsking = useSaveAsking();
  const savePlan = useSave("saveInsPlanEdit", { record: "the insurance" });
  const saveVisits = useSave("saveProcedureInsuranceHistory", { record: "the insurance history" });
  const [options, setOptions] = useState<Options>({
    network: "in",
    pays: plan.Carrier?.IsCoinsuranceInverted ? "insurance" : "patient",
  });
  const [ticked, setTicked] = useState<ReadonlySet<string>>(nothing);
  /** What somebody has made of a line by hand, by the line's key. */
  const [byHand, setByHand] = useState(unchanged);
  const { open, close } = useSidePanel();
  const formLists = usePlanLists().lists;
  const { print, isSaving: isPrinting, paper } = usePrintList();
  const [forAll, setForAll] = useState(() => isPrefOn(lists.all("Prefs"), "InsurancePlansShared"));
  const [fault, setFault] = useState<string | null>(null);
  const [hasPlanOnly, setPlanOnly] = useState(false);

  const message = useMemo(() => {
    const found = messageOf(ack.MessageText);
    return found && masked(found, { birthdate: !may("PatientDOBView"), ssn: !may("PatientSSNView") });
  }, [ack.MessageText, may]);
  const read = useMemo(() => (message ? answerOf(message) : null), [message]);
  const { lists: spans } = useLists("CovSpans");
  const names = useMemo(
    () => ({
      CovCats: lists.all("CovCats"),
      CodeGroups: lists.all("CodeGroups"),
      ProcedureCodes: lists.all("ProcedureCodes"),
      // Until they are there, and when they can't be read, nothing is said of what lies inside what.
      CovSpans: spans?.CovSpans ?? [],
    }),
    [lists, spans],
  );
  const readings = useMemo(
    () =>
      !read
        ? []
        : read.lines.map((line): Reading => {
            const reading = readingOf(line, read.message, options, names);
            const benefit = byHand.get(line.key);
            return benefit ? { ...reading, group: "benefit", benefit, why: null } : reading;
          }),
    [read, options, names, byHand],
  );

  const InsSubNum = plan.InsSub?.InsSubNum ?? 0;
  const hasVisits = (read?.lines ?? []).some((one) => one.more.some((part) => part[0] === "DTP" && part[1] === "304"));
  const history = useApi(
    "getProcedureInsuranceHistoryEdit",
    { Query: { PatNum, InsSubNum } },
    { isOn: hasVisits && about.isForPatient && InsSubNum > 0 },
  );
  const rows = history.data?.data.Rows;

  const isOf = (kind: string) => [...ticked].some((key) => key.startsWith(kind));
  const isPlanTicked = isOf("line ") || isOf("date ");
  const isVisitTicked = isOf("visit ");
  // What stood beside the lines at the first tick. A save goes with its version.
  const begunPlan = useBegun(isPlanTicked, { plan, etag });
  const begunVisits = useBegun(isVisitTicked, rows);
  const now = begunPlan.from.plan;

  // ---- The lines with what they would do ----

  const needs = missing("InsPlanEdit");
  const setHand = (key: string, benefit: Benefit | null) => {
    setByHand((all) => {
      const next = new Map(all);
      if (benefit) next.set(key, benefit);
      else next.delete(key);
      return next;
    });
    // It may be for another thing now, and a tick was for what stood there.
    setTicked((all) => new Set([...all].filter((one) => one !== `line ${key}`)));
  };
  /** What a plan would have of a line can be put right, or made where the line alone isn't enough, as in the Windows app. */
  const actsOf = ({ line: { key }, benefit }: Reading): NonNullable<Row["acts"]> => [
    {
      text: benefit ? "Change the benefit" : "Make a benefit",
      ...(formLists || needs.needs || needs.why ? needs : { why: "The practice's lists are still being read." }),
      onPress: () => {
        if (!formLists) return;
        void open(
          <EditBenefit
            benefit={benefit ?? fresh(now, names)}
            benefits={now.Benefits}
            lists={formLists}
            // Whose it is follows from the answer.
            patient={undefined}
            onDone={(next) => {
              setHand(key, next);
              close();
            }}
            onCancel={close}
          />,
          { keepsPage: true, name: `line ${key}` },
        );
      },
    },
    ...(byHand.has(key) ? [{ text: "As the payer says", onPress: () => setHand(key, null) }] : []),
  ];
  const benefitRows: (Row & { thing?: string; reading: Reading })[] = [];
  const seen = new Set<string>();
  const isOfOther = (one: Reading) =>
    read?.hasDependent === true && about.isDependent !== (one.line.about === "dependent");
  const ofAnswer = readings.flatMap((one) => (one.group === "benefit" && one.benefit ? [one.benefit] : []));
  for (const one of readings) {
    if (one.group !== "benefit") continue;
    const row = {
      key: `line ${one.line.key}`,
      what: one.what,
      value: one.value,
      notes: byHand.has(one.line.key) ? [...one.notes, "The benefit was changed here by hand"] : one.notes,
      raw: [one.line.segment, ...one.line.more],
      acts: actsOf(one),
      why: one.why,
      reading: one,
    };
    const owned = one.benefit && ownedBy(one.benefit, about);
    const stop = !owned
      ? one.why
      : read?.isOfSeveral
        ? "This answer is about several persons, and it can't be told whose this line is."
        : isOfOther(one)
          ? about.isDependent
            ? "It stands with the subscriber and not with this patient."
            : "It stands with somebody who depends on the subscriber."
          : "why" in owned
            ? owned.why
            : null;
    if (!owned || "why" in owned || stop) {
      benefitRows.push({ ...row, why: stop });
      continue;
    }
    const { benefit } = owned;
    const text = JSON.stringify(benefit);
    if (seen.has(text)) {
      benefitRows.push({ ...row, why: "A line above says the same." });
      continue;
    }
    seen.add(text);
    const effect = effectOf(benefit, now.Benefits, names);
    const isSame = effect.kind === "same";
    const near = effect.kind === "adds" ? effect.near : [];
    const many = effect.kind === "adds" ? effect.now : [];
    // What stands against it in the plan stays there, so it is on both sides. In the same answer it may be too.
    const stays = againstIt(benefit, now.Benefits, names);
    const nearly =
      near.length > 0 ? `It is added. Nearly the same and stays too: ${near.map(benefitWords).join("; ")}.` : undefined;
    const both = bothWords(
      isSame && stays.length > 0
        ? "now"
        : stays.length > 0
          ? "saved"
          : againstIt(benefit, ofAnswer, names).length > 0
            ? "answer"
            : null,
    );
    const wide = excludesWhat(benefit, names);
    const reach =
      wide === "general"
        ? "Estimates take this for all work in the category General: the insurance pays nothing for any of it."
        : wide === "nothing"
          ? "It names no kind of work, so no estimate looks at it."
          : widerWords(
              benefit,
              widerAgainst(benefit, now.Benefits, names),
              widerAgainst(benefit, ofAnswer, names),
              names,
            );
    const several =
      many.length > 0
        ? "The plan has several lines for this, so it is added. Put them right on the plan's page."
        : nearly;
    const before = effect.kind === "adds" ? many : [effect.now];
    const after = effect.kind === "adds" ? [benefit] : [changedTo(effect.now, benefit)];
    benefitRows.push({
      ...row,
      reading: { ...one, benefit },
      // Two lines that would change the same one of the plan are for the same thing, whatever else differs.
      thing: effect.kind === "changes" ? `row ${now.Benefits.indexOf(effect.now)}` : thingOf(benefit, names),
      canTake: !isSame,
      before: [...before, ...stays].map(benefitWords).join("; ") || "Nothing",
      after: isSame ? "As in the plan" : [...after, ...stays].map(benefitWords).join("; "),
      hint: [both, reach, several].filter(Boolean).join(" ") || undefined,
    });
  }
  const dates = dateLines(answer.BenefitAnswer?.SubscriberDates ?? [], now.InsSub ?? {}, about, today);
  const visits =
    message && read && begunVisits.from && about.isForPatient
      ? visitLines(read.lines, message, begunVisits.from, names.CodeGroups, today)
      : [];
  const dateRows: readonly Row[] = [
    ...dates.map(({ key, what, value, goes, isThere, why }) => ({
      key,
      what,
      value,
      why,
      canTake: goes !== null && !isThere,
      before:
        goes?.to === "end"
          ? `Effective To: ${goes.before ? shortDate(goes.before) : "nothing"}`
          : goes
            ? `Subscriber note: ${isThere ? "has it" : "without it"}`
            : "",
      after: !goes ? "" : isThere ? "As in the plan" : goes.to === "end" ? `Effective To: ${value}` : goes.text.trim(),
    })),
    ...visits.map(({ key, what, day, before, item, isThere, why }) => ({
      key,
      what: `Last visit, ${what}`,
      value: shortDate(day),
      why,
      canTake: item !== null,
      before: `Insurance history: ${before ? shortDate(before) : "nothing"}`,
      after: isThere ? "As in the history" : item ? `Insurance history: ${shortDate(day)}` : "",
    })),
  ];

  // ---- Ticks ----

  /** What can have only one value: two lines of the answer that say different things of it take each other's tick away. */
  const placeOf = (key: string): string =>
    benefitRows.find((one) => one.key === key)?.thing ?? visits.find((one) => one.key === key)?.row ?? key;
  const tick = (key: string, isOn: boolean) => {
    setFault(null);
    setTicked((all) => {
      const rest = [...all].filter((one) => one !== key && (!isOn || placeOf(one) !== placeOf(key)));
      return new Set(isOn ? [...rest, key] : rest);
    });
  };
  const choose = (next: Partial<Options>) => {
    setOptions((all) => ({ ...all, ...next }));
    setByHand(unchanged);
    setTicked((all) => new Set([...all].filter((key) => !key.startsWith("line "))));
  };
  const counts = new Map<string, number>();
  for (const { thing, canTake } of benefitRows) if (thing && canTake) counts.set(thing, (counts.get(thing) ?? 0) + 1);
  const clear = benefitRows.filter((one) => one.canTake && !one.hint && counts.get(one.thing ?? "") === 1);
  const tickAll = () => {
    setFault(null);
    setTicked((all) => new Set([...all, ...clear.map((one) => one.key)]));
  };
  /** What is in the plan already has no box any more, and no tick. */
  const count = [...benefitRows, ...dateRows].filter((one) => one.canTake && ticked.has(one.key)).length;
  useUnsaved(count > 0 || benefitRows.some((one) => one.canTake && byHand.has(one.reading.line.key)));
  const isLocked = Boolean(needs.needs);

  // ---- The save ----

  const isSaving = savePlan.isSaving || saveVisits.isSaving;
  const without = (kinds: readonly string[]) =>
    setTicked((all) => new Set([...all].filter((key) => !kinds.some((kind) => key.startsWith(kind)))));

  /** What the server says to it; `null`: it isn't saved, and why stands there. */
  const storePlan = async (): Promise<readonly string[] | null> => {
    const taken = benefitRows.flatMap(({ key, canTake, reading }) =>
      canTake && ticked.has(key) && reading.benefit ? [reading.benefit] : [],
    );
    const sub = subWith(
      dates.filter((one) => ticked.has(one.key) && !one.isThere),
      now.InsSub ?? {},
    );
    if (taken.length === 0 && !sub) return [];
    const isForAll = forAll && now.OtherSubscriptionCount > 0;
    const body = {
      PlanNum: now.Plan.PlanNum ?? 0,
      PatPlanNum,
      ForAll: isForAll,
      ...(taken.length > 0 && { Benefits: takenOver(taken, now.Benefits, names) }),
      ...(sub && { InsSub: sub }),
    };
    const { saved } = await saveAsking((Answers) =>
      savePlan.save({ Body: { ...body, Answers } }, { etag: begunPlan.from.etag, screens: familyScreen() }),
    );
    if (!saved.ok) {
      if (isCancelled(saved.error)) return null;
      // Without an answer the plan is looked at too: what has gone through stands there then, and isn't sent again.
      begunPlan.refused(isInDoubt(saved.error) ? changedElsewhere : saved.error);
      await readPlan();
      setFault(isChanged(saved.error) ? others : faultText(saved.error));
      return null;
    }
    // With a plan of its own the coverage is no longer on this one: the page goes on with the new one by itself.
    if (saved.data.Written !== "InsertCopy") await readPlan();
    without(["line ", "date "]);
    const { Written, Warnings } = saved.data;
    return [...(Written === "InsertCopy" ? ["This subscriber has a plan of their own now."] : []), ...Warnings];
  };

  const storeVisits = async (): Promise<{ wrong: string } | { told: readonly string[] }> => {
    const Items = visits.flatMap<Item>(({ key, item }) => (item && ticked.has(key) ? [item] : []));
    if (Items.length === 0) return { told: [] };
    const inputs = { Query: { PatNum, InsSubNum } };
    try {
      // The save takes no version, so it is looked here whether somebody has changed the dates since the first tick.
      const { data } = await ask("getProcedureInsuranceHistoryEdit", inputs);
      if (JSON.stringify(data.Rows) !== JSON.stringify(begunVisits.from)) {
        begunVisits.refused(changedElsewhere);
        await history.refetch();
        return {
          wrong: "Somebody else has changed the insurance history meanwhile. Look at Before and After, and save again.",
        };
      }
    } catch (error) {
      return { wrong: faultText(error) };
    }
    const { saved } = await saveAsking((Answers) =>
      saveVisits.save(
        { Body: { PatNum, InsSubNum, EtransNum: ack.EtransNum ?? 0, Items, Answers } },
        { screens: familyScreen() },
      ),
    );
    if (!saved.ok) return { wrong: isCancelled(saved.error) ? "Not saved." : faultText(saved.error) };
    await history.refetch();
    without(["visit "]);
    return { told: saved.data.Warnings };
  };

  const save = async () => {
    setFault(null);
    const hadPlan = isPlanTicked;
    const ofPlan = hadPlan ? await storePlan() : [];
    if (ofPlan === null) return;
    const ofVisits = await storeVisits();
    const told = [...ofPlan, ...("told" in ofVisits ? ofVisits.told : [])];
    const wrong = "wrong" in ofVisits ? ofVisits.wrong : null;
    setPlanOnly(wrong !== null && (hadPlan || hasPlanOnly));
    setFault(wrong);
    // What isn't saved stands on the page; of the plan alone it says so there too.
    if (wrong === null || told.length > 0)
      tell({ kind: told.length > 0 ? "warning" : "done", text: ["Saved.", ...told].join("\n") });
  };

  if (!message || !read)
    return (
      <Bar kind="warning">
        This answer can't be read here. The whole message is on the page Transmission, and the plan can be changed by
        hand.
      </Bar>
    );

  // ---- What it says ----

  const plain = (group: Reading["group"]): readonly Row[] =>
    readings
      .filter((one) => one.group === group)
      .map((one) => ({
        key: one.line.key,
        what: one.what,
        value: one.value,
        notes: one.notes,
        why: one.why,
        raw: [one.line.segment, ...one.line.more],
        acts: actsOf(one),
        isOpen: group === "unread",
      }));
  const [coverage, left, other, unread] = [plain("coverage"), plain("left"), plain("other"), plain("unread")];
  const lost = [...new Set(needed)].filter((one) => categoryNum(names, one) === undefined).map(spaced);
  const isMatch = answer.BenefitAnswer?.IsGroupNumMatch;
  const groupNum = groupNumOf(message);
  /** All lines in the order of the answer, as the Windows app prints them. */
  const printAll = () =>
    print({
      grid: listOf(
        ["Response", "Note", "Import As Benefit"],
        readings.map(({ line, what, value, notes, benefit }) => ({
          key: line.key,
          cells: [[what, value].filter(Boolean).join(", "), notes.join("; "), benefit ? benefitWords(benefit) : ""],
        })),
      ),
      log: { Kind: "BenefitRequest", EtransNum: answer.Etrans.EtransNum ?? 0 },
      title: "Electronic Benefits Response",
      about: [
        plan.Subscriber ? `Subscriber: ${nameFL(plan.Subscriber)}` : "",
        about.isDependent ? `About: ${about.name}` : "",
        plan.Carrier?.CarrierName ?? "",
      ].filter(Boolean),
      isAcross: true,
    });
  const end = dates.find((one) => one.goes?.to === "end" && one.goes.day < today);
  const canAll = clear.some((one) => !ticked.has(one.key));
  const theirPage = aboutNum === null ? null : addressFor("eligibility", "", aboutNum);
  const refused = read.refusals.length > 0 && (
    <Bar kind="danger">
      <span className={styles.lines}>{["The payer gives no benefits.", ...read.refusals].join("\n")}</span>
    </Bar>
  );
  if (read.lines.length === 0 && dateRows.length === 0)
    return refused || <Bar kind="warning">The answer says nothing about benefits.</Bar>;
  return (
    <>
      {paper}
      {refused}
      {unread.length > 0 && (
        <Bar kind="warning">
          {unread.length === 1
            ? "One line of the answer could not be read. It stands first, as it came."
            : `${unread.length} lines of the answer could not be read. They stand first, as they came.`}
        </Bar>
      )}
      {lost.length > 0 && (
        <Bar kind="warning">
          {`No insurance category for ${lost.join(", ")}. Such lines can be read and not taken over. `}
          <Link to="/setup/insurance/categories">Insurance Categories</Link>
        </Bar>
      )}
      {!about.isForPatient && (
        <Bar kind="info">
          {about.isDependent
            ? `This answer is about ${about.name}. What is for them alone is taken over on their page. `
            : `This answer is about ${about.name}, the subscriber. Its benefits are the plan's; their last visits are taken over on their page. `}
          {theirPage && <Link to={theirPage}>{`Eligibility of ${about.name}`}</Link>}
        </Bar>
      )}
      {isMatch === false && (
        <Bar kind="warning">
          {`The group number in the answer is not the plan's: ${groupNum || "none"} there, ${plan.Plan.GroupNum || "none"} in the plan.`}
        </Bar>
      )}
      {end && (
        <Bar kind="warning">
          {`This plan has ended on ${end.value}. To drop it, `}
          <Link to={planAddress(plan.Plan.PlanNum ?? 0, { PatPlanNum })}>open the plan</Link>.
        </Bar>
      )}
      {unread.length > 0 && (
        <Card title="Not read" icon="warning">
          <LineTable label="Not read" rows={unread} />
        </Card>
      )}
      <Card
        title="Coverage"
        icon="insurance"
        actions={
          <Button icon="print" busy={isPrinting} onPress={() => void printAll()}>
            Print
          </Button>
        }
      >
        {groupNum && <Facts facts={[{ name: "Group number in the answer", value: groupNum }]} />}
        {coverage.length > 0 ? (
          <LineTable label="Coverage" rows={coverage} />
        ) : (
          <Nothing>The answer doesn't say whether the coverage is active.</Nothing>
        )}
      </Card>
      {left.length > 0 && (
        <Card title="Left and used" icon="account">
          <LineTable label="Left and used" rows={left} />
          <p className={styles.quiet}>
            As the payer counts it. A plan has no place for it: use Insurance remaining for what was used elsewhere.
          </p>
        </Card>
      )}
      <Card
        title="Benefits"
        icon="check"
        actions={
          <Button
            kind="subtle"
            onPress={tickAll}
            {...needs}
            {...(!canAll && !isLocked && { why: "Nothing that is clear differs from the plan." })}
          >
            Select all
          </Button>
        }
      >
        <div className={styles.choices}>
          <RadioField
            label="Import for"
            value={options.network}
            choices={[
              { value: "in", text: "In network" },
              { value: "out", text: "Out of network" },
            ]}
            onChange={(network) => choose({ network })}
          />
          <RadioField
            label="Percentages that the payer sends are"
            value={options.pays}
            choices={[
              { value: "patient", text: "the patient's" },
              { value: "insurance", text: "the insurance's" },
            ]}
            onChange={(pays) => choose({ pays })}
          />
        </div>
        {benefitRows.length > 0 ? (
          <LineTable label="Benefits" rows={benefitRows} ticked={ticked} onTick={tick} blocked={isLocked || isSaving} />
        ) : (
          <Nothing>The answer has no benefits for this choice.</Nothing>
        )}
      </Card>
      {(dateRows.length > 0 || (hasVisits && about.isForPatient)) && (
        <Card title="Dates" icon="clock">
          {history.isError && (
            <Unread onRetry={() => void history.refetch()}>
              {`The insurance history cannot be shown now. ${faultSentence(history.error)}`}
            </Unread>
          )}
          {dateRows.length > 0 && (
            <LineTable label="Dates" rows={dateRows} ticked={ticked} onTick={tick} blocked={isLocked || isSaving} />
          )}
        </Card>
      )}
      {other.length > 0 && (
        <Card title="Also said" icon="text">
          <LineTable label="Also said" rows={other} />
        </Card>
      )}
      <Card title="Take over into the plan" icon="done">
        {begunPlan.isOther && !fault && <Bar kind="warning">{others}</Bar>}
        {hasPlanOnly && (
          <Bar kind="warning">
            The plan and the subscriber are saved. The dates of the insurance history are not: Save sends only these.
          </Bar>
        )}
        {fault && <Bar kind="danger">{fault}</Bar>}
        {now.OtherSubscriptionCount > 0 && !isLocked && (
          <RadioField
            label="What a change of the plan is for"
            value={forAll ? "all" : "new"}
            choices={[
              { value: "all", text: "Change Plan for all subscribers" },
              { value: "new", text: "Create new Plan if needed" },
            ]}
            onChange={(value) => setForAll(value === "all")}
          />
        )}
        <div className={styles.foot}>
          <Button
            kind="primary"
            busy={isSaving}
            onPress={() => void save()}
            {...needs}
            {...(count === 0 && !isLocked && { why: "Nothing is ticked." })}
            {...onlyShown}
          >
            Save
          </Button>
          {count > 0 && (
            <>
              <span>{count === 1 ? "1 line" : `${count} lines`}</span>
              <Button kind="subtle" onPress={() => setTicked(nothing)}>
                Clear
              </Button>
            </>
          )}
        </div>
      </Card>
    </>
  );
}
