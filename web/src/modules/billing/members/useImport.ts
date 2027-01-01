// SPDX-License-Identifier: AGPL-3.0-or-later
// Writes the members of an enrollment file one after the other: the patient, the employer, and the coverage.

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { useTimeAt } from "../../../app/clock";
import { isInDoubt, type Saved, useSave } from "../../../app/saving";
import { wordsFor } from "../parts";
import type { Member } from "./file";
import * as rules from "./match";

const mayBeThere =
  "no answer came, so this member may be saved in part or whole. Look at the patient before you import the member again.";
const atOnce = 1000;
/** Names and birth dates go in the body, never in an address. */
export async function findMatches(members: readonly Member[]): Promise<Map<string, number[]>> {
  const asked = new Map(
    members.flatMap((member) => {
      const key = rules.keyOf(member);
      return key ? [[key, member] as const] : [];
    }),
  );
  const all = [...asked];
  const matches = new Map<string, number[]>();
  for (let at = 0; at < all.length; at += atOnce) {
    const part = all.slice(at, at + atOnce);
    const { data } = await ask("searchPatients", {
      Body: {
        Members: part.map(([, { person }]) => ({
          LName: person.LName,
          FName: person.FName,
          Birthdate: person.Birthdate ?? null,
        })),
      },
    });
    // A server that doesn't know the question answers something else. That is never "nobody".
    if (data.Matches?.length !== part.length) throw new Error("The server could not say which patients these are.");
    part.forEach(([key], index) => {
      matches.set(key, data.Matches?.[index]?.PatNums ?? []);
    });
  }
  return matches;
}

export interface Choices {
  doesDrop: boolean;
  createsPatients: boolean;
  createsEmployers: boolean;
}
export interface Result {
  counts: rules.Counts;
  /** "Demo, Ines: the reason" */
  refused: string[];
  contradictions: string[];
  /** Who was not imported, by the place in the file. */
  left: ReadonlySet<number>;
  /** The server didn't answer, so the rest was not tried. */
  isStopped: boolean;
}

/** The file has the day alone, and the API wants a moment, with the offset of the practice's clocks: the beginning of that day. */
const withMoment = <Given extends { DateTimeDeceased?: string | null }>(
  given: Given,
  timeAt: ReturnType<typeof useTimeAt>,
): Given => (given.DateTimeDeceased ? { ...given, DateTimeDeceased: timeAt(given.DateTimeDeceased, 0) } : given);

/** What was answered; a refusal, or no answer at all, ends this member. */
function answered<N extends keyof Operations>(saved: Saved<N>): { data: Operations[N]["Answer"] } {
  if (!saved.ok) throw saved.error;
  return saved;
}

export function useImport() {
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null);
  const isRunning = useRef(false);
  const timeAt = useTimeAt();
  const isHere = useRef(true);
  // Without an answer the page is held under a question, and the very same goes again: nobody is made twice.
  const { save: createPatient } = useSave("createPatient", { record: "the new patient" });
  const { save: updatePatient } = useSave("updatePatient");
  const { save: replaceRaces } = useSave("replacePatientRaces", { record: "the patient's races" });
  const { save: createEmployer } = useSave("createEmployer", { record: "the employer" });
  const { save: importMember } = useSave("importInsPlanMember", {
    record: "the member's insurance",
    words: { done: "saved", again: "Save again" },
  });
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  /** Null: another one is under way, or `confirm` said no. */
  const run = useCallback(
    async (
      members: readonly Member[],
      chosen: ReadonlyMap<number, number>,
      { doesDrop, createsPatients, createsEmployers }: Choices,
      confirm: () => Promise<boolean>,
    ): Promise<Result | null> => {
      if (isRunning.current) return null;
      isRunning.current = true;
      try {
        if (!(await confirm())) return null;
        setProgress({ done: 0, of: members.length });
        // Somebody may have added one of them since the list was shown.
        const matches = await findMatches(members);
        let counts = rules.noCounts;
        const refused: string[] = [];
        const contradictions: string[] = [];
        const left = new Set<number>();
        const employers = new Map<string, Schemas["Employer"][]>();
        let isStopped = false;
        const add = (name: keyof rules.Counts) => {
          counts = { ...counts, [name]: counts[name] + 1 };
        };

        const writePatient = async (member: Member): Promise<number | null> => {
          const who = rules.whoIs(member, matches, chosen);
          if (who.is === "several" || (who.is === "nobody" && !createsPatients)) return null;
          const email = member.person.Email ?? "";
          if (who.is === "nobody") {
            const { data } = answered(await createPatient({ Body: withMoment(rules.newPatient(member), timeAt) }));
            const PatNum = data.PatNum ?? 0;
            add("created");
            if (email && !data.Email) add("emailsLeftOut");
            // A later member of the file can be the same person.
            const own = rules.keyOf(member);
            if (own) matches.set(own, [PatNum]);
            return PatNum;
          }
          const { PatNum } = who;
          const before = await ask("getPatient", { Path: { PatNum } });
          const changes = rules.changesFor(member, before.data);
          if (changes) {
            const { data } = answered(
              await updatePatient(
                {
                  Path: { PatNum },
                  Body: {
                    ...withMoment(changes, timeAt),
                    SameForFamily: [],
                    Source: "Ins834",
                    WhenEmailTaken: "LeaveOut",
                  },
                },
                { etag: before.etag },
              ),
            );
            if (changes.Email && data.Email !== changes.Email) add("emailsLeftOut");
          }
          if (member.races) answered(await replaceRaces({ Body: { PatNum, CdcrecCodes: [...member.races] } }));
          add("updated");
          return PatNum;
        };
        const writeEmployer = async ({ employer }: Member): Promise<number | null> => {
          if (!createsEmployers || !employer?.EmpName) return null;
          const name = employer.EmpName.toLowerCase();
          let all = employers.get(name);
          if (!all) {
            all = [...(await ask("listEmployers", { Query: { EmpName: employer.EmpName, Limit: 1000 } })).data.Items];
            employers.set(name, all);
          }
          const found = rules.employerFor(employer, all);
          if (found !== null) return found;
          const { data } = answered(await createEmployer({ Body: { ...employer, Source: "Ins834" } }));
          all.push(data);
          add("employers");
          return data.EmployerNum ?? null;
        };
        const write = async (member: Member): Promise<boolean> => {
          if (!member.payer) {
            refused.push(`${rules.nameOf(member)}: the file does not name the payer.`);
            return false;
          }
          const PatNum = await writePatient(member);
          if (PatNum === null) return false;
          const EmployerNum = await writeEmployer(member);
          if (member.coverages.length === 0 && !doesDrop) return true;
          const { data } = answered(
            await importMember({
              Body: rules.coverageBody(member, PatNum, EmployerNum, doesDrop),
            }),
          );
          const added = rules.addCoverages(counts, data);
          counts = added.counts;
          if (added.contradiction)
            contradictions.push(`${rules.nameOf(member)}, ${member.payer}: ${added.contradiction}`);
          return true;
        };

        for (const [at, member] of members.entries()) {
          let isDone = false;
          if (!isStopped) {
            try {
              isDone = await write(member);
            } catch (error) {
              const why = isInDoubt(error) ? mayBeThere : wordsFor(error);
              refused.push(`${rules.nameOf(member)}: ${why}`);
              // Else the next one can be fine.
              isStopped = !(error instanceof ApiError) || error.status >= 500 || error.status < 400;
            }
          }
          if (!isDone) {
            left.add(member.num);
            add("skipped");
          }
          if (isHere.current) setProgress({ done: at + 1, of: members.length });
        }
        return { counts, refused, contradictions, left, isStopped };
      } finally {
        isRunning.current = false;
        if (isHere.current) setProgress(null);
      }
    },
    [createPatient, updatePatient, replaceRaces, createEmployer, importMember, timeAt],
  );
  return { run, progress };
}
