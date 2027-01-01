// SPDX-License-Identifier: AGPL-3.0-or-later
// Opens Edit patient: reads somebody who is there, or starts somebody new, who is given up again when nobody saves.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useClinicHere } from "../../../app/clinicHere";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { Empty, Failed, Loading } from "../../../ui/States";
import { NotAuthorized, useLock } from "../lock";
import { definitions, noBillingTypes } from "./choices";
import { EditPatient, type Shell, type ShellProps } from "./EditPatient";
import { type EditLists, editListNames } from "./lists";
import type { SectionName } from "./sections";
import { type Opened, useFamilyScreen } from "./usePatientForm";

/** Somebody who is there; a new member of a family; or a new patient, with what was typed in the search. All of it stays in memory. */
export type Who =
  | { PatNum: number; section?: SectionName }
  | { JoinPatNum: number }
  | { isNew: true; LName?: string; FName?: string; Birthdate?: string; ClinicNum?: number };

interface Given {
  shell: Shell;
  /** Of the headings: 3 in a panel, 2 on a page. */
  level?: 2 | 3;
  /** After the save, when the form is gone and has nothing any more that isn't saved. */
  onSaved: (PatNum: number) => void;
}

const bodyOf = (who: Exclude<Who, { PatNum: number }>, worksIn: number): Operations["startPatient"]["Body"] => {
  if ("JoinPatNum" in who) return { From: "FamilyModule", JoinPatNum: who.JoinPatNum };
  const { isNew, ...typed } = who;
  return { From: "SelectPatient", ...(worksIn && { ClinicNum: worksIn }), ...typed };
};

export function OpenPatient({ who, ...given }: Given & { who: Who }) {
  const { lists, error, refetch } = useLists(...editListNames);
  const lock = useLock("PatientEdit");
  const worksIn = useClinicHere();
  const title = "PatNum" in who ? "Edit patient" : "New patient";
  const without = (children: ReactNode) =>
    given.shell({ title, message: null, isSaving: false, isUnsaved: false, children });
  if (lock) return without(<NotAuthorized lock={lock} />);
  if (!lists || lock === undefined)
    return without(error ? <NoAnswer error={error} onRetry={() => void refetch()} /> : <Loading />);
  if (definitions(lists, "BillingTypes", 0).length === 0)
    return without(<Failed title="The patient cannot be edited now.">{<p>{noBillingTypes}</p>}</Failed>);
  const shared = { ...given, lists, without };
  if (!("PatNum" in who) && worksIn === undefined) return without(<Loading />);
  return "PatNum" in who ? (
    <Existing {...shared} PatNum={who.PatNum} begin={who.section} />
  ) : (
    <Started {...shared} who={who} worksIn={worksIn ?? 0} />
  );
}

type Shared = Given & { lists: EditLists; without: (children: ReactNode) => ReactNode };

function NoAnswer({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title="The patient cannot be shown now." request={request} onRetry={onRetry}>
      <p>{[title, text].filter(Boolean).join(". ")}</p>
    </Failed>
  );
}

const isGone = (error: unknown) =>
  error instanceof ApiError && error.status === 404 && error.code !== "operation_not_allowed";

/** In the words of the Family module. */
const Gone = () => (
  <Empty title="No patient">
    <p>Selected patient has been deleted by another workstation.</p>
  </Empty>
);

function Existing({
  PatNum,
  lists,
  without,
  shell,
  onSaved,
  level = 3,
  isNew = false,
  onNowSaved,
  begin,
}: Shared & { PatNum: number; begin?: SectionName | undefined; isNew?: boolean; onNowSaved?: () => void }) {
  const tell = useTell();
  const [isSaved, setSaved] = useState(false);
  const [first, setFirst] = useState<Opened>();
  // Read anew each time it opens: one that is in memory may be from before.
  const now = useApi("getPatientEdit", { Path: { PatNum } }, { opens: PatNum, isOn: !first });
  const { data, isFetchedAfterMount, isFetching } = now;
  useEffect(() => {
    if (data && isFetchedAfterMount && !isFetching) setFirst((before) => before ?? data);
  }, [data, isFetchedAfterMount, isFetching]);
  // Not before the form is gone, or it would ask whether to leave it.
  const done = useRef(onSaved);
  done.current = onSaved;
  useEffect(() => {
    if (isSaved) done.current(PatNum);
  }, [isSaved, PatNum]);

  if (isSaved) return without(<Loading>Saved</Loading>);
  // A new patient's row has this status until it is saved.
  if (!isNew && (isGone(now.error) || first?.data.Patient.PatStatus === "Deleted")) return without(<Gone />);
  if (!first)
    return without(now.isError ? <NoAnswer error={now.error} onRetry={() => void now.refetch()} /> : <Loading />);
  return (
    <EditPatient
      first={first}
      lists={lists}
      isNew={isNew}
      level={level}
      begin={begin}
      shell={(props) => <Noted {...props} shell={shell} />}
      onSaved={(_, notes) => {
        // The form of a new one leads to another page, which says nothing of the save.
        if (isNew) tell({ kind: "done", text: "The new patient was saved." });
        // What didn't go as wanted stays until somebody has read it.
        if (notes.length > 0) tell({ kind: "danger", text: notes.join("\n") });
        onNowSaved?.();
        setSaved(true);
      }}
    />
  );
}

/** Nobody leaves what isn't saved without being asked. */
function Noted({ shell, ...props }: ShellProps & { shell: Shell }) {
  useUnsaved(props.isUnsaved);
  return shell(props);
}

/** The patient is made at once, so that referrals can be added; until the save nothing lists this patient. */
function Started({ who, worksIn, ...shared }: Shared & { who: Exclude<Who, { PatNum: number }>; worksIn: number }) {
  const start = useSave("startPatient", { record: "the new patient" });
  const cancel = useSave("cancelNewPatient");
  const familyScreen = useFamilyScreen();
  const [PatNum, setPatNum] = useState<number>();
  const [error, setError] = useState<unknown>();
  const now = useRef({ isHere: false, isStarted: false, PatNum: 0, isSaved: false });
  const begin = async () => {
    const state = now.current;
    state.isStarted = true;
    setError(undefined);
    const made = await start.save({ Body: bodyOf(who, worksIn) });
    if (!made.ok) {
      state.isStarted = false;
      setError(made.error);
      return;
    }
    state.PatNum = made.data.PatNum ?? 0;
    setPatNum(state.PatNum);
    if (!state.isHere) giveUp();
  };
  /** However it closes: Cancel, Escape, another page. */
  const giveUp = () => {
    const state = now.current;
    if (!state.PatNum || state.isSaved) return;
    void cancel.save({ Path: { PatNum: state.PatNum } }, { screens: familyScreen() });
    state.PatNum = 0;
  };
  const latest = useRef({ begin, giveUp });
  latest.current = { begin, giveUp };
  useEffect(() => {
    const state = now.current;
    state.isHere = true;
    if (!state.isStarted) void latest.current.begin();
    return () => {
      state.isHere = false;
      // React may take a part away and bring it back at once; then it is still here in the next moment.
      setTimeout(() => {
        if (!state.isHere) latest.current.giveUp();
      });
    };
  }, []);
  if (error) return shared.without(<NoAnswer error={error} onRetry={() => void begin()} />);
  if (!PatNum) return shared.without(<Loading />);
  return (
    <Existing
      {...shared}
      PatNum={PatNum}
      isNew
      onNowSaved={() => {
        now.current.isSaved = true;
      }}
    />
  );
}
