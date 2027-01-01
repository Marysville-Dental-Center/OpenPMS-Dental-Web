// SPDX-License-Identifier: AGPL-3.0-or-later
// The referrals of one patient: the list, and below it the one that is open.
import { useRouter } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useDocuments } from "../../../app/dictation/settings";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { mayHaveGone } from "../../../app/open";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { Button, blockedText } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import family from "../Family.module.css";
import { FamilyPanel, faultText, type Given, NotNow, type OfPatient } from "../insurance/FamilyPanel";
import { ListPanel, type Ties, useForm } from "../ListPanel";
import { customLabel, kinds, sourceName, statuses } from "../lines";
import type { Lists } from "../lists";
import { isChanged, useDraft } from "../useDraft";
import { date, nameFL, provider } from "../words";
import styles from "./Referral.module.css";
import {
  careWarning,
  changesOf,
  chooseSource,
  creation,
  type Draft,
  draftOf,
  faultOf,
  procedureText,
  type Row,
  referring,
  shownRows,
  slipAddress,
} from "./referral";

type Answer = Schemas["PatientReferrals"];
type Kind = Schemas["ReferralType"];

const title = "Referrals";
const aboutCustom = "Neither To nor From. It is on no referral report, but can get a letter.";

interface Opening {
  /** Only those of this procedure, until one asks for all. */
  ProcNum?: number | undefined;
  /** The one that is open at first. */
  RefAttachNum?: number | undefined;
  /** A new one to somebody is open at first, with these in its fields. */
  start?: { ReferralNum: number | null; Note: string; ProvNum?: number } | undefined;
  /** A new one was saved. */
  onMade?: (() => void) | undefined;
}

export const ReferralPanel = ({ ProcNum, RefAttachNum, start, onMade, ...of }: OfPatient & Opening) => (
  <FamilyPanel {...of} title={title}>
    {(given) => <Loaded {...given} {...{ ProcNum, RefAttachNum, start, onMade }} />}
  </FamilyPanel>
);

function Loaded(given: Given & Opening) {
  const { PatNum } = given.answer;
  const read = useApi("getPatientReferrals", { Path: { PatNum } });
  const users = useLists("Userods");
  const { session } = useSession();
  const newest = async () => (await read.refetch()).data?.data;
  if (read.data && users.lists) {
    const user = users.lists.Userods.find((one) => one.UserNum === session.User.UserNum);
    return <Shown {...given} referrals={read.data.data} newest={newest} userProvNum={user?.ProvNum} />;
  }
  return (
    <Panel title={title} onClose={given.onClose}>
      {read.error || users.error ? (
        <NotNow
          error={read.error ?? users.error}
          onRetry={() => {
            void read.refetch();
            users.refetch();
          }}
        />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

interface ShownProps extends Given, Opening {
  referrals: Answer;
  newest: () => Promise<Answer | undefined>;
  userProvNum: number | null | undefined;
}

function Shown({
  answer,
  lists,
  onScreen,
  onClose,
  referrals,
  newest,
  userProvNum,
  ProcNum,
  RefAttachNum,
  start,
  onMade,
}: ShownProps) {
  const { PatNum, Family } = answer;
  const today = useToday();
  const { mayLeave } = useSidePanel();
  const { missing } = useRights();
  const mayAdd = missing("RefAttachAdd");
  const move = useSave("moveRefAttach");
  const [isAll, setAll] = useState(false);
  const rows = shownRows(referrals.RefAttaches, ProcNum, isAll);
  /** The number of one that is stored, or the kind of a new one. */
  const [open, setOpen] = useState<number | Kind | null>(
    start ? "RefTo" : (RefAttachNum ?? rows[0]?.RefAttachNum ?? null),
  );
  const [fault, setFault] = useState<string | null>(null);

  const show = async (next: number | Kind) => {
    if (next === open || !(await mayLeave())) return;
    setFault(null);
    setOpen(next);
  };
  const at = rows.findIndex((one) => one.RefAttachNum === open);
  const shown = rows[at];
  const moveIt = async (Direction: "Up" | "Down") => {
    if (!shown?.RefAttachNum) return;
    setFault(null);
    const body = { Direction, ...(ProcNum && !isAll && { ProcNum }) };
    const moved = await move.save(
      { Path: { RefAttachNum: shown.RefAttachNum }, Body: body },
      { screens: [onScreen.screen] },
    );
    if (!moved.ok) setFault(faultText(moved.error));
    await newest();
  };
  const { history } = useRouter();
  const openPanel = useOpenPanel();
  const documents = useDocuments();
  /** On the source's own layout, or the one that every practice has. It opens filled; nothing is kept before Save there. */
  const openSlip = async ({ ReferralNum, ProvNum }: Row) => {
    if (!(await mayLeave())) return;
    const Slip = lists.find("Referrals", "ReferralNum", ReferralNum)?.Slip;
    // Closed first: else the frame would ask about the same words once more.
    onClose();
    history.push(slipAddress({ PatNum, ReferralNum: ReferralNum ?? 0, ProvNum: ProvNum || null, Slip: Slip || null }));
  };
  const custom = customLabel(lists) || kinds.RefCustom;
  const given = {
    PatNum,
    ProcNum,
    lists,
    referrals,
    newest,
    onScreen,
    onClose,
    onMade,
    custom,
    isLocked: blockedText(mayAdd),
  };
  const blank = (RefType: Kind): Partial<Row> => ({
    RefType,
    RefDate: today,
    ...(ProcNum && RefType === "RefTo" && { ProcNum }),
    ...(RefType === "RefTo" && { ProvNum: referring(userProvNum, referrals) }),
  });
  const moving = (Direction: "Up" | "Down", isEnd: boolean) => (
    <Button
      busy={move.isSaving}
      {...mayAdd}
      {...(!mayAdd.needs && { why: !shown ? "Choose a referral first." : isEnd ? "It can't go further." : undefined })}
      onPress={() => void moveIt(Direction)}
    >
      {Direction}
    </Button>
  );
  return (
    <ListPanel
      title={title}
      about={nameFL(Family.Members.find((one) => one.PatNum === PatNum) ?? {})}
      onClose={onClose}
      fault={fault}
      canSave={!mayAdd.needs}
      {...(shown && { remove: { name: "Detach", ...missing("RefAttachDelete") } })}
      buttons={
        shown && (
          <>
            <Button icon="print" onPress={() => void openSlip(shown)}>
              Referral slip
            </Button>
            {shown.RefType === "RefTo" && documents && (
              <Button
                {...documents}
                onPress={() =>
                  void openPanel(
                    "referral-letter",
                    { PatNum, RefAttachNum: shown.RefAttachNum ?? 0 },
                    { comesBack: true },
                  )
                }
              >
                Write letter
              </Button>
            )}
          </>
        )
      }
      form={(ties) =>
        typeof open === "string" ? (
          <Form key={open} {...given} {...ties} row={blank(open)} first={open === "RefTo" ? start : undefined} />
        ) : (
          shown && <Form key={open} {...given} {...ties} row={shown} />
        )
      }
    >
      <div className={styles.buttons}>
        {ProcNum === undefined && (
          <Button icon="add" {...mayAdd} onPress={() => void show("RefFrom")}>
            Referred from
          </Button>
        )}
        <Button icon="add" {...mayAdd} onPress={() => void show("RefTo")}>
          Refer to
        </Button>
        {ProcNum === undefined && (
          <Button icon="add" {...mayAdd} onPress={() => void show("RefCustom")}>
            {custom}
          </Button>
        )}
        {moving("Up", at === 0)}
        {moving("Down", at === rows.length - 1)}
        {ProcNum !== undefined && <CheckField label="Show All" checked={isAll} onChange={setAll} />}
      </div>
      <List
        rows={rows}
        {...{ referrals, lists, custom }}
        open={shown?.RefAttachNum ?? null}
        onOpen={(one) => void show(one)}
      />
    </ListPanel>
  );
}

function List({
  rows,
  referrals,
  lists,
  custom,
  open,
  onOpen,
}: {
  rows: readonly Row[];
  referrals: Answer;
  lists: Lists;
  custom: string;
  open: number | null;
  onOpen: (RefAttachNum: number) => void;
}) {
  const columns = useMemo<readonly Column<Row>[]>(() => {
    const source = (one: Row) => lists.find("Referrals", "ReferralNum", one.ReferralNum);
    return [
      { id: "type", head: "Referral Type", width: 108, text: (one) => kindOf(one.RefType, custom) },
      {
        id: "name",
        head: "Name",
        width: 130,
        grow: 2,
        text: (one) => {
          const row = source(one);
          return row ? `${sourceName(row)}${row.PatNum ? " (a patient)" : ""}` : "";
        },
      },
      {
        id: "date",
        head: "Date",
        width: 92,
        text: (one) => date(one.RefDate),
        sortBy: (one) => one.RefDate ?? null,
      },
      {
        id: "status",
        head: "Status",
        width: 86,
        text: (one) => statuses[one.RefToStatus ?? "None"],
      },
      {
        id: "proc",
        head: "Proc",
        width: 96,
        grow: 1,
        text: (one) =>
          procedureText(
            referrals.Procedures.find((row) => row.ProcNum === one.ProcNum),
            lists,
          ),
      },
      { id: "note", head: "Note", width: 120, grow: 2, isWrapped: true, text: (one) => one.Note ?? "" },
      { id: "email", head: "Email", width: 160, isExtra: true, text: (one) => source(one)?.EMail ?? "" },
    ];
  }, [lists, custom, referrals]);
  const selected = useMemo(() => new Set(open === null ? [] : [open]), [open]);
  return (
    <div className={family.whole}>
      <Grid
        label="Referrals"
        rows={rows}
        columns={columns}
        rowKey={(one) => one.RefAttachNum ?? 0}
        keepsOrder
        selection="one"
        selected={selected}
        onSelect={(now) => {
          const [one] = now;
          if (typeof one === "number") onOpen(one);
        }}
        empty="No referrals."
      />
    </div>
  );
}

const kindOf = (RefType: Kind | undefined, custom: string): string =>
  RefType === "RefCustom" ? custom : kinds[RefType ?? "RefTo"];

interface FormProps extends Ties {
  PatNum: number;
  ProcNum: number | undefined;
  lists: Lists;
  referrals: Answer;
  newest: () => Promise<Answer | undefined>;
  onScreen: Given["onScreen"];
  onClose: () => void;
  custom: string;
  /** Why it can only be read. */
  isLocked: string | undefined;
  row: Partial<Row>;
  /** What stands in the fields of a new one, and isn't saved yet. */
  first?: Opening["start"];
  onMade?: Opening["onMade"];
}

function Form({
  PatNum,
  ProcNum,
  lists,
  referrals,
  newest,
  onScreen,
  onClose,
  custom,
  isLocked,
  row,
  first,
  onMade,
  ...ties
}: FormProps) {
  const form = useDraft({ data: row, etag: row.ETag ?? null }, draftOf);
  const { now, draft, setDraft } = form;
  const isFilled = useRef(false);
  useEffect(() => {
    if (!first || isFilled.current || isLocked !== undefined) return;
    isFilled.current = true;
    const { ReferralNum, Note, ProvNum } = first;
    setDraft((all) => ({
      ...chooseSource(all, lists.find("Referrals", "ReferralNum", ReferralNum), true),
      Note,
      ...(ProvNum && { ProvNum }),
    }));
  }, [first, isLocked, lists, setDraft]);
  const { RefAttachNum } = now;
  const ask = useAsk();
  const create = useSave("createRefAttach", { record: "the referral" });
  const update = useSave("updateRefAttach");
  const remove = useSave("deleteRefAttach", { gone: "detached" });
  const [wrong, setWrong] = useState({ date: false, done: false });
  const [fault, setFault] = useState<string | null>(null);
  const isUnsaved = form.isUnsaved || wrong.date || wrong.done;
  useUnsaved(isUnsaved);
  const readOnly = isLocked !== undefined;
  const change = (part: Partial<Draft>) => {
    setFault(null);
    setDraft((all) => ({ ...all, ...part }));
  };
  const openPanel = useOpenPanel();
  /** From the field, or from the list of the sources, which has one that was just added too. */
  const take = (source: Parameters<typeof chooseSource>[1]) => {
    setFault(null);
    setDraft((all) => chooseSource(all, source, !RefAttachNum));
  };
  const stop = (text: string) => {
    setFault(text);
    return false;
  };
  const failed = (error: unknown) => {
    // It may be there: the list says so, before somebody adds it once more.
    if (mayHaveGone(error)) {
      onScreen.reread();
      void newest();
    }
    return stop(faultText(error));
  };
  const screens = [onScreen.screen];

  const store = async () => {
    const why = faultOf(draft, wrong.date || wrong.done);
    if (why) return stop(why);
    const warning = careWarning(draft, lists);
    const question = { title: "EHR Measure Warning", text: warning, yes: "Continue" };
    if (warning && !(await ask(question))) return false;
    if (!RefAttachNum) {
      const made = await create.save({ Body: creation(draft, PatNum, ProcNum) }, { screens });
      if (!made.ok) return failed(made.error);
      onClose();
      onMade?.();
      return true;
    }
    const Body = changesOf(draft, now);
    if (Object.keys(Body).length > 0) {
      const saved = await update.save({ Path: { RefAttachNum }, Body }, { etag: form.etag, screens });
      if (!saved.ok) {
        const newer = isChanged(saved.error)
          ? (await newest())?.RefAttaches.find((one) => one.RefAttachNum === RefAttachNum)
          : undefined;
        if (!newer) return failed(saved.error);
        return stop(form.goOnWith({ data: newer, etag: newer.ETag }));
      }
    }
    onClose();
    return true;
  };
  const detach = async () => {
    if (!RefAttachNum) return;
    const text = "It goes from this patient's list. The source itself stays in the practice's list.";
    if (!(await ask({ title: "Detach Referral?", text, yes: "Detach", isDanger: true }))) return;
    const gone = await remove.save({ Path: { RefAttachNum } }, { etag: form.etag, screens });
    if (gone.ok) onClose();
    else failed(gone.error);
  };
  const isSaving = create.isSaving || update.isSaving || remove.isSaving;
  useForm(ties, { store, remove: detach }, { isSaving, isUnsaved, fault });

  const source = lists.find("Referrals", "ReferralNum", draft.ReferralNum);
  const sources = useMemo(
    () =>
      lists
        .all("Referrals")
        .filter((one) => !one.IsHidden || one.ReferralNum === now.ReferralNum)
        .map((one) => ({ value: one.ReferralNum, text: sourceName(one) })),
    [lists, now.ReferralNum],
  );
  const providers = useMemo(
    () =>
      lists
        .all("Providers")
        .filter((one) => !one.IsHidden || one.ProvNum === now.ProvNum)
        .map((one) => ({ value: one.ProvNum, text: provider(lists, one.ProvNum) })),
    [lists, now.ProvNum],
  );
  const procedure = procedureText(
    referrals.Procedures.find((one) => one.ProcNum === now.ProcNum),
    lists,
  );
  const slips = referrals.Slips.filter((one) => one.ReferralNum === draft.ReferralNum && draft.ReferralNum !== null);
  const heading = source ? sourceName(source) : `New: ${kindOf(draft.RefType, custom)}`;
  return (
    <Section title={heading}>
      {isLocked && <p className={styles.quiet}>{isLocked}</p>}
      <Fields columns={4}>
        <PickField
          label="Name"
          value={draft.ReferralNum}
          choices={sources}
          none="Choose a source"
          hint={source?.PatNum ? "A patient" : undefined}
          readOnly={readOnly}
          isWide
          required
          onChange={(ReferralNum) => take(lists.find("Referrals", "ReferralNum", ReferralNum))}
        />
        <ChoiceField
          label="Referral Type"
          value={draft.RefType}
          choices={(["RefTo", "RefFrom", "RefCustom"] as const).map((value) => ({
            value,
            text: kindOf(value, custom),
          }))}
          hint={draft.RefType === "RefCustom" ? aboutCustom : undefined}
          readOnly={readOnly}
          onChange={(RefType) => change({ RefType })}
        />
        <DateField
          label="Date"
          value={draft.RefDate}
          readOnly={readOnly}
          onChange={(RefDate, text) => {
            change({ RefDate });
            setWrong((all) => ({ ...all, date: text !== null }));
          }}
        />
        <ChoiceField
          label="Status (if referred out)"
          value={draft.RefToStatus}
          choices={(Object.keys(statuses) as (keyof typeof statuses)[]).map((value) => ({
            value,
            text: statuses[value] || "None",
          }))}
          readOnly={readOnly}
          onChange={(RefToStatus) => change({ RefToStatus })}
        />
        <TextField label="Procedure" value={procedure} readOnly onChange={() => {}} />
        <DateField
          label="Date Proc Completed"
          value={draft.DateProcComplete}
          readOnly={readOnly}
          onChange={(DateProcComplete, text) => {
            change({ DateProcComplete });
            setWrong((all) => ({ ...all, done: text !== null }));
          }}
        />
        {draft.RefType === "RefTo" && (
          <PickField
            label="Referring Provider"
            value={draft.ProvNum}
            choices={providers}
            none="None"
            canBeNone
            readOnly={readOnly}
            onChange={(ProvNum) => change({ ProvNum })}
          />
        )}
      </Fields>
      {!readOnly && (
        <div className={styles.buttons}>
          <Button onPress={() => void openPanel("referrals", { onPick: take }, { comesBack: true, keepsPage: true })}>
            Select Referral
          </Button>
        </div>
      )}
      {source?.Note && (
        <NoteField
          kind="Referral"
          label="Notes about referral source"
          rows={2}
          value={source.Note}
          readOnly
          onChange={() => {}}
        />
      )}
      <NoteField
        kind="Referral"
        label="Patient note"
        rows={3}
        value={draft.Note}
        readOnly={readOnly}
        onChange={(Note) => change({ Note })}
      />
      <CheckField
        label="Transition of Care (From or To another doctor)"
        checked={draft.IsTransitionOfCare}
        readOnly={readOnly}
        onChange={(IsTransitionOfCare) => change({ IsTransitionOfCare })}
      />
      {slips.length > 0 && (
        <p className={styles.quiet}>
          Referral slips:{" "}
          {slips.map((one, at) => (
            <Fragment key={one.SheetNum}>
              {at > 0 && ", "}
              <Link to={`/forms/${one.SheetNum}`}>
                {one.DateTimeSheet ? shortDate(one.DateTimeSheet.slice(0, 10)) : "no date"}
              </Link>
            </Fragment>
          ))}
        </p>
      )}
    </Section>
  );
}
