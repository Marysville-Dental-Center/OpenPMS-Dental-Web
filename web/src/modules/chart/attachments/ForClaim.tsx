// SPDX-License-Identifier: AGPL-3.0-or-later
// Attachments for the Claim (FormProcedureAttachments in the Windows app): the pictures and the words that the payers want for a procedure, chosen
// before there is a claim. Anybody who works on it may prepare them, as a draft; only the procedure's provider completes them, and until then a claim
// with this procedure isn't sent. So it says at the top whom the claim waits for. It stands on the procedure's page, where the alert leads, and in a
// panel for Edit Procedure and after a completion.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { ApiError, ask, currentSession } from "../../../api/client";
import { useInPractice } from "../../../app/clock";
import { Inside } from "../../../app/Inside";
import { NarrativeField } from "../../../app/Narrative";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { hasFeature } from "../../../app/picking/server";
import { troubleOf } from "../../../app/problems";
import { isCancelled } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, timeText } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import { useKeys } from "../../../ui/keys";
import { Section } from "../../../ui/Panel";
import { Segments } from "../../../ui/Segments";
import type { Lists } from "../lists";
import { dayOf } from "../rows";
import { numberingOf, showTooth } from "../teeth";
import {
  beginning,
  bodyOf,
  type Choice,
  type Entry,
  entryOf,
  type Facts,
  familyOf,
  fitting,
  groupsOf,
  isChanged,
  isEdited,
  isWaiting,
  kindsText,
  needsOf,
  placeText,
  savedAs,
} from "./choice";
import styles from "./ForClaim.module.css";

export const title = "Attachments for the Claim";

/** The provider whom the signed-in user is, or null. */
export const myProvNum = (lists: Pick<Lists, "user">): number | null =>
  lists.user(currentSession()?.User.UserNum)?.ProvNum || null;

/** "01/01/2027 12:58 PM" in the practice: the API says it in universal time. */
export function useMoment(): (time: string | null | undefined) => string {
  const inPractice = useInPractice();
  return (time) => {
    if (!time) return "";
    const { day, minutes } = inPractice(time);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
}

const query = "attachmentsForClaim";
const keptOf = async (ProcNum: number, signal?: AbortSignal) =>
  ask("getProcedureAttachments", { Path: { ProcNum } }, signal ? { signal } : {});

/** Of each procedure what the payers want and what is chosen. What the procedure itself is may be closed to somebody who only sends claims. */
export function useEntries(ProcNums: readonly number[]) {
  // Each opening reads them anew, whatever stands beside it. They are read again after a save in any of them.
  const [opening] = useState(() => crypto.randomUUID());
  return useQuery({
    queryKey: [query, opening, ProcNums],
    gcTime: 0,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async ({ signal }): Promise<{ entries: readonly Entry[]; PatNum: number; ProcCode: string }> => {
      const facts = ask("listProcedures", { Query: { ProcNums: [...ProcNums] } }, { signal }).then(
        ({ data }) => data.Items as readonly Facts[],
        () => [],
      );
      const answers = await Promise.all(ProcNums.map((ProcNum) => keptOf(ProcNum, signal)));
      const known = await facts;
      const entries = answers.map(({ data, etag }) =>
        entryOf(data, etag, known.find(({ ProcNum }) => ProcNum === data.ProcNum) ?? null),
      );
      const { PatNum = 0, ProcCode = "" } = answers[0]?.data ?? {};
      return { entries: beginning(entries), PatNum, ProcCode };
    },
  });
}

/** What stands around the form: a panel, or a page. */
export interface Frame {
  children: ReactNode;
  message: ReactNode;
  buttons: ReactNode;
  isUnsaved: boolean;
}

export function ForClaim({
  entries: read,
  lists,
  parts,
  frame,
  onDone,
}: {
  /** At least one. */
  entries: readonly Entry[];
  lists: Lists;
  /** Of `getCapabilities`. */
  parts: Parameters<typeof hasFeature>[0];
  frame: (within: Frame) => ReactNode;
  /** All that one can do here is done. */
  onDone: () => void;
}) {
  const memory = useQueryClient();
  const tell = useTell();
  const question = useAsk();
  const completedAt = useMoment();
  const { missingAny } = useRights();
  const putting = useSave("putProcedureAttachments");
  const completing = useSave("completeProcedureAttachments");
  const [entries, setEntries] = useState(read);
  const [parted, setParted] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState(() => (read.find(isWaiting) ?? read[0])?.ProcNum ?? 0);
  const [isRunning, setRunning] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);

  const me = myProvNum(lists);
  const groups = groupsOf(entries, parted);
  const group = groups.find((one) => one.some(({ ProcNum }) => ProcNum === chosen)) ?? groups[0] ?? [];
  const first = group[0];
  const isUnsaved = entries.some((one) => isEdited(one) && isChanged(one));
  useUnsaved(isUnsaved);
  /** What was saved shows in Edit Procedure too, and where else these stand. */
  const stale = () => {
    for (const one of ["getProcedureAttachments", query]) void memory.invalidateQueries({ queryKey: [one] });
  };
  // Read again: it takes the place of what nobody has changed here. Who has typed keeps the version with which they began.
  useEffect(() => {
    setEntries((before) =>
      before.map((one) => (isEdited(one) ? one : (read.find(({ ProcNum }) => ProcNum === one.ProcNum) ?? one))),
    );
  }, [read]);

  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  const placeOf = ({ facts }: Entry) => placeText(facts, (tooth) => showTooth(tooth, numbering));
  const nameOf = (own: readonly Entry[]): string => {
    const [one] = own;
    const codes = [...new Set(own.map(({ kept }) => kept.ProcCode || "Procedure"))].join(", ");
    return [codes, one && placeOf(one)].filter(Boolean).join(", ");
  };
  const providerOf = ({ kept }: Entry): string => lists.provider(kept.ProvNum)?.Abbr || "the procedure's provider";
  const put = (ProcNum: number, next: Entry) =>
    setEntries((before) => before.map((one) => (one.ProcNum === ProcNum ? next : one)));
  const choose = (change: Partial<Choice>) => {
    const own = new Set(group.map(({ ProcNum }) => ProcNum));
    setTrouble(null);
    setEntries((before) => before.map((one) => (own.has(one.ProcNum) ? { ...one, ...change } : one)));
  };

  // ---- Saves --------------------------------------------------------------------------------------------------------------------------

  /** The reason, in words, and with it what the API has now: a choice that somebody has made here stays over it. */
  const refused = async (entry: Entry, error: unknown): Promise<string | null> => {
    if (isCancelled(error)) return null;
    const { title: what, text } = troubleOf(error);
    const code = error instanceof ApiError ? error.code : "";
    const isOld = error instanceof ApiError && error.status === 412;
    let more = "";
    if (isOld || ["attachments_missing", "not_needed", "not_procedure_provider"].includes(code))
      try {
        const { data, etag } = await keptOf(entry.ProcNum);
        put(entry.ProcNum, isEdited(entry) ? { ...entry, kept: data, etag } : entryOf(data, etag, entry.facts));
        if (code === "attachments_missing" && data.Missing.length > 0)
          more = `Still missing: ${kindsText(data.Missing)}.`;
      } catch {
        // What was refused is said all the same.
      }
    if (isOld)
      return `${nameOf([entry])}: somebody else has changed these attachments meanwhile, and nothing was saved. ${
        isEdited(entry)
          ? "Your choice still stands here: saved now it takes the place of theirs."
          : "What they have chosen stands here now."
      }`;
    // The kinds in words, in place of their letters in what the API says.
    return `${nameOf([entry])}: ${[what, more || text].filter(Boolean).join(". ")}`.replaceAll("..", ".");
  };
  /** What is chosen for one, if that differs from what the API has. Null when it was refused. */
  const keep = async (entry: Entry, troubles: string[]): Promise<Entry | null> => {
    if (!isChanged(entry)) return entry;
    const saved = await putting.save(
      { Path: { ProcNum: entry.ProcNum }, Body: bodyOf(entry) },
      // newest: it is the version that one began with, or that one was told of
      { etag: entry.etag },
    );
    if (saved.ok) {
      const next = savedAs(entry, saved.data, saved.etag);
      put(entry.ProcNum, next);
      return next;
    }
    const why = await refused(entry, saved.error);
    if (why) troubles.push(why);
    return null;
  };
  const during = async (work: (troubles: string[]) => Promise<boolean>) => {
    if (isRunning) return;
    setRunning(true);
    setTrouble(null);
    const troubles: string[] = [];
    // A read that is on its way may be from before the save.
    await memory.cancelQueries({ queryKey: [query] });
    try {
      const isDone = await work(troubles);
      if (troubles.length > 0) setTrouble(troubles.join(" "));
      if (isDone) onDone();
    } finally {
      setRunning(false);
      stale();
    }
  };
  const saveDraft = () =>
    during(async (troubles) => {
      let isAll = true;
      for (const entry of entries.filter(isChanged)) isAll = (await keep(entry, troubles)) !== null && isAll;
      if (isAll)
        tell({
          kind: "done",
          text: entries.every(({ kept }) => kept.ProvNum === me)
            ? "The draft is saved. The claim waits until you complete it."
            : "The draft is saved. Its provider completes it.",
        });
      return isAll;
    });
  const mayComplete = (one: Entry) =>
    me === one.kept.ProvNum && one.kept.State !== "NotNeeded" && (isWaiting(one) || isChanged(one));
  const complete = () =>
    during(async (troubles) => {
      const done = new Set<number>();
      for (const entry of group.filter(mayComplete)) {
        const now = await keep(entry, troubles);
        if (!now) break;
        const saved = await completing.save({ Path: { ProcNum: now.ProcNum } }, { etag: now.etag });
        if (!saved.ok) {
          const why = await refused(now, saved.error);
          if (why) troubles.push(why);
          break;
        }
        put(now.ProcNum, savedAs(now, saved.data, saved.etag));
        done.add(now.ProcNum);
      }
      if (done.size < group.filter(mayComplete).length) return false;
      tell({ kind: "done", text: `Completed: ${nameOf(group)}.` });
      const next = entries.find((one) => !done.has(one.ProcNum) && isWaiting(one) && mayComplete(one));
      if (next) setChosen(next.ProcNum);
      return !next && !entries.some((one) => !done.has(one.ProcNum) && isEdited(one) && isChanged(one));
    });
  /** After a picture was taken: what the API suggests now, where nobody has chosen anything here. */
  const refresh = () =>
    during(async (troubles) => {
      try {
        await memory.refetchQueries({ queryKey: [query], type: "active" }, { throwOnError: true });
      } catch (error) {
        const { title: what, text } = troubleOf(error);
        troubles.push(`${what}. ${text}`);
      }
      return false;
    });

  const mayNotSave = blockedText(missingAny(["ChartModule", "ClaimSend"]));
  const hasChanges = entries.some(isChanged);
  const whyNotSave = mayNotSave ?? (hasChanges ? undefined : "Nothing was changed.");
  useKeys([{ keys: "Ctrl+S", does: "Save Draft", run: () => void (!whyNotSave && saveDraft()) }]);
  if (!first) return null;

  const family = familyOf(first);
  const isFamily = family !== "" && entries.filter((one) => familyOf(one) === family).length > 1;
  const part = (is: boolean) => {
    const next = new Set(parted);
    if (is) next.add(family);
    else next.delete(family);
    const joined = groupsOf(entries, next).find((one) => one.includes(first));
    if (!is && (joined?.length ?? 0) < 2)
      return void question({
        title: "These can't be shared",
        text: "These procedures have different pictures or narratives. Make them the same to share them, or keep them separate.",
        yes: "OK",
      });
    setParted(next);
  };

  const { kept } = first;
  const isMine = me !== null && me === kept.ProvNum;
  const isNew = group.some(isChanged);
  const Missing = [...new Set(group.flatMap((one) => one.kept.Missing))];
  const needs = needsOf(group);
  const wantsNarrative = group.some((one) => one.kept.Requirements.some(({ Required }) => Required.includes("03")));
  const whyNotComplete = !isMine
    ? `Only ${providerOf(first)} can complete them: the procedure is theirs. Save Draft keeps your choice for them.`
    : group.some(mayComplete)
      ? mayNotSave && isNew
        ? mayNotSave
        : undefined
      : "They are completed already.";
  const state =
    kept.State === "Completed" ? (
      <Bar kind={isNew ? "warning" : "done"}>
        {`${[
          "Completed",
          kept.CompletedByUserNum && `by ${lists.user(kept.CompletedByUserNum)?.UserName ?? "a user who is gone"}`,
          completedAt(kept.DateTimeCompleted),
        ]
          .filter(Boolean)
          .join(" ")}. ${
          isNew
            ? `Saved as it stands now, it waits for ${isMine ? "you" : providerOf(first)} again, and so does the claim.`
            : "The claim doesn't wait for it."
        }`}
      </Bar>
    ) : (
      <Bar kind={isMine ? "warning" : "info"}>
        {isMine
          ? "A claim with this procedure is held until you have completed these."
          : `Waiting for ${providerOf(first)}. A claim with this procedure is held until they have completed these. You can prepare them with Save Draft.`}
      </Bar>
    );
  const chosenFor = { For: hasFeature(parts, "/patients", "ProcedureImages") ? "Procedure" : "Claim" } as const;
  const day = dayOf(first.facts?.ProcDate);

  return frame({
    isUnsaved,
    message: trouble && (
      <Bar kind="danger" onClose={() => setTrouble(null)}>
        {trouble}
      </Bar>
    ),
    buttons: (
      <>
        <Button
          kind="primary"
          busy={isRunning}
          onPress={() => void complete()}
          {...(whyNotComplete && { why: whyNotComplete })}
        >
          Complete
        </Button>
        <Button busy={isRunning} onPress={() => void saveDraft()} {...(whyNotSave && { why: whyNotSave })}>
          Save Draft
        </Button>
      </>
    ),
    children: (
      <div className={styles.whole}>
        {groups.length > 1 && (
          <Segments
            label="Procedures"
            value={group[0]?.ProcNum ?? 0}
            segments={groups.map((one) => ({
              value: one[0]?.ProcNum ?? 0,
              text: `${nameOf(one)}${one.every(isWaiting) ? "" : " (completed)"}`,
            }))}
            onChange={setChosen}
          />
        )}
        <Section title={[nameOf(group), day && shortDate(day)].filter(Boolean).join(" · ")}>
          {state}
          {isFamily && (
            <CheckField label="Separately for each procedure" checked={parted.has(family)} onChange={part} />
          )}
          {needs.length > 0 && (
            <dl className={styles.needs}>
              {needs.map(([payer, words]) => (
                <div key={payer}>
                  <dt>{payer}</dt>
                  <dd>{words}</dd>
                </div>
              ))}
            </dl>
          )}
          {isNew ? (
            <p className={styles.quiet}>What is still missing is looked at with Save Draft and Complete.</p>
          ) : (
            Missing.length > 0 && <p>{`Still missing: ${kindsText(Missing)}.`}</p>
          )}
        </Section>
        <Section
          title={first.DocNums.length === 0 ? "Pictures, none chosen" : `Pictures, ${first.DocNums.length} chosen`}
          actions={
            <Button busy={isRunning} onPress={() => void refresh()}>
              Refresh
            </Button>
          }
        >
          {kept.State === "Needed" && first.begun.DocNums.length > 0 && !isEdited(first) && (
            <p className={styles.quiet}>
              Ticked for you: the newest bitewing, periapical and panoramic of these teeth from the last 12 months. Look
              at them: they count once they are saved.
            </p>
          )}
          {kept.PatNum && (
            <Inside
              id="image-ticks"
              key={group.map(({ ProcNum }) => ProcNum).join()}
              PatNum={kept.PatNum}
              chosenFor={chosenFor}
              ticked={first.DocNums}
              readOnly={Boolean(mayNotSave)}
              onTicked={(DocNums) => choose({ DocNums })}
            />
          )}
        </Section>
        <NarrativeField
          label={`Narrative in the provider's own words${wantsNarrative ? "" : " (optional)"}`}
          value={first.Narrative}
          readOnly={Boolean(mayNotSave)}
          onChange={(text) => choose({ Narrative: fitting(text) })}
        />
      </div>
    ),
  });
}
