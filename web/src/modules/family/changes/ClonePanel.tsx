// SPDX-License-Identifier: AGPL-3.0-or-later
// A second chart of the same patient, for another specialty or clinic.
import { useMemo, useState } from "react";
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { mayHaveGone } from "../../../app/open";
import { useUnsaved } from "../../../app/panel";
import { usePatient } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { ChoiceField, Fields } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Empty, Loading } from "../../../ui/States";
import { FamilyPanel, faultText, type Given, NotNow, type OfPatient } from "../insurance/FamilyPanel";
import { age, clinic, date, provider } from "../words";
import { ActPanel } from "./ActPanel";
import styles from "./Changes.module.css";
import { clinicsOf, noSpecialty, type Specialty, specialtiesFor, usedBy } from "./changes";

const title = "Add a clone";

export const ClonePanel = (given: OfPatient) => (
  <FamilyPanel {...given} title={title}>
    {(loaded) => <Loaded {...loaded} />}
  </FamilyPanel>
);

function Loaded(given: Given) {
  const { answer, lists, onClose } = given;
  const more = useLists("Userods", "UserClinics");
  // Which clinic has which specialty.
  const links = useApi(
    "listDefLinks",
    { Query: { LinkType: "ClinicSpecialty", Limit: 1000 } },
    { old: { types: ["deflink.*"] } },
  );
  const error = more.error ?? links.error;
  const { session } = useSession();
  const { UserNum } = session.User;
  const specialties = useMemo(() => {
    if (!more.lists || !links.data) return undefined;
    const { Userods, UserClinics } = more.lists;
    const user = Userods.find((one) => one.UserNum === UserNum);
    const clinics = lists.hasClinics ? clinicsOf(user, lists.all("Clinics"), UserClinics) : null;
    return specialtiesFor(usedBy(answer.Clones), lists.all("Defs"), links.data.data.Items, clinics);
  }, [more.lists, links.data, lists, answer.Clones, UserNum]);
  if (specialties?.length) return <Form {...given} specialties={specialties} />;
  return (
    <Panel title={title} onClose={onClose}>
      {specialties ? (
        <Empty title="No clone can be added.">
          <p>{noSpecialty}</p>
        </Empty>
      ) : error ? (
        <NotNow
          error={error}
          onRetry={() => {
            if (more.error) more.refetch();
            if (links.error) void links.refetch();
          }}
        />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function Form({ answer, lists, onScreen, onClose, specialties }: Given & { specialties: readonly Specialty[] }) {
  const { PatNum, Family, MemberFacts, Clones: clones = [] } = answer;
  const patient = Family.Members.find((one) => one.PatNum === PatNum);
  // A clone has its name in capitals, so the original says it.
  const named = clones[0] ?? patient ?? {};
  const usual = Number(lists.text("PracticeDefaultProv"));
  // The practice's default may be hidden by now. It is taken all the same, so it has to be seen.
  const providers = useMemo(
    () =>
      lists
        .all("Providers")
        .filter((one) => !one.IsHidden || one.ProvNum === usual)
        .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
        .map((one) => ({ value: one.ProvNum, text: provider(lists, one.ProvNum), isHidden: one.IsHidden })),
    [lists, usual],
  );
  const [PriProv, setPriProv] = useState<number | null>(usual || providers.find((one) => !one.isHidden)?.value || null);
  const [DefNum, setDefNum] = useState(specialties[0]?.DefNum ?? 0);
  const ClinicNums = specialties.find((one) => one.DefNum === DefNum)?.ClinicNums ?? [];
  const [typed, setClinic] = useState<number | null>(null);
  const ClinicNum = typed !== null && ClinicNums.includes(typed) ? typed : null;
  const [fault, setFault] = useState<string | null>(null);
  const create = useSave("createPatientClone", {
    record: "the clone",
    isAnswer: (error) => error.problem.PatNumClone !== undefined,
  });
  const { select } = usePatient();
  const tell = useTell();
  const [first] = useState({ PriProv, DefNum });
  const isChosen = PriProv !== first.PriProv || DefNum !== first.DefNum || typed !== null;
  useUnsaved(isChosen && !create.isSaving);

  const change = (what: () => void) => {
    setFault(null);
    what();
  };
  const act = async () => {
    if (!PriProv) return setFault("Invalid Primary Provider selected.");
    if (lists.hasClinics && ClinicNum === null) return setFault("A Clinic is required in order to create a clone.");
    const made = await create.save(
      {
        Path: { PatNum },
        Body: { PriProv, ClinicNum: ClinicNum || null, SpecialtyDefNum: DefNum || null },
      },
      { screens: [onScreen.screen] },
    );
    const there = made.ok
      ? made.data.PatNum
      : made.error instanceof ApiError
        ? made.error.problem.PatNumClone
        : undefined;
    if (!there && !made.ok && mayHaveGone(made.error)) onScreen.reread();
    if (!there) return setFault(made.ok ? "The clone was made." : faultText(made.error));
    onClose();
    tell(
      made.ok
        ? { kind: "done", text: "The clone was made, and is the selected patient now." }
        : {
            kind: "danger",
            text: "The clone was made, but its insurance could not be copied. Click Sync, in the menu of Patient clones, to copy it.",
          },
    );
    await select(there);
  };
  const facts = MemberFacts.find((one) => one.PatNum === PatNum);
  return (
    <ActPanel
      title={title}
      word="Clone"
      isBusy={create.isSaving}
      fault={fault}
      onAct={() => void act()}
      onClose={onClose}
    >
      <Bar kind="info">A clone is a second chart of the same patient, for another specialty or clinic.</Bar>
      <Facts
        facts={[
          { name: "Last Name", value: named.LName ?? "" },
          { name: "First Name", value: named.FName ?? "" },
          { name: "Preferred", value: named.Preferred ?? "" },
          { name: "Middle Initial", value: named.MiddleI ?? "" },
          {
            name: "Birthdate, Age",
            value:
              !patient?.Birthdate && typeof facts?.AgeYears === "number" ? (
                <MaskedBirthdate PatNum={clones[0]?.PatNum ?? PatNum} age={age(facts)} />
              ) : (
                [date(patient?.Birthdate), age(facts ?? {})].filter(Boolean).join(", ")
              ),
          },
        ]}
      />
      <ChoiceField
        label="Specialty"
        value={DefNum}
        choices={specialties.map((one) => ({ value: one.DefNum, text: one.name }))}
        onChange={(value) => change(() => setDefNum(value))}
      />
      <Fields>
        <PickField
          label="Primary Provider"
          value={PriProv}
          choices={providers}
          none="Choose a provider"
          required
          onChange={(value) => change(() => setPriProv(value))}
        />
        {lists.hasClinics && (
          <PickField
            label="Clinic"
            value={ClinicNum}
            choices={ClinicNums.map((value) => ({ value, text: value ? clinic(lists, value) : "Unassigned" }))}
            none="Choose a clinic"
            required
            onChange={(value) => change(() => setClinic(value))}
          />
        )}
      </Fields>
      <p className={styles.quiet}>
        Insurance is copied too. Later changes go over with Sync, in the menu of Patient clones.
      </p>
    </ActPanel>
  );
}

/** The age is told, the date only to who may see it and asks for it. It is kept as long as the panel is open. */
function MaskedBirthdate({ PatNum, age: years }: { PatNum: number; age: string }) {
  const { may } = useRights();
  const tell = useTell();
  const show = useSave("showPatientField", { isAside: true });
  const [seen, setSeen] = useState<string | null>(null);
  const view = async () => {
    const shown = await show.save({ Path: { PatNum }, Body: { Field: "Birthdate", Place: "CloneAdd" } });
    if (shown.ok) setSeen(date(shown.data.Birthdate));
    else tell({ kind: "danger", text: faultText(shown.error) });
  };
  return (
    <>
      {`${seen ?? "xx/xx/xxxx"}, ${years} `}
      {may("PatientDOBView") && (
        <Button kind="link" busy={show.isSaving} onPress={() => (seen ? setSeen(null) : void view())}>
          {seen ? "Hide" : "View"}
          <span className="only-read"> birthdate</span>
        </Button>
      )}
    </>
  );
}
