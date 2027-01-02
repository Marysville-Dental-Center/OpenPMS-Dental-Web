// SPDX-License-Identifier: AGPL-3.0-or-later
// Import Ins Plans (834): one chooses the file of an employer or a payer, sees its members, and then imports them (docs/pages/plan-import.md).
import { type DragEvent, useMemo, useRef, useState } from "react";
import { useLists } from "../../../app/lists";
import { PatientField } from "../../../app/PatientField";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, Facts, PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Status } from "../../../ui/Mark";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { type Coverage, type Member, readMembers } from "../members/file";
import * as rules from "../members/match";
import { type Choices, findMatches, type Result, useImport } from "../members/useImport";
import { Foot, Needs, useGoToAccount, wordsFor } from "../parts";

export default function PlanImport() {
  const { missing } = useRights();
  const { needs } = missing("InsPlanEdit");
  if (needs) return <Needs title="Import Ins Plans" permission={String(needs)} />;
  return <Import />;
}

interface File834 {
  name: string;
  members: Member[];
  plans: number;
  matches: rules.Matches;
}

function Import() {
  const [file, setFile] = useState<File834 | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [isReading, setReading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const read = async (given: File | undefined) => {
    if (!given) return;
    setWrong(null);
    setReading(true);
    try {
      const text = await given.text().catch(() => null);
      if (text === null)
        return setWrong(`${given.name} can't be read. It may have been moved, or opened by another program.`);
      const found = readMembers(text);
      if ("fault" in found) return setWrong(`${given.name}: ${found.fault}`);
      setFile({ name: given.name, ...found, matches: await findMatches(found.members) });
    } catch (error) {
      setWrong(error instanceof Error && error.constructor === Error ? error.message : wordsFor(error));
    } finally {
      setReading(false);
    }
  };
  if (file) return <Preview key={file.name} file={file} onClose={() => setFile(null)} />;
  const drop = (event: DragEvent) => {
    event.preventDefault();
    void read(event.dataTransfer.files[0]);
  };
  return (
    <div className={styles.page}>
      <PageHead title="Import Ins Plans" about="834 files of employers and payers" />
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      <section
        className={styles.drop}
        aria-label="File"
        onDragOver={(event) => event.preventDefault()}
        onDrop={drop}
        aria-busy={isReading}
      >
        {isReading ? (
          <Loading>Reading the file</Loading>
        ) : (
          <>
            <strong>Choose an 834 file, or drop it here</strong>
            <p className={styles.quiet}>You see its members first. Nothing is imported before you say so.</p>
            <Button kind="primary" onPress={() => input.current?.click()}>
              Choose File
            </Button>
          </>
        )}
        <input
          ref={input}
          type="file"
          hidden
          aria-label="834 file"
          onChange={(event) => {
            void read(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </section>
    </div>
  );
}

interface Row {
  key: string;
  member: Member;
  coverage: Coverage | null;
}
const rowKey = ({ key }: Row) => key;
const relations: Partial<Record<Member["relation"], string>> = {
  Self: "Subscriber",
  HandicapDep: "Handicapped dependent",
  SignifOther: "Significant other",
  LifePartner: "Life partner",
};

function Preview({ file: { name, members, plans, matches }, onClose }: { file: File834; onClose: () => void }) {
  const ask = useAsk();
  const { open, close } = useSidePanel();
  const { lists } = useLists("Prefs");
  const prefs = lists?.Prefs;
  const isOn = (pref: string, usual: boolean) => {
    const value = prefs?.find(({ PrefName }) => PrefName === pref)?.ValueString;
    return value === undefined ? usual : value === "1";
  };
  const [given, setGiven] = useState<Partial<Choices>>({});
  const choices: Choices = {
    doesDrop: given.doesDrop ?? isOn("Ins834DropExistingPatPlans", false),
    createsPatients: given.createsPatients ?? isOn("Ins834IsPatientCreate", true),
    createsEmployers: given.createsEmployers ?? isOn("Ins834IsEmployerCreate", true),
  };
  /** By the place in the file. */
  const [chosen, setChosen] = useState<ReadonlyMap<number, number>>(new Map());
  const { run, progress } = useImport();
  const [result, setResult] = useState<Result | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const savePrefs = useSave("savePreferences").save;
  useUnsaved(progress !== null, {
    question: {
      title: "Leave while the import is under way?",
      text: "Stay on this page until all are done.",
      yes: "Leave",
      no: "Stay",
    },
  });

  const shown = result ? members.filter(({ num }) => result.left.has(num)) : members;
  const rows = useMemo(
    (): Row[] =>
      shown.flatMap((member): Row[] =>
        member.coverages.length === 0
          ? [{ key: `${member.num}`, member, coverage: null }]
          : member.coverages.map((coverage, at) => ({ key: `${member.num} ${at}`, member, coverage })),
      ),
    [shown],
  );
  const who = (member: Member) => rules.whoIs(member, matches, chosen);
  const unknown = shown.filter((member) => who(member).is === "nobody").length;
  const several = shown.filter((member) => who(member).is === "several").length;
  const count = `${shown.length} ${shown.length === 1 ? "member" : "members"}`;

  const start = async () => {
    setWrong(null);
    const { doesDrop, createsPatients } = choices;
    const isNew = unknown > 0 && createsPatients;
    try {
      const done = await run(shown, chosen, choices, () =>
        ask({
          title: `Import ${count}?`,
          text: [
            doesDrop && "Insurance plans for patients will be automatically replaced with the new plans.",
            isNew && `New patients: ${unknown}.`,
            unknown > 0 && !createsPatients && `Skipped, as nobody has this name and birth date: ${unknown}.`,
            several > 0 && `Skipped, as several patients have this name and birth date: ${several}.`,
            "A long file can take 10 minutes or more. It is best imported when the office is closed. Stay on this page until it is done.",
          ]
            .filter(Boolean)
            .join("\n"),
          yes: "Import",
          isCareful: true,
        }).then((isSure) => {
          // The choices are kept for the next file. Refused, the import goes on all the same.
          if (isSure && prefs) {
            const Items = [
              ["Ins834DropExistingPatPlans", given.doesDrop] as const,
              ["Ins834IsPatientCreate", given.createsPatients] as const,
              ["Ins834IsEmployerCreate", given.createsEmployers] as const,
            ].flatMap(([PrefName, is]) => {
              // Only what somebody ticked here: another computer may have another last choice by now.
              if (is === undefined) return [];
              const old = prefs.find((one) => one.PrefName === PrefName)?.ValueString ?? null;
              const ValueString = is ? "1" : "0";
              return old === ValueString ? [] : [{ PrefName, ValueString, ValueOld: old }];
            });
            if (Items.length > 0) void savePrefs({ Body: { Items } });
          }
          return isSure;
        }),
      );
      if (done) setResult(done);
    } catch (error) {
      setWrong(`Nothing was imported. ${wordsFor(error)}`);
    }
  };
  const choose = (member: Member) =>
    open(
      <ChoosePatient
        member={member}
        onClose={close}
        onChoose={(PatNum) => {
          const next = new Map(chosen);
          if (PatNum === null) next.delete(member.num);
          else next.set(member.num, PatNum);
          setChosen(next);
          close();
        }}
      />,
      { name: `member ${member.num}` },
    );

  const goToAccount = useGoToAccount();
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const columns = ((): readonly Column<Row>[] => {
    const less = isNarrow && { isExtra: true };
    const least = isUpright && { isExtra: true };
    const whoText = ({ member }: Row) => {
      const found = who(member);
      return found.is === "one" ? String(found.PatNum) : found.is === "several" ? "Multiple" : "Unknown";
    };
    return [
      {
        id: "name",
        head: "Name",
        width: 120,
        grow: 2,
        text: ({ member }) => rules.nameOf(member),
        look: () => ({ isBold: true }),
      },
      {
        id: "birth",
        head: "Birthdate",
        width: 84,
        text: ({ member }) => shortDate(member.person.Birthdate),
        sortBy: ({ member }) => member.person.Birthdate ?? null,
      },
      { id: "ssn", head: "SSN", width: 88, ...less, text: ({ member }) => rules.ssnText(member) },
      {
        id: "patient",
        head: "PatNum",
        width: 84,
        text: whoText,
        show: (row) => (who(row.member).is === "one" ? whoText(row) : <Status kind="attention">{whoText(row)}</Status>),
      },
      {
        id: "from",
        head: "Date Begin",
        width: 84,
        text: ({ coverage }) => shortDate(coverage?.from),
        sortBy: ({ coverage }) => coverage?.from ?? null,
      },
      {
        id: "to",
        head: "Date Term",
        width: 84,
        ...least,
        text: ({ coverage }) => shortDate(coverage?.to),
        sortBy: ({ coverage }) => coverage?.to ?? null,
      },
      {
        id: "relation",
        head: "Relation",
        width: 84,
        ...less,
        text: ({ member }) => relations[member.relation] ?? member.relation,
      },
      { id: "subscriber", head: "SubscriberID", width: 96, ...least, text: ({ member }) => member.subscriberId },
      { id: "group", head: "GroupNum", width: 80, ...less, text: ({ member }) => member.groupNum },
      { id: "payer", head: "Payer", width: 110, grow: 1, text: ({ member }) => member.payer },
    ];
  })();
  const check = (which: keyof Choices, label: string) => (
    <CheckField
      label={label}
      checked={choices[which]}
      readOnly={progress !== null}
      onChange={(is) => setGiven({ ...given, [which]: is })}
    />
  );
  return (
    <div className={styles.page}>
      <PageHead
        title={name}
        about={`${members.length} members, ${plans} ${plans === 1 ? "plan" : "plans"}`}
        actions={
          <>
            <Button onPress={onClose} {...(progress && { why: "The import is under way." })}>
              {result ? "Another file" : "Cancel"}
            </Button>
            {shown.length > 0 && (
              <Button kind="primary" busy={progress !== null} onPress={() => void start()}>
                {`Import ${count}`}
              </Button>
            )}
          </>
        }
      />
      {progress && (
        <Bar kind="info">{`${progress.done} of ${progress.of} done. Stay on this page until all are done.`}</Bar>
      )}
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {result && <Done result={result} />}
      {shown.length > 0 && (
        <>
          <Card title="Options">
            <div className={styles.checks}>
              {check("doesDrop", "Drop all existing patient plans when importing new plans")}
              {check(
                "createsEmployers",
                "Automatically create new employers when importing plans for unknown employers",
              )}
              {check("createsPatients", "Automatically create new patients when importing plans for unknown patients")}
            </div>
          </Card>
          <div className={styles.list} aria-busy={progress !== null}>
            <Grid
              label={result ? "Members who were not imported" : "Members of the file"}
              rows={rows}
              columns={columns}
              rowKey={rowKey}
              startsCompact
              onOpen={({ member }) => !progress && choose(member)}
              menu={([row]) => {
                if (!row) return [];
                const found = who(row.member);
                return [
                  {
                    text: "Choose the patient",
                    icon: "person",
                    keys: "Enter",
                    onSelect: () => choose(row.member),
                    ...(progress && { why: "The import is under way." }),
                  },
                  {
                    text: "Go to Account",
                    icon: "account",
                    onSelect: () => found.is === "one" && goToAccount(found.PatNum),
                    ...(found.is !== "one" && { why: "It is not known which patient this is." }),
                  },
                ];
              }}
            />
          </div>
          <Foot>
            <span>
              <strong>{shown.length}</strong> {shown.length === 1 ? "member" : "members"}
            </span>
            {unknown > 0 && <Status kind="attention">{`${unknown} unknown`}</Status>}
            {several > 0 && <Status kind="attention">{`${several} who fit several patients`}</Status>}
          </Foot>
        </>
      )}
    </div>
  );
}

function ChoosePatient({
  member,
  onChoose,
  onClose,
}: {
  member: Member;
  onChoose: (PatNum: number | null) => void;
  onClose: () => void;
}) {
  const [PatNum, setPatNum] = useState<number | null>(null);
  return (
    <Panel
      title={`Who is ${rules.nameOf(member)}?`}
      onClose={onClose}
      buttons={
        <Button kind="primary" onPress={() => onChoose(PatNum)}>
          {PatNum === null ? "By name and birth date" : "Use this patient"}
        </Button>
      }
    >
      <div className={styles.stack}>
        <Facts
          facts={[
            { name: "Birthdate", value: shortDate(member.person.Birthdate) },
            { name: "SSN", value: rules.ssnText(member) },
            { name: "SubscriberID", value: member.subscriberId },
          ]}
        />
        <PatientField label="Patient" value={PatNum} canBeNone onChange={setPatNum} />
      </div>
    </Panel>
  );
}

function Done({ result: { counts, refused, contradictions, isStopped } }: { result: Result }) {
  return (
    <Card title="Done">
      <div className={styles.stack} role="status">
        {isStopped && (
          <Bar kind="danger">
            The server did not answer, so the rest was not tried. Import the members that are left once it is back.
          </Bar>
        )}
        <Facts facts={rules.countLines(counts)} />
        {contradictions.length > 0 && (
          <>
            <p>
              The file differs from the insurance plan of these patients. Their insurance was not changed. Check it, and
              change the plan in Family if the file is right:
            </p>
            <ul className={styles.lines}>
              {contradictions.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </>
        )}
        {refused.length > 0 && (
          <>
            <p>Not imported:</p>
            <ul className={styles.lines}>
              {refused.map((text, at) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: two may have the same name and the same reason
                <li key={at}>{text}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Card>
  );
}
