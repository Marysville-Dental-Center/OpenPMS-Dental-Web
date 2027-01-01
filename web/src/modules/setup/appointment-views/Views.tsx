// SPDX-License-Identifier: AGPL-3.0-or-later
// Appointment Views (FormApptViews.cs, FormApptViewEdit.cs, FrmApptViewItemEdit.xaml.cs): which operatories show together, and what an
// appointment in them says.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { isPrefOn, type Lists, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, Fields, SwitchField, TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading } from "../../../ui/States";
import { TimeField } from "../../../ui/TimeField";
import { faultText, useListsAgain, useSaid } from "../asking";
import { fromField, toField } from "../colors";
import { ColorCell, EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { orderIn } from "../order";
import { stepOf } from "../pattern";
import { Preview } from "./Preview";
import styles from "./Views.module.css";
import {
  areas,
  availableIn,
  type Draft,
  draftOf,
  faultOf,
  hasGround,
  movedView,
  type Names,
  operatoriesFor,
  type Row,
  requestOf,
  type Whole,
  waitingNames,
  withRow,
} from "./view";

type Given = Lists<
  "ApptViews" | "ApptFieldDefs" | "PatFieldDefs" | "FieldDefLinks" | "Operatories" | "Providers" | "Clinics" | "Prefs"
>;
/** The view that is open. A new one has no number, and a copy that of the other one. */
interface Open {
  view: number | null;
  isCopy?: boolean;
}

export function AppointmentViews() {
  const { lists, error, refetch } = useLists(
    "ApptViews",
    "ApptFieldDefs",
    "PatFieldDefs",
    "FieldDefLinks",
    "Operatories",
    "Providers",
    "Clinics",
    "Prefs",
  );
  const me = useApi("getAuthMe", {}).data?.data;
  const { missing } = useRights();
  const [clinic, setClinic] = useState(0);
  const [chosen, setOpen] = useState<Open | null>(null);
  const [isChanged, setChanged] = useState(false);
  const increment = useSave("savePreferences");
  const reorder = useSave("reorderApptViews");
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const hasClinics = me?.Clinics.Enabled ?? false;
  const clinics = (lists?.Clinics ?? []).filter(
    ({ ClinicNum, IsHidden }) => !IsHidden && (!me?.Clinics.IsRestricted || me.Clinics.ClinicNums.includes(ClinicNum)),
  );
  const own = me?.Clinics.IsRestricted && clinic === 0 ? (clinics[0]?.ClinicNum ?? 0) : clinic;
  const views = (lists?.ApptViews ?? [])
    .filter(({ ClinicNum }) => !hasClinics || (ClinicNum ?? 0) === own)
    .sort((one, other) => one.ItemOrder - other.ItemOrder || one.ApptViewNum - other.ApptViewNum);
  const isThere = chosen && (chosen.view === null || views.some(({ ApptViewNum }) => ApptViewNum === chosen.view));
  const open: Open | null = isThere ? chosen : views[0] ? { view: views[0].ApptViewNum } : null;
  const step = stepOf(prefOf(lists?.Prefs ?? [], "AppointmentTimeIncrement"));
  const allowed = missing("Setup");

  const mayLeave = async () =>
    !isChanged ||
    ask({
      title: "Leave without saving?",
      text: "What you changed in this view is lost.",
      yes: "Leave",
      isCareful: true,
    });
  const go = async (next: Open) => {
    if (!(await mayLeave())) return;
    setChanged(false);
    setOpen(next);
  };
  const setStep = async (ValueString: string) => {
    const Items = [{ PrefName: "AppointmentTimeIncrement", ValueString, ValueOld: String(step) }];
    said(await increment.save({ Body: { Items } }), `The appointment book has steps of ${ValueString} minutes.`);
    again("Prefs");
  };
  const move = async (by: 1 | -1) => {
    const Items = open?.view ? movedView(views, open.view, by) : null;
    if (!Items) return;
    said(await reorder.save({ Body: { Items } }));
    again("ApptViews");
  };
  const at = views.findIndex(({ ApptViewNum }) => ApptViewNum === open?.view);
  return (
    <ListPage
      title="Appointment Views"
      where="Setup > Appointments"
      isReady={lists !== undefined && me !== undefined}
      error={error}
      onRetry={refetch}
      allowed={allowed}
      onAdd={() => void go({ view: null })}
      actions={
        <div className={styles.head}>
          {hasClinics && (
            <ChoiceField
              label="Clinic"
              value={own}
              choices={[
                ...(me?.Clinics.IsRestricted ? [] : [{ value: 0, text: "None" }]),
                ...clinics.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
              ]}
              onChange={(next) =>
                void mayLeave().then((may) => {
                  if (!may) return;
                  setChanged(false);
                  setOpen(null);
                  setClinic(next);
                })
              }
            />
          )}
          <span>Time increment</span>
          <Segments
            label="Time increment in minutes"
            value={String(step)}
            segments={["5", "10", "15"].map((value) => ({ value, text: value }))}
            onChange={(next) => void setStep(next)}
          />
        </div>
      }
    >
      <ul className={styles.views} aria-label="Views">
        {views.map(({ ApptViewNum, Description }, place) => (
          <li key={ApptViewNum}>
            <button
              type="button"
              aria-pressed={open?.view === ApptViewNum && !open.isCopy}
              onClick={() => void go({ view: ApptViewNum })}
            >
              {place < 12 && <small>{`F${place + 1}`}</small>} {Description}
            </button>
          </li>
        ))}
      </ul>
      {lists && open ? (
        <Loaded
          key={`${open.view} ${open.isCopy ?? false}`}
          open={open}
          lists={lists}
          clinic={own}
          clinics={hasClinics ? clinics : null}
          onChanged={setChanged}
          onDone={(view) => {
            setChanged(false);
            setOpen(view === null ? null : { view });
            again("ApptViews");
          }}
          more={[
            {
              text: "Earlier in the list",
              ...(at <= 0 && { why: "It is the first one." }),
              onSelect: () => void move(-1),
            },
            {
              text: "Later in the list",
              ...((at < 0 || at === views.length - 1) && { why: "It is the last one." }),
              onSelect: () => void move(1),
            },
          ]}
          onCopy={() => void go({ view: open.view, isCopy: true })}
        />
      ) : (
        lists && <p>There is no view yet.</p>
      )}
    </ListPage>
  );
}

interface EditorProps {
  open: Open;
  lists: Given;
  clinic: number;
  clinics: Given["Clinics"] | null;
  more: readonly { text: string; why?: string; onSelect: () => void }[];
  onChanged: (isChanged: boolean) => void;
  /** The view that is there now, or none. */
  onDone: (view: number | null) => void;
  onCopy: () => void;
}

function Loaded(props: EditorProps) {
  const { view } = props.open;
  const { data, error, refetch } = useApi(
    "getApptViewWhole",
    { Path: { ApptViewNum: view ?? 0 } },
    { isOn: view !== null },
  );
  if (view === null) return <Editor {...props} whole={undefined} etag={null} />;
  // What a colleague saves meanwhile doesn't take away what one is typing: the save says it.
  if (data) return <Editor {...props} whole={data.data} etag={data.etag} />;
  return error ? (
    <Failed title={troubleOf(error).title} onRetry={() => void refetch()}>
      <p>{troubleOf(error).text}</p>
    </Failed>
  ) : (
    <Loading>Reading the view</Loading>
  );
}

function Editor({
  open,
  whole: now,
  etag: etagNow,
  lists,
  clinic,
  clinics,
  more,
  onChanged,
  onDone,
  onCopy,
}: EditorProps & { whole: Whole | undefined; etag: string | null }) {
  const [{ whole, etag }] = useState({ whole: now, etag: etagNow });
  const isCopy = open.isCopy ?? false;
  const names: Names = { appointment: lists.ApptFieldDefs, patient: lists.PatFieldDefs, links: lists.FieldDefLinks };
  const [first] = useState(() =>
    draftOf(whole, { clinic, names, hasNoBubbles: isPrefOn(lists.Prefs, "AppointmentBubblesDisabled") }),
  );
  const [draft, setDraft] = useState<Draft>(
    isCopy ? { ...first, Description: `${first.Description} (Copy)`.slice(0, 255) } : first,
  );
  const [fault, setFault] = useState<string | null>(null);
  const save = useSave("saveApptView");
  const copy = useSave("copyApptView");
  const erase = useSave("deleteApptView");
  const ask = useAsk();
  const tell = useTell();
  const { missing, may } = useRights();
  const readOnly = !may("Setup");
  const isChanged = JSON.stringify(draft) !== JSON.stringify(first);
  useUnsaved(isChanged);
  const set = (change: Partial<Draft>) => {
    const next = { ...draft, ...change };
    setDraft(next);
    setFault(null);
    onChanged(JSON.stringify(next) !== JSON.stringify(first));
  };
  const putRow = (key: number, change: Partial<Row>) =>
    set({ rows: draft.rows.map((row) => (row.key === key ? { ...row, ...change } : row)) });
  const operatories = operatoriesFor(lists.Operatories, draft.ClinicNum, first);
  const shownOps = operatories
    .filter(({ OperatoryNum }) => draft.operatories.includes(OperatoryNum))
    .map(({ OperatoryNum }) => OperatoryNum);
  const providers = lists.Providers.filter(
    ({ IsHidden, ProvNum }) => !IsHidden || first.providers.includes(ProvNum),
  ).sort((one, other) => one.ItemOrder - other.ItemOrder);
  const available = availableIn(draft, names);
  const color = providers.find(({ ProvNum }) => draft.providers.includes(ProvNum))?.ProvColor ?? 0;

  const store = async () => {
    const wrong = faultOf(draft, shownOps);
    setFault(wrong);
    if (wrong) return;
    const Body = requestOf(draft, shownOps, whole, isCopy);
    const saved =
      isCopy && whole?.ApptViewNum
        ? await copy.save({ Path: { ApptViewNum: whole.ApptViewNum }, Body: { View: Body } })
        : await save.save({ Body }, { etag });
    if (!saved.ok) return setFault(faultText(saved.error));
    tell({ kind: "done", text: `The view ${draft.Description} is saved.` });
    onDone(saved.data.ApptViewNum ?? null);
  };
  const remove = async () => {
    if (!whole?.ApptViewNum) return;
    const text = "Whoever opened the book with it opens it with no view.";
    if (!(await ask({ title: "Delete this view?", text, yes: "Delete", isDanger: true }))) return;
    const saved = await erase.save({ Path: { ApptViewNum: whole.ApptViewNum } }, { etag });
    if (!saved.ok) return setFault(faultText(saved.error));
    onDone(null);
  };
  const tick = (keys: readonly number[], key: number, isOn: boolean) =>
    isOn ? [...keys, key] : keys.filter((one) => one !== key);
  return (
    <div className={styles.editor}>
      <div className={styles.parts}>
        {fault && <Bar kind="danger">{fault}</Bar>}
        {isCopy && <Bar kind="info">A copy. It is there once it is saved.</Bar>}
        <Fields>
          <TextField
            label="Description"
            required
            maxLength={255}
            value={draft.Description}
            readOnly={readOnly}
            onChange={(Description) => set({ Description })}
          />
          {clinics && (
            <ChoiceField
              label="Assigned Clinic"
              value={draft.ClinicNum}
              readOnly={readOnly}
              choices={[
                { value: 0, text: "None" },
                ...clinics.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
              ]}
              onChange={(ClinicNum) => set({ ClinicNum })}
            />
          )}
        </Fields>
        <div className={styles.beside}>
          <fieldset className={styles.ticks}>
            <legend>View Operatories</legend>
            {operatories.map(({ OperatoryNum, OpName, IsHidden }) => (
              <CheckField
                key={OperatoryNum}
                label={IsHidden ? `${OpName} (hidden)` : OpName}
                checked={draft.operatories.includes(OperatoryNum)}
                readOnly={readOnly}
                onChange={(isOn) => set({ operatories: tick(draft.operatories, OperatoryNum, isOn) })}
              />
            ))}
          </fieldset>
          <fieldset className={styles.ticks}>
            <legend>View Provider Bars</legend>
            {providers.map(({ ProvNum, Abbr, IsHidden }) => (
              <CheckField
                key={ProvNum}
                label={IsHidden ? `${Abbr} (hidden)` : Abbr}
                checked={draft.providers.includes(ProvNum)}
                readOnly={readOnly}
                onChange={(isOn) => set({ providers: tick(draft.providers, ProvNum, isOn) })}
              />
            ))}
          </fieldset>
        </div>
        <section aria-label="Rows Displayed">
          <div className={styles.head}>
            <h3>Rows Displayed</h3>
            {!readOnly && (
              <PickField
                label="Available Rows"
                labelHidden
                none="Add one of the available rows"
                value={null}
                choices={available.map((row, value) => ({
                  value,
                  text: row.name,
                  about: { element: "", appointment: "Appt field", patient: "Patient field" }[row.kind],
                }))}
                onChange={(next) => {
                  const row = available[next ?? -1];
                  if (row) set(withRow(draft, row));
                }}
              />
            )}
          </div>
          <div className={styles.areas}>
            {areas.map(({ value: area, text }) => {
              const rows = draft.rows.filter((row) => row.area === area);
              const stack = area === "UR" ? "StackBehavUR" : area === "LR" ? "StackBehavLR" : null;
              return (
                <section key={area} aria-label={text}>
                  {rows.length > 0 ? (
                    <EditList
                      label={text}
                      rows={rows}
                      columns={[
                        { id: "name", head: text.replace(" Corner", ""), kind: "show", show: (row) => row.name },
                        {
                          id: "color",
                          head: "Color",
                          width: "3.5rem",
                          kind: "show",
                          // It has the colors of its procedures.
                          show: (row) =>
                            row.name !== "ProcsColored" && (
                              <ColorCell
                                name={`${hasGround(row) ? "Color of the ground" : "Color"} of ${row.name}`}
                                color={toField(row.color)}
                                onChange={(next) => putRow(row.key, { color: fromField(next) })}
                              />
                            ),
                        },
                      ]}
                      rowKey={(row) => row.key}
                      nameOf={(row) => row.name}
                      {...(!readOnly && {
                        onOrder: (keys: readonly number[]) => {
                          const all = orderIn(
                            draft.rows.map(({ key }) => key),
                            keys,
                          );
                          set({ rows: all.flatMap((key) => draft.rows.filter((row) => row.key === key)) });
                        },
                        menu: (row: Row) => [
                          ...areas
                            .filter(({ value }) => value !== area)
                            .map(({ value, text: where }) => ({
                              text: `To ${where}`,
                              ...(row.name === "ProcsColored" && {
                                why: "ProcsColored shows only in the main list.",
                              }),
                              onSelect: () => putRow(row.key, { area: value }),
                            })),
                          {
                            text: "Take it away",
                            onSelect: () => set({ rows: draft.rows.filter(({ key }) => key !== row.key) }),
                          },
                        ],
                      })}
                    />
                  ) : (
                    <p className={styles.quiet}>{`${text}: nothing`}</p>
                  )}
                  {stack && rows.length > 1 && (
                    <div className={styles.head}>
                      <span>Stack</span>
                      <Segments
                        label={`${text}: stack`}
                        value={draft[stack]}
                        segments={[
                          { value: "Vertical" as const, text: "Vertical" },
                          { value: "Horizontal" as const, text: "Horizontal" },
                        ]}
                        onChange={(next) => set({ [stack]: next })}
                      />
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </section>
        <details className={styles.more}>
          <summary>More of this view: rows per step, operatory width, start time, week, waiting room</summary>
          <Fields>
            <TextField
              label="Rows per time increment (usually 1)"
              inputMode="numeric"
              maxLength={1}
              value={draft.rowsPerStep}
              readOnly={readOnly}
              onChange={(rowsPerStep) => set({ rowsPerStep })}
            />
            <TextField
              label="Minimum Op width (default 0)"
              hint="More than 0: the book scrolls sideways"
              inputMode="numeric"
              maxLength={4}
              value={draft.width}
              readOnly={readOnly}
              onChange={(width) => set({ width })}
            />
            <TimeField
              label="View start time on load"
              value={draft.scroll}
              readOnly={readOnly}
              onChange={(scroll, wrong) => {
                set({ scroll });
                setFault(wrong && "Scroll start time invalid.");
              }}
            />
            <ChoiceField
              label="Waiting Room Name Format"
              value={draft.WaitingRmName}
              readOnly={readOnly}
              choices={waitingNames}
              onChange={(WaitingRmName) => set({ WaitingRmName })}
            />
          </Fields>
          <SwitchField
            label="Dynamic start time based on schedule"
            checked={draft.IsScrollStartDynamic}
            {...(readOnly && { why: "You may look at it only." })}
            onChange={(IsScrollStartDynamic) => set({ IsScrollStartDynamic })}
          />
          <SwitchField
            label="Disable appointment bubbles"
            checked={draft.IsApptBubblesDisabled}
            {...(readOnly && { why: "You may look at it only." })}
            onChange={(IsApptBubblesDisabled) => set({ IsApptBubblesDisabled })}
          />
          <SwitchField
            label="Show mirrored appointments"
            checked={draft.ShowMirroredAppts}
            {...(readOnly && { why: "You may look at it only." })}
            onChange={(ShowMirroredAppts) => set({ ShowMirroredAppts })}
          />
          <SwitchField
            label="In Week View, only show days that have scheduled provs or appts"
            checked={draft.OnlyScheduledProvDays}
            {...(readOnly && { why: "You may look at it only." })}
            onChange={(OnlyScheduledProvDays) => set({ OnlyScheduledProvDays })}
          />
          <SwitchField
            label="Only show ops for scheduled provs"
            checked={draft.OnlyScheduledProvs}
            {...(readOnly && { why: "You may look at it only." })}
            onChange={(OnlyScheduledProvs) => set({ OnlyScheduledProvs })}
          />
          {draft.OnlyScheduledProvs && (
            <Fields>
              <TimeField
                label="Only if before time"
                hint="Operatories of providers who work before it"
                value={draft.before}
                readOnly={readOnly}
                onChange={(before, wrong) => {
                  set({ before });
                  setFault(wrong && "Time before invalid.");
                }}
              />
              <TimeField
                label="Only if after time"
                hint="Operatories of providers who work after it"
                value={draft.after}
                readOnly={readOnly}
                onChange={(after, wrong) => {
                  set({ after });
                  setFault(wrong && "Time after invalid.");
                }}
              />
            </Fields>
          )}
        </details>
        <div className={styles.head}>
          <Button
            kind="primary"
            busy={save.isSaving || copy.isSaving}
            {...missing("Setup")}
            onPress={() => void store()}
          >
            Save
          </Button>
          <Button
            {...(!isChanged && { why: "Nothing is changed." })}
            onPress={() => {
              setDraft(first);
              setFault(null);
              onChanged(false);
              if (open.view === null || isCopy) onDone(open.view);
            }}
          >
            Cancel
          </Button>
          {open.view !== null && !isCopy && (
            <>
              <Button {...missing("Setup")} onPress={onCopy}>
                Copy View
              </Button>
              <MenuButton
                label="More for this view"
                entries={[
                  ...more.map((entry) => ({ ...missing("Setup"), ...entry })),
                  "line",
                  { text: "Delete", isDanger: true, ...missing("Setup"), onSelect: () => void remove() },
                ]}
              >
                More
              </MenuButton>
            </>
          )}
        </div>
      </div>
      <Card title="How it looks">
        <p className={styles.quiet}>An invented patient</p>
        <Preview draft={draft} color={toField(color)} />
      </Card>
    </div>
  );
}
