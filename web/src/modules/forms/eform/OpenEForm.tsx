// SPDX-License-Identifier: AGPL-3.0-or-later
// Opens an eForm, a stored one or a new one. The patient is opened first, and nothing of the form shows before.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ask } from "../../../api/client";
import { useLists } from "../../../app/lists";
import { anyModule, blockedOpening, useOpening } from "../../../app/opening";
import { troubleOf } from "../../../app/problems";
import { useWhose } from "../../../app/whose";
import { Empty, Failed, Loading } from "../../../ui/States";
import { refusedText } from "../reading";
import { newForm, type Opened, openedOf } from "./draft";
import { EFormFill } from "./EFormFill";
import { type Family, familyOf } from "./family";
import { forget, type Handed, passedOn } from "./handed";

export type WantedEForm = { EFormNum: number; PatNum: number | null } | { EFormDefNum: number; PatNum: number };

export function OpenEForm({ wanted }: { wanted: WantedEForm }) {
  const { PatNum } = wanted;
  const memory = useQueryClient();
  const EFormNum = "EFormNum" in wanted ? wanted.EFormNum : 0;
  const [handed] = useState(() => passedOn(memory, EFormNum));
  useEffect(() => forget(memory), [memory]);
  // Nobody has left it since it was saved, so nobody opens it again.
  if (handed) return <GoesOn {...handed} />;
  return PatNum ? <OfPatient wanted={wanted} PatNum={PatNum} /> : <Whose wanted={wanted} />;
}

function GoesOn({ opened, family }: Handed) {
  const { lists, error, refetch } = useLists("Defs", "Prefs");
  useWhose(opened.head.PatNum, "patient-forms");
  if (error) return <Refused error={error} onRetry={refetch} />;
  return lists ? <EFormFill start={opened} family={family} lists={lists} isToHand /> : <Loading />;
}

function Refused({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const refusal = refusedText(error);
  if (refusal)
    return (
      <Empty title={refusal.title}>
        <p>{refusal.text}</p>
      </Empty>
    );
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title={title} request={request} onRetry={onRetry}>
      <p>{text}</p>
    </Failed>
  );
}

/** Reads something once: what somebody types on must not change below their hands. */
function useOnce<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<{ value: T } | { error: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const now = useRef(load);
  now.current = load;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt is another read
  useEffect(() => {
    const stop = new AbortController();
    setState(null);
    now.current(stop.signal).then(
      (value) => !stop.signal.aborted && setState({ value }),
      (error: unknown) => !stop.signal.aborted && setState({ error }),
    );
    return () => stop.abort();
  }, [attempt]);
  return {
    value: state && "value" in state ? state.value : null,
    error: state && "error" in state ? state.error : null,
    retry: () => setAttempt((count) => count + 1),
  };
}

const read = async (EFormNum: number, signal: AbortSignal): Promise<Opened> => {
  const { data, etag } = await ask("getEFormWhole", { Path: { EFormNum } }, { signal });
  return openedOf(data, etag);
};

/** The address names no patient, as in an old link: the form itself says whose it is. */
function Whose({ wanted }: { wanted: WantedEForm }) {
  const { history } = useRouter();
  const EFormNum = "EFormNum" in wanted ? wanted.EFormNum : 0;
  const { value, error, retry } = useOnce((signal) => read(EFormNum, signal));
  const PatNum = value?.head.PatNum;
  useEffect(() => {
    if (PatNum) history.replace(`/forms/${EFormNum}?Is=eForm&PatNum=${PatNum}`);
  }, [PatNum, EFormNum, history]);
  if (error) return <Refused error={error} onRetry={retry} />;
  if (value && !PatNum)
    return (
      <Empty title="This form is nobody's">
        <p>It isn't matched to a patient yet. Use the Windows app for it.</p>
      </Empty>
    );
  return <Loading>Reading the form</Loading>;
}

function OfPatient({ wanted, PatNum }: { wanted: WantedEForm; PatNum: number }) {
  const { isOpen, blocked, error, retry } = useOpening(PatNum, anyModule);
  useWhose(PatNum, "patient-forms");
  if (blocked) {
    const { title, text } = blockedOpening(blocked);
    return (
      <Empty title={title}>
        <p>{text}</p>
      </Empty>
    );
  }
  if (error) return <Refused error={error} onRetry={retry} />;
  return isOpen ? <Start wanted={wanted} PatNum={PatNum} /> : <Loading />;
}

const nobody: Family = { people: [], insurances: [] };
/** Only where the form asks for one of them. `null`: it couldn't be read, and all the other questions can be answered still. */
async function familyFor({ fields, head }: Opened, signal: AbortSignal): Promise<Family | null> {
  if (!fields.some(({ FieldType }) => FieldType === "PatientList" || FieldType === "InsPick")) return nobody;
  const inputs = { Path: { PatNum: head.PatNum }, Query: { ForForm: true } };
  return ask("getInsPlansToChoose", inputs, { signal }).then(
    ({ data }) => familyOf(data),
    () => null,
  );
}

function Start({ wanted, PatNum }: { wanted: WantedEForm; PatNum: number }) {
  const { history } = useRouter();
  const { lists, error: listError, refetch } = useLists("Defs", "Prefs");
  const { value, error, retry } = useOnce(async (signal) => {
    const fill = async (EFormDefNum: number) =>
      newForm((await ask("fillEForm", { Body: { EFormDefNum, PatNum } }, { signal })).data, PatNum);
    const opened = "EFormNum" in wanted ? await read(wanted.EFormNum, signal) : await fill(wanted.EFormDefNum);
    return { opened, family: await familyFor(opened, signal) };
  });
  const opened = value?.opened;
  /** The address names another patient than the form does: then that one is opened, before anything of it shows. */
  const other = opened && opened.head.PatNum !== PatNum ? opened : null;
  useEffect(() => {
    if (!other) return;
    const whose = other.head.PatNum ? `&PatNum=${other.head.PatNum}` : "";
    history.replace(`/forms/${other.EFormNum}?Is=eForm${whose}`);
  }, [other, history]);
  if (error ?? listError) return <Refused error={error ?? listError} onRetry={error ? retry : refetch} />;
  if (!value || !lists || other) return <Loading>Reading the form</Loading>;
  return <EFormFill start={value.opened} family={value.family} lists={lists} />;
}
