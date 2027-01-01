// SPDX-License-Identifier: AGPL-3.0-or-later
// Decision support for one patient: which of the practice's rules hold now, what there is to read, and what was given (FormCDSIntervention,
// FormEhrEduResourcesPat). Before something is saved the rules show by themselves (app/decisions.tsx).
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { ask as readNow } from "../../api/client";
import { useInPractice, useNow, useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { NotRead } from "../../app/NotRead";
import { useTell } from "../../app/notice";
import { nameOf, usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { useSession } from "../../app/session";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { shortDate, timeText } from "../../ui/dates";
import { Panel, Section } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import { askedOf, fits, linkOf, type Patients, type Resource } from "./fitting";
import styles from "./Support.module.css";

const kindRights = {
  Problem: "ProblemCDS",
  Medication: "MedicationCDS",
  RxNorm: "MedicationCDS",
  Allergy: "AllergyCDS",
} as const;
const most = { Limit: 1_000 };

export function SupportPanel({ PatNum, onClose }: { PatNum: number; onClose: () => void }) {
  const { rows } = usePatients([PatNum]);
  const { data, error, refetch } = usePatient(PatNum);
  return (
    <Panel title="Decision support" about={rows?.[0] && nameOf(rows[0])} onClose={onClose}>
      {data ? (
        <>
          <Rules PatNum={PatNum} of={data} />
          <Reading PatNum={PatNum} of={data} />
        </>
      ) : error ? (
        <NotRead error={error} onRetry={refetch} />
      ) : (
        <Loading />
      )}
      <Given PatNum={PatNum} />
    </Panel>
  );
}

/** All that rules and links look at. */
function usePatient(PatNum: number): { data: Patients | undefined; error: unknown; refetch: () => void } {
  const { day } = useNow();
  const { lists, error: wrong, refetch } = useLists("Medications");
  const history = useApi("getMedicalHistory", { Path: { PatNum } });
  const tobacco = useApi(
    "listEhrMeasureEvents",
    { Query: { PatNum, EventType: "TobaccoUseAssessed", ...most } },
    { old: { types: ["ehrmeasureevent.*"], PatNum } },
  );
  const labs = useApi("listLabResults", { Query: { PatNum, ...most } }, { old: { types: ["labresult.*"] } });
  const ehrLabs = useApi("listEhrLabResults", { Query: { PatNum, ...most } }, { old: { types: ["ehrlab.*"], PatNum } });
  const all = [history, tobacco, labs, ehrLabs];
  const data = useMemo((): Patients | undefined => {
    if (!lists || !history.data || !tobacco.data || !labs.data || !ehrLabs.data) return undefined;
    const { Problems, Medications, Allergies } = history.data.data;
    return {
      problems: Problems,
      medications: Medications,
      allergies: Allergies,
      tobacco: new Set(
        tobacco.data.data.Items.filter((one) => one.CodeSystemResult === "SNOMEDCT").map(
          (one) => one.CodeValueResult ?? "",
        ),
      ),
      labs: labs.data.data.Items,
      loincs: new Set(ehrLabs.data.data.Items.map((one) => one.ObservationIdentifierID ?? "")),
      rxOf: (number) => lists.Medications.find((one) => one.MedicationNum === number)?.RxCui || undefined,
      today: day,
    };
  }, [lists, history.data, tobacco.data, labs.data, ehrLabs.data, day]);
  return {
    data,
    error: wrong ?? all.find((one) => one.error && !one.data)?.error ?? null,
    refetch: () => {
      refetch();
      for (const one of all) if (one.error) void one.refetch();
    },
  };
}

function Rules({ PatNum, of }: { PatNum: number; of: Patients }) {
  const { UserNum } = useSession().session.User;
  const rights = useApi("listCDSPermissions", { Query: { UserNum } }, { old: { types: ["cdspermission.*"] } });
  const own = rights.data?.data.Items[0];
  const Items = own?.ShowCDS ? askedOf(of).filter(({ Kind }) => own[kindRights[Kind as keyof typeof kindRights]]) : [];
  const answer = useApi(
    "matchEhrTriggers",
    { Body: { PatNum, Items: Items.slice(0, 200) } },
    { isOn: Items.length > 0, old: { types: ["ehrtrigger.*"] } },
  );
  const rules = [
    ...new Map(
      (answer.data?.data.Items ?? [])
        .flatMap((one) => one.Rules)
        .map((rule) => [rule.EhrTrigger.EhrTriggerNum, rule] as const),
    ).values(),
  ];
  const trouble = (!rights.data && rights.error) || (!answer.data && answer.error);
  return (
    <Section title="The practice's rules">
      {trouble ? (
        <NotRead
          error={trouble}
          onRetry={() => {
            void rights.refetch();
            if (answer.error) void answer.refetch();
          }}
        />
      ) : !rights.data || (Items.length > 0 && !answer.data) ? (
        <Loading />
      ) : !own?.ShowCDS ? (
        <p className={styles.quiet}>The practice hasn't chosen you to see them (Setup, EHR, CDS Users).</p>
      ) : rules.length === 0 ? (
        <p className={styles.quiet}>None holds for what is recorded now.</p>
      ) : (
        <ul className={styles.list}>
          {rules.map(({ EhrTrigger, InterventionMessage }) => (
            <li key={EhrTrigger.EhrTriggerNum}>
              <strong className={styles.text}>{InterventionMessage.trim()}</strong>
              {EhrTrigger.Instructions && <p className={styles.text}>{EhrTrigger.Instructions}</p>}
              {EhrTrigger.Bibliography && <p className={styles.quiet}>{EhrTrigger.Bibliography}</p>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Reading({ PatNum, of }: { PatNum: number; of: Patients }) {
  const memory = useQueryClient();
  const tell = useTell();
  const answer = useApi("listEduResources", { Query: most }, { old: { types: ["eduresource.*"] } });
  const { lists } = useLists("DiseaseDefs", "Medications");
  const { day, minutes } = useNow();
  const timeAt = useTimeAt();
  const { save, isSaving } = useSave("createEhrMeasureEvent", { record: "the note that it was given" });
  const fitting = (answer.data?.data.Items ?? []).filter((one) => fits(one, of));
  const aboutOf = (one: Resource) =>
    one.DiseaseDefNum
      ? `Problem: ${lists?.DiseaseDefs.find((each) => each.DiseaseDefNum === one.DiseaseDefNum)?.DiseaseName ?? ""}`
      : one.MedicationNum
        ? `Medication: ${lists?.Medications.find((each) => each.MedicationNum === one.MedicationNum)?.MedName ?? ""}`
        : one.SmokingSnoMed
          ? "Tobacco Use Assessment"
          : `Lab Results: ${one.LabResultName ?? ""}`;
  const give = async (one: Resource) => {
    const Body = {
      DateTEvent: timeAt(day, minutes),
      EventType: "EducationProvided" as const,
      PatNum,
      MoreInfo: one.ResourceUrl ?? "",
    };
    const saved = await save({ Body });
    void memory.invalidateQueries({ queryKey: ["listEhrMeasureEvents"] });
    tell(saved.ok ? { kind: "done", text: "Noted as given" } : { kind: "danger", text: troubleOf(saved.error).title });
  };
  return (
    <Section title="To read, for this patient">
      {!answer.data ? (
        answer.error ? (
          <NotRead error={answer.error} onRetry={() => void answer.refetch()} />
        ) : (
          <Loading />
        )
      ) : fitting.length === 0 ? (
        <p className={styles.quiet}>None of the practice's links fits (Setup, EHR, Educational Resources).</p>
      ) : (
        <ul className={styles.list}>
          {fitting.map((one) => {
            const link = linkOf(one.ResourceUrl);
            return (
              <li key={one.EduResourceNum}>
                <strong>{aboutOf(one)}</strong>
                {link ? (
                  <a href={link} target="_blank" rel="noreferrer noopener">
                    {one.ResourceUrl}
                  </a>
                ) : (
                  <p className={styles.quiet}>{`${one.ResourceUrl ?? ""} is no address of the web.`}</p>
                )}
                <Button busy={isSaving} onPress={() => void give(one)}>
                  Given to the patient
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function Given({ PatNum }: { PatNum: number }) {
  const memory = useQueryClient();
  const ask = useAsk();
  const tell = useTell();
  const inPractice = useInPractice();
  const { missing } = useRights();
  const { save } = useSave("deleteEhrMeasureEvent");
  const answer = useApi(
    "listEhrMeasureEvents",
    { Query: { PatNum, EventType: "EducationProvided", ...most } },
    { old: { types: ["ehrmeasureevent.*"], PatNum } },
  );
  const rows = (answer.data?.data.Items ?? []).toSorted((one, other) =>
    (other.DateTEvent ?? "").localeCompare(one.DateTEvent ?? ""),
  );
  const when = (time: string | null | undefined) => {
    if (!time) return "";
    const { day, minutes } = inPractice(time);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
  const erase = async (one: (typeof rows)[number]) => {
    const isSure = await ask({
      title: "Delete this entry?",
      text: `${when(one.DateTEvent)}: ${one.MoreInfo ?? ""}`,
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const Path = { EhrMeasureEventNum: one.EhrMeasureEventNum ?? 0 };
    try {
      const { data: now, etag } = await readNow("getEhrMeasureEvent", { Path });
      // Only what stood in the question is deleted.
      if (now.MoreInfo !== one.MoreInfo || now.DateTEvent !== one.DateTEvent) {
        tell({ kind: "danger", text: "Someone else has changed this just now. Look at it, and delete it again." });
        return void memory.invalidateQueries({ queryKey: ["listEhrMeasureEvents"] });
      }
      const saved = await save({ Path }, { etag: etag ?? undefined });
      if (!saved.ok) throw saved.error;
    } catch (error) {
      tell({ kind: "danger", text: troubleOf(error).title });
    }
    void memory.invalidateQueries({ queryKey: ["listEhrMeasureEvents"] });
  };
  return (
    <Section title="Given before">
      {!answer.data ? (
        answer.error ? (
          <NotRead error={answer.error} onRetry={() => void answer.refetch()} />
        ) : (
          <Loading />
        )
      ) : rows.length === 0 ? (
        <p className={styles.quiet}>Nothing yet.</p>
      ) : (
        <ul className={styles.list}>
          {rows.map((one) => (
            <li key={one.EhrMeasureEventNum}>
              <strong>{when(one.DateTEvent)}</strong>
              <p className={styles.quiet}>{one.MoreInfo}</p>
              <Button kind="subtle" {...missing("EhrMeasureEventEdit")} onPress={() => void erase(one)}>
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
