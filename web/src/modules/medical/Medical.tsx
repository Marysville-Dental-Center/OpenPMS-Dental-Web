// SPDX-License-Identifier: AGPL-3.0-or-later
// The medical history of a patient (docs/pages/medical.md): the seven tabs of the old window on one page. Each entry opens beside it.
import { type ReactNode, useState } from "react";
import { useAddress } from "../../app/address";
import type { PageProps } from "../../app/built";
import { useInPractice } from "../../app/clock";
import { useDecisions } from "../../app/decisions";
import { ConsentLine } from "../../app/dictation/Consent";
import { listPlace } from "../../app/dictation/jobs";
import { useDictation } from "../../app/dictation/useDictation";
import { FromForms } from "../../app/FromForms";
import { isAny, type Kind } from "../../app/healthWaiting";
import { isPrefOn, prefOf } from "../../app/lists";
import { saysNoAllergies } from "../../app/noAllergies";
import { useTell } from "../../app/notice";
import { useAlerts } from "../../app/PatientAlerts";
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { nameOf, usePatients } from "../../app/patient";
import { useRights } from "../../app/rights";
import { isInDoubt } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button } from "../../ui/Button";
import { Card, PageHead } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { shortDate, useToday } from "../../ui/dates";
import { CheckField } from "../../ui/Field";
import { MenuButton, type MenuEntry } from "../../ui/Menu";
import { Segments } from "../../ui/Segments";
import { Empty, Failed, Loading } from "../../ui/States";
import { reviewOf } from "./DictatedHistory";
import type { Ready } from "./Entry";
import { refusalWords } from "./form";
import { GrowthChart } from "./GrowthChart";
import {
  allergyName,
  etagOf,
  isOther,
  isShownProblem,
  isTaken,
  medicationName,
  notDocumentedIn,
  reactionOf,
  smokingStatus,
  sourceOf,
  type TobaccoRow,
  tobaccoRows,
  type Vitals,
  vitalsRow,
} from "./history";
import { ListCard, type ListColumn } from "./ListCard";
import styles from "./Medical.module.css";
import { type Shown, useMedicalPaper } from "./MedicalPaper";
import { NotDocumentedPanel } from "./NotDocumented";
import {
  AddProblems,
  AllergyPanel,
  InfoPanel,
  MedicationPanel,
  ProblemPanel,
  RelativePanel,
  VitalsPanel,
} from "./Panels";
import { Reconcile } from "./Reconcile";
import { refusalOf, useMedical } from "./reading";
import {
  type AnySaved,
  useAllergies,
  useAssessments,
  useInfo,
  useInterventions,
  useMedications,
  useProblems,
  useRelatives,
  useVitals,
} from "./saves";
import { AddAssessment, AddIntervention, AssessmentPanel, InterventionPanel } from "./Tobacco";
import { useTakeAway } from "./useTakeAway";

export function Medical({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <>
      <h1 className="only-read">Medical</h1>
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient.</p>
      </Empty>
    </>
  );
}

function OfPatient({ PatNum }: { PatNum: number }) {
  const medical = useMedical(PatNum);
  const { history, lists, names, error, retry } = medical;
  const { isKnown } = useRights();
  const refusal = error ? refusalOf(error) : null;
  // What somebody may not see any more isn't shown, also when it was read before.
  if (history && lists && names && isKnown && !refusal?.isFinal)
    return (
      <div className={styles.page}>
        {refusal && (
          <Bar kind="danger" actions={<Button onPress={retry}>Retry</Button>}>
            {`${refusal.title}. What you see may have changed since.`}
          </Bar>
        )}
        <Page medical={{ ...medical, history, lists, names }} />
      </div>
    );
  if (refusal)
    return (
      <div className={styles.page}>
        <PageHead title="Medical" />
        <Failed title={refusal.title} request={refusal.request} onRetry={retry}>
          <p>{refusal.text}</p>
        </Failed>
      </div>
    );
  return (
    <>
      <h1 className="only-read">Medical</h1>
      <Loading>Reading the medical history</Loading>
    </>
  );
}

const vitalsColumns: ListColumn<Vitals>[] = (
  [
    ["BP", "pressure"],
    ["Pulse", "pulse"],
    ["Height", "height"],
    ["Weight", "weight"],
    ["BMI", "bmi"],
  ] as const
).map(([head, field]) => ({ head, isNumber: true, show: (one) => vitalsRow(one)[field] }));

const noCodes =
  "The codes used for Tobacco Use Screening assessments do not exist in the LOINC table in your database. You must run the Code System Importer tool in Setup > Chart > EHR first.";

function Page({ medical }: { medical: Ready }) {
  const { PatNum, history, lists, names, readAgain } = medical;
  const { Patient, PatientNote, DocumentedToday, Tobacco, FamilyHealths } = history;
  const today = useToday();
  const inPractice = useInPractice();
  const rights = useRights();
  const ask = useAsk();
  const tell = useTell();
  const { open } = useSidePanel();
  const { mayTake, mayStop, told } = useTakeAway(PatNum);
  const { lastChanged, waits } = useAlerts(PatNum);
  /** Whether nobody has asked can be said only where it is known that no form says otherwise. */
  const mayWait = waits.is !== "none" && (waits.is !== "read" || isAny(waits.of.Allergies));
  const fromForms = (kind: Kind) =>
    isAny(waits.of[kind]) || (waits.is === "failed" && kind === "Allergies") ? (
      <FromForms of={waits} only={kind} />
    ) : null;
  const noneNum = Number(prefOf(lists.Prefs, "AllergiesIndicateNone")) || 0;
  // Read beforehand, so that no panel waits for it.
  useDecisions(PatNum);
  const info = useInfo(medical);
  const allergies = useAllergies(medical);
  const medications = useMedications(medical);
  const problems = useProblems(medical);
  const relatives = useRelatives(medical);
  const vitals = useVitals(medical);
  const assessments = useAssessments(medical);
  const interventions = useInterventions(medical);
  const [premed, setPremed] = useState<boolean | null>(null);
  /** The lists of which the inactive ones show too. */
  const [shownToo, setShownToo] = useState<ReadonlySet<keyof Shown>>(new Set());
  // The measures of the EHR lead straight to it.
  const [address] = useAddress();
  const [isReconciling, setReconciling] = useState(address.reconcile === "1");
  const { print, paper } = useMedicalPaper(medical);
  const [own] = usePatients([PatNum]).rows ?? [];
  const dictation = useDictation({
    PatNum,
    place: listPlace("MedHistory"),
    where: "the lists of the medical history",
    patient: own ? nameOf(own) : "",
    // Its words go into no text: each line is added by itself.
    text: "",
    onInsert: () => {},
    list: { kind: "MedHistory", review: reviewOf(PatNum) },
  });

  const show = (panel: ReactNode, name: string) => void open(panel, { name });
  /** What one does without a panel. Afterwards the page shows what is stored. */
  const say = (saved: AnySaved) => {
    if (saved.ok) return true;
    tell({ kind: "danger", text: refusalWords(saved.error) });
    const isAltered = (saved.error as { status?: number }).status === 412;
    if (isAltered || isInDoubt(saved.error)) void readAgain();
    return false;
  };
  const erase = (
    word: "Delete" | "Remove",
    question: string,
    blocked: Blocked,
    send: () => Promise<AnySaved>,
  ): MenuEntry => ({
    text: word,
    icon: "delete",
    isDanger: true,
    ...blocked,
    onSelect: () =>
      void ask({ title: question, text: "Nothing brings it back.", yes: word, isDanger: true }).then(
        async (isYes) => isYes && say(await send()),
      ),
  });
  /** The same for what warns of something: by its name, and it says what went. */
  const takeAway = (
    word: "Delete" | "Remove",
    what: string,
    blocked: Blocked,
    send: () => Promise<AnySaved>,
  ): MenuEntry => ({
    text: word,
    icon: "delete",
    isDanger: true,
    ...blocked,
    onSelect: () =>
      void mayTake(what, { isErased: true }).then(
        async (isYes) => isYes && say(await send()) && told(`${what.replace(/^the \w+ /, "")}: taken away.`),
      ),
  });
  const stopToday = async (key: number, name: string, before: string | null, etag: string | undefined) => {
    if (!(await mayStop(name))) return;
    const saved = await medications.change(key, { DateStop: today }, etag);
    if (say(saved) && saved.ok)
      told(`${name}: stopped today.`, () => medications.change(key, { DateStop: before }, saved.etag ?? undefined));
  };
  const edit = (onSelect: () => void): MenuEntry => ({ text: "Edit", icon: "edit", onSelect });

  // ---- What can be added ----

  const mayAllergy = rights.missing("PatAllergyListEdit");
  const mayMedication = rights.missing("PatMedicationListEdit");
  const mayProblem = rights.missing("PatProblemListEdit");
  const tobaccoBlocked: Blocked = Tobacco?.AssessmentCodes.length ? {} : { why: noCodes };
  const adds = {
    allergy: {
      name: "Add Allergy",
      ...mayAllergy,
      onPress: () => show(<AllergyPanel PatNum={PatNum} />, "new allergy"),
    },
    medication: {
      name: "Add Medication",
      ...mayMedication,
      onPress: () => show(<MedicationPanel PatNum={PatNum} />, "new medication"),
    },
    problem: {
      name: "Add Problem",
      ...mayProblem,
      onPress: () => show(<AddProblems PatNum={PatNum} />, "new problem"),
    },
    family: { name: "Add Family History", onPress: () => show(<RelativePanel PatNum={PatNum} />, "new relative") },
    vitals: { name: "Add Vital Sign", onPress: () => show(<VitalsPanel PatNum={PatNum} />, "new vital signs") },
    assessment: {
      name: "Add Assessment",
      ...tobaccoBlocked,
      onPress: () => show(<AddAssessment PatNum={PatNum} />, "new assessment"),
    },
  };
  const isBlocked = ({ needs, why }: Blocked) => Boolean(needs || why);
  const openPanel = useOpenPanel();
  const more: (MenuEntry | "line")[] = [
    ...[adds.allergy, adds.medication, adds.problem, ...(Tobacco ? [adds.assessment] : [])]
      .filter(isBlocked)
      .map(({ name, needs, why, onPress }: Blocked & { name: string; onPress: () => void }) => ({
        text: name,
        ...(needs && { needs }),
        ...(why && { why }),
        onSelect: onPress,
      })),
    ...(Tobacco
      ? [
          {
            text: "Cessation Intervention",
            ...tobaccoBlocked,
            onSelect: () => show(<AddIntervention PatNum={PatNum} />, "new intervention"),
          },
        ]
      : []),
    { text: "Decision Support", onSelect: () => void openPanel("decision-support", { PatNum }) },
    { text: "Growth Chart", onSelect: () => show(<GrowthChart PatNum={PatNum} />, "growth chart") },
    { text: "Medication Reconcile", onSelect: () => setReconciling(true) },
    { text: "Print Medications", icon: "print", onSelect: () => void print("MedicationList", shown()) },
    { text: "Print Medical", icon: "print", onSelect: () => void print("MedicalInformation", shown()) },
  ];

  // ---- The lists ----

  const openAllergy = (key: number) => show(<AllergyPanel PatNum={PatNum} number={key} />, `allergy ${key}`);
  const openMedication = (key: number) => show(<MedicationPanel PatNum={PatNum} number={key} />, `medication ${key}`);
  const openProblem = (key: number, DiseaseDefNum: number | null | undefined) => {
    if (names.problem(DiseaseDefNum)) show(<ProblemPanel PatNum={PatNum} number={key} />, `problem ${key}`);
    else
      tell({
        kind: "danger",
        text: "Invalid disease. Please run database maintenance method DiseaseWithInvalidDiseaseDef in the Windows app.",
      });
  };
  const allergyRows = (is: boolean) => history.Allergies.filter((one) => (one.StatusIsActive ?? false) === is);
  const medicationRows = (is: boolean) => history.Medications.filter((one) => isTaken(one, today) === is);
  const problemRows = (is: boolean) => history.Problems.filter((one) => isShownProblem(one) === is);
  const hiddenOf = <Row,>(list: keyof Shown, word: string, rows: readonly Row[]) => ({
    rows,
    word,
    isShown: shownToo.has(list),
    onShow: (is: boolean) =>
      setShownToo(new Set(is ? [...shownToo, list] : [...shownToo].filter((one) => one !== list))),
  });
  /** As the page shows them, for the paper. */
  const shown = (): Shown => ({
    allergies: [...allergyRows(true), ...(shownToo.has("allergies") ? allergyRows(false) : [])],
    medications: [...medicationRows(true), ...(shownToo.has("medications") ? medicationRows(false) : [])],
    onForms: waits.of,
    problems: [...problemRows(true), ...(shownToo.has("problems") ? problemRows(false) : [])],
  });
  const hasSource = history.Medications.some((one) => sourceOf(one));

  const isDocumented = DocumentedToday.EhrMeasureEventNum !== null;
  const document = async (isYes: boolean) => {
    if (isYes === isDocumented) return;
    if (!isYes && DocumentedToday.EhrNotPerformedNum === null) {
      // The reason comes first. An older server doesn't say with which code it is recorded.
      const code = notDocumentedIn(history);
      if (code) return show(<NotDocumentedPanel PatNum={PatNum} />, "not documented");
      tell({
        kind: "info",
        text:
          code === null
            ? "Why they were not documented can't be recorded: its codes come from the EHR value sets, which are not imported. Until then Yes stays."
            : "Why they were not documented is recorded in the Windows app; until then Yes stays.",
      });
      return;
    }
    const saved = await info.save({ MedsDocumented: isYes });
    if (say(saved) && saved.ok && (saved.data as { MedsNotRecorded?: boolean }).MedsNotRecorded)
      tell({
        kind: "warning",
        text: "Current medications documented was not recorded: its code comes from the EHR value sets of the 2027 release, which are not imported. Import them with the Code System Importer tool in Setup > Chart > EHR.",
      });
  };
  const changePremed = async (Premed: boolean) => {
    if (!Premed && !(await mayTake("the premedication alert"))) return;
    setPremed(Premed);
    const isSaved = say(await info.save({ Premed }));
    setPremed(null);
    if (!isSaved) return;
    if (Premed) tell({ kind: "done", text: "Premedication alert set." });
    else told("Premedication alert taken away.", () => info.save({ Premed: true }));
  };

  const tobacco = tobaccoRows(history, (moment) => inPractice(moment).day);
  const lastAssessed = tobacco.find((one) => one.is === "assessment");
  const tobaccoMenu = ({ is, row }: TobaccoRow): MenuEntry[] => {
    if (is === "medication") return [edit(() => openMedication(row.MedicationPatNum ?? 0))];
    if (is === "intervention") {
      const key = row.InterventionNum ?? 0;
      const send = () => interventions.remove(key, etagOf(history, "interventions", key));
      return [edit(() => openTobacco({ is, row })), erase("Delete", "Delete this intervention?", {}, send)];
    }
    const key = row.EhrMeasureEventNum ?? 0;
    const send = () => assessments.remove(key, etagOf(history, "ehrmeasureevents", key));
    const blocked = rights.missing("EhrMeasureEventEdit");
    return [edit(() => openTobacco({ is, row })), erase("Delete", "Delete this assessment?", blocked, send)];
  };
  const openTobacco = ({ is, row }: Pick<TobaccoRow, "is" | "row">) => {
    if (is === "medication") openMedication((row as { MedicationPatNum?: number }).MedicationPatNum ?? 0);
    else if (is === "intervention") {
      const key = (row as { InterventionNum?: number }).InterventionNum ?? 0;
      show(<InterventionPanel PatNum={PatNum} number={key} />, `intervention ${key}`);
    } else {
      const key = (row as { EhrMeasureEventNum?: number }).EhrMeasureEventNum ?? 0;
      show(<AssessmentPanel PatNum={PatNum} number={key} />, `assessment ${key}`);
    }
  };
  const notes = [
    { name: "Med Urgent", text: Patient.MedUrgNote, isUrgent: true },
    { name: "Medical Summary", text: PatientNote.Medical },
    { name: "Medical History, does not show in the Chart", text: PatientNote.MedicalComp },
    { name: "Service Notes", text: PatientNote.Service },
  ];

  return (
    <>
      {paper}
      <PageHead
        title="Medical"
        about={lastChanged && `Last entry or change ${shortDate(inPractice(lastChanged).day)}`}
        actions={
          <>
            {dictation.isOffered && <Button {...dictation.button}>Dictate</Button>}
            <MenuButton icon="more" iconOnly iconAfter={undefined} entries={more}>
              More for the medical history
            </MenuButton>
          </>
        }
      />
      {dictation.isOffered && <ConsentLine PatNum={PatNum} patient={own ? nameOf(own) : ""} />}
      {isReconciling && (
        <div className={styles.above}>
          <Reconcile PatNum={PatNum} onClose={() => setReconciling(false)} />
        </div>
      )}
      <div className={styles.body}>
        <div className={styles.info}>
          <Card
            title="Medical Info"
            isFlush
            actions={
              <Button icon="edit" onPress={() => show(<InfoPanel PatNum={PatNum} />, "medical info")}>
                Edit
              </Button>
            }
          >
            <dl className={styles.notes}>
              {notes.map(({ name, text, isUrgent }) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd className={isUrgent && text ? styles.urgent : undefined}>
                    {text || <span className={styles.quiet}>Nothing entered</span>}
                  </dd>
                </div>
              ))}
            </dl>
            <div className={styles.foot}>
              <CheckField
                label="Premedicate (PAC or other)"
                checked={premed ?? Patient.Premed}
                onChange={(is) => void changePremed(is)}
              />
            </div>
          </Card>
        </div>
        <div className={`${styles.column} ${styles.lists}`}>
          <ListCard
            title="Allergies"
            head="Allergy"
            rows={allergyRows(true)}
            hidden={hiddenOf("allergies", "Inactive", allergyRows(false))}
            empty={
              history.Allergies.length > 0
                ? "None is active."
                : mayWait
                  ? "Nothing is entered in the chart."
                  : "Nothing is entered: not asked yet."
            }
            note={fromForms("Allergies")}
            add={adds.allergy}
            columns={[
              { head: "Reaction", show: reactionOf },
              { head: "Status", isShort: true, show: (one) => (one.StatusIsActive ? "Active" : "Inactive") },
            ]}
            about={(one) => {
              const key = one.AllergyNum ?? 0;
              const send = () => allergies.remove(key, etagOf(history, "allergies", key));
              return {
                key,
                name: allergyName(one),
                look:
                  one.StatusIsActive &&
                  !saysNoAllergies(
                    one.Description ?? "",
                    one.Reaction ?? "",
                    noneNum > 0 && one.AllergyDefNum === noneNum,
                  )
                    ? "danger"
                    : undefined,
                onOpen: () => openAllergy(key),
                menu: [
                  edit(() => openAllergy(key)),
                  ...(isOther(one.Description)
                    ? [{ text: "Convert", ...mayAllergy, onSelect: () => openAllergy(key) }]
                    : []),
                  takeAway("Delete", `the allergy ${allergyName(one)}`, mayAllergy, send),
                ],
              };
            }}
          />
          <ListCard
            title="Medications"
            head="Medication"
            rows={medicationRows(true)}
            hidden={hiddenOf("medications", "Discontinued", medicationRows(false))}
            empty="No medications are entered."
            note={fromForms("Medications")}
            add={adds.medication}
            columns={[
              { head: "Notes for Patient", show: (one) => one.PatNote },
              { head: "Notes", show: (one) => names.generic(one.MedicationNum)?.Notes },
              { head: "Status", isShort: true, show: (one) => (isTaken(one, today) ? "Active" : "Inactive") },
              ...(hasSource ? [{ head: "Source", isShort: true, show: sourceOf }] : []),
            ]}
            about={(one) => {
              const key = one.MedicationPatNum ?? 0;
              const etag = etagOf(history, "medicationpats", key);
              return {
                key,
                name: medicationName(one, names),
                onOpen: () => openMedication(key),
                menu: [
                  edit(() => openMedication(key)),
                  ...(isTaken(one, today)
                    ? [
                        {
                          text: "Stop Today",
                          ...mayMedication,
                          ...(one.DateStop === today && { why: "It ends today already." }),
                          onSelect: () => void stopToday(key, medicationName(one, names), one.DateStop ?? null, etag),
                        },
                      ]
                    : []),
                  takeAway(
                    "Remove",
                    `the medication ${medicationName(one, names)} with its patient notes`,
                    mayMedication,
                    () => medications.remove(key, etag),
                  ),
                ],
              };
            }}
            foot={
              <div className={styles.foot}>
                <span>Current Meds Documented today</span>
                <Segments
                  label="Current Meds Documented today"
                  value={isDocumented ? "Yes" : "No"}
                  segments={[
                    { value: "Yes", text: "Yes" },
                    { value: "No", text: "No" },
                  ]}
                  onChange={(value) => void document(value === "Yes")}
                />
              </div>
            }
          />
          <ListCard
            title="Problems"
            head="Problem"
            rows={problemRows(true)}
            hidden={hiddenOf("problems", "Inactive", problemRows(false))}
            empty="No problems are entered."
            note={fromForms("Problems")}
            add={adds.problem}
            columns={[
              { head: "Patient Note", show: (one) => one.PatNote },
              { head: "Status", isShort: true, show: (one) => one.ProbStatus },
            ]}
            about={(one) => {
              const key = one.DiseaseNum ?? 0;
              const name = names.problem(one.DiseaseDefNum);
              const onOpen = () => openProblem(key, one.DiseaseDefNum);
              return {
                key,
                name: name || "MISSING PROBLEM",
                onOpen,
                menu: [
                  edit(onOpen),
                  ...(isOther(name) ? [{ text: "Convert", ...mayProblem, onSelect: onOpen }] : []),
                  takeAway("Delete", `the problem ${name || "MISSING PROBLEM"}`, mayProblem, () =>
                    problems.remove(key, etagOf(history, "diseases", key)),
                  ),
                ],
              };
            }}
          />
          {FamilyHealths && (
            <ListCard
              title="Family Health History"
              head="Relationship"
              rows={FamilyHealths}
              empty="Nothing is entered about the family."
              add={adds.family}
              columns={[
                { head: "Name", show: (one) => one.PersonName },
                { head: "Problem", show: (one) => names.problem(one.DiseaseDefNum) },
              ]}
              about={(one) => {
                const key = one.FamilyHealthNum ?? 0;
                const onOpen = () => show(<RelativePanel PatNum={PatNum} number={key} />, `relative ${key}`);
                return {
                  key,
                  name: one.Relationship ?? "",
                  look: "plain",
                  onOpen,
                  menu: [
                    edit(onOpen),
                    erase("Delete", "Delete this entry?", {}, () =>
                      relatives.remove(key, etagOf(history, "familyhealths", key)),
                    ),
                  ],
                };
              }}
            />
          )}
        </div>
        <div className={`${styles.column} ${styles.rest}`}>
          <ListCard
            title="Vital Signs"
            head="Date"
            most={5}
            // The latest is what one looks for.
            rows={history.Vitalsigns.toReversed()}
            empty="No vital signs are entered."
            add={adds.vitals}
            columns={vitalsColumns}
            about={(one) => {
              const key = one.VitalsignNum ?? 0;
              const onOpen = () => show(<VitalsPanel PatNum={PatNum} number={key} />, `vital signs ${key}`);
              return {
                key,
                name: shortDate(one.DateTaken) || "No date",
                look: "plain",
                note: one.Documentation,
                onOpen,
                menu: [
                  edit(onOpen),
                  erase("Delete", "Delete these vital signs?", {}, () =>
                    vitals.remove(key, etagOf(history, "vitalsigns", key)),
                  ),
                ],
              };
            }}
          />
          {Tobacco && (
            <TobaccoCard
              status={smokingStatus(history)}
              assessed={lastAssessed?.date}
              rows={tobacco}
              add={isBlocked(tobaccoBlocked) ? undefined : adds.assessment.onPress}
              onOpen={openTobacco}
              menu={tobaccoMenu}
            />
          )}
          {!Tobacco && isPrefOn(lists.Prefs, "ShowFeatureEhr") && <Loading>Reading tobacco use</Loading>}
        </div>
      </div>
    </>
  );
}

function TobaccoCard({
  status,
  assessed,
  rows,
  add,
  onOpen,
  menu,
}: {
  status: string;
  assessed: string | undefined;
  rows: readonly TobaccoRow[];
  add: (() => void) | undefined;
  onOpen: (row: TobaccoRow) => void;
  menu: (row: TobaccoRow) => MenuEntry[];
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    <Card
      title="Tobacco Use"
      isFlush
      actions={
        add && (
          <Button icon="add" onPress={add}>
            Assessment
          </Button>
        )
      }
    >
      <dl className={styles.notes}>
        <div>
          <dt>Current Smoking Status</dt>
          <dd>{[status, assessed && `assessed ${assessed}`].filter(Boolean).join(" · ")}</dd>
        </div>
      </dl>
      {rows.length > 0 && (
        <div className={styles.all}>
          <Button kind="subtle" icon={isOpen ? "up" : "down"} onPress={() => setOpen(!isOpen)}>
            {isOpen ? "Hide assessments and interventions" : `Assessments and interventions ${rows.length}`}
          </Button>
        </div>
      )}
      {isOpen && (
        <ul className={styles.events}>
          {rows.map((one) => (
            <li key={one.key}>
              <button type="button" className={`${styles.open} ${styles.plain}`} onClick={() => onOpen(one)}>
                {`${one.date} ${one.text}`}
              </button>
              <MenuButton kind="subtle" icon="more" iconOnly iconAfter={undefined} head={one.date} entries={menu(one)}>
                {`More for ${one.date} ${one.text}`}
              </MenuButton>
              <span className={styles.quiet}>{[one.kind, one.note].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
