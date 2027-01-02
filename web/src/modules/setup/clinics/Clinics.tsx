// SPDX-License-Identifier: AGPL-3.0-or-later
// Clinics (FormClinics.cs): their order, who they are, and the patients of some moved to another.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { isPrefOn, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { MarkedBar } from "../../../ui/MarkedBar";
import { PickField } from "../../../ui/PickField";
import { Nothing } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { type EditColumn, EditList } from "../EditList";
import { ListPage } from "../ListPage";
import styles from "../lists/Lists.module.css";
import { countText, has } from "../lists/rules";
import { Opened } from "../Opened";
import { orderIn } from "../order";
import { ClinicPanel } from "./ClinicPanel";
import { type Clinic, headquarters, inTurn, patientsOf } from "./clinic";

export function Clinics() {
  const { lists, error, refetch } = useLists(
    "Clinics",
    "Prefs",
    "Defs",
    "Providers",
    "ProviderClinicLinks",
    "EmailAddresses",
    "Programs",
    "ProgramProperties",
  );
  const session = useApi("getAuthMe", {}).data?.data.Clinics;
  const { isKnown, missing } = useRights();
  const { open, close } = useSidePanel();
  const allowed = missing("ClinicEdit");
  const may = isKnown && !allowed.needs && !allowed.why;
  const counts = useApi("countPatientsBy", { Query: { By: ["Clinic"] } }, { isOn: may, old: { types: [] } });
  const links = useApi(
    "listDefLinks",
    { Query: { LinkType: "ClinicSpecialty", Limit: 1000 } },
    { old: { types: ["deflink.*"] } },
  );
  const reorder = useSave("reorderClinics");
  const move = useSave("movePatientsToClinic");
  const savePrefs = useSave("savePreferences");
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const [typed, setTyped] = useState("");
  const [withHidden, setHidden] = useState(false);
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const [to, setTo] = useState<number | null>(null);

  const isAlphabetical = isPrefOn(lists?.Prefs ?? [], "ClinicListIsAlphabetical");
  const isMine = ({ ClinicNum }: Clinic) => !session?.IsRestricted || session.ClinicNums.includes(ClinicNum);
  // every clinic: `isMine` leaves out those that aren't one's own.
  const all = inTurn((lists?.Clinics ?? []).filter(isMine), isAlphabetical);
  // First in the list for whoever may move patients, as in the window.
  const rows = may ? [headquarters, ...all] : all;
  const shown = rows.filter(
    (one) => (withHidden || !one.IsHidden) && has([one.Abbr, one.Description, one.City], typed),
  );
  const some = shown.filter(({ ClinicNum }) => marked.has(ClinicNum));
  const target = rows.find(({ ClinicNum }) => ClinicNum === to);
  const patients = counts.data?.data.Items ?? [];
  const specialties = (row: Clinic) => {
    const its = new Set(
      (links.data?.data.Items ?? []).filter((one) => one.FKey === row.ClinicNum).map((one) => one.DefNum),
    );
    return (lists?.Defs ?? [])
      .filter(({ DefNum, ItemName }) => its.has(DefNum) && ItemName)
      .map(({ ItemName }) => ItemName)
      .join(", ");
  };
  const say = (saved: { ok: true } | { ok: false; error: unknown }, done = "") => {
    if (!saved.ok) tell({ kind: "danger", text: faultText(saved.error) });
    else if (done) tell({ kind: "done", text: done });
  };

  const edit = (row?: Clinic) => {
    if (!lists) return;
    const own = {
      lists,
      // every clinic: two never have the same name.
      others: lists.Clinics.filter((one) => one !== row),
      onSaved: () => {
        again("Clinics", "ClinicPrefs");
        void links.refetch();
      },
      onClose: close,
    };
    void open(
      row ? (
        <Opened
          key={row.ClinicNum}
          name="getClinicWhole"
          inputs={{ Path: { ClinicNum: row.ClinicNum } }}
          title="Edit Clinic"
          about={row.Abbr}
          onClose={close}
        >
          {(whole, etag) => <ClinicPanel {...own} whole={whole} etag={etag} />}
        </Opened>
      ) : (
        <ClinicPanel key={0} {...own} />
      ),
    );
  };
  const order = async (keys: readonly number[]) => {
    const ClinicNums = [
      ...orderIn(
        all.map(({ ClinicNum }) => ClinicNum),
        keys.filter((key) => key !== headquarters.ClinicNum),
      ),
    ];
    say(await reorder.save({ Body: { ClinicNums } }));
    again("Clinics");
  };
  const alphabetical = async (is: boolean) => {
    const ValueOld = prefOf(lists?.Prefs ?? [], "ClinicListIsAlphabetical");
    const Items = [{ PrefName: "ClinicListIsAlphabetical", ValueString: is ? "1" : "0", ValueOld }];
    say(await savePrefs.save({ Body: { Items } }));
    again("Prefs");
  };
  const moveAll = async () => {
    if (!target) return;
    // Each patient is moved, also one who isn't counted in the list.
    const fresh = await counts.refetch();
    const items = fresh.data?.data.Items ?? patients;
    const sum = some.reduce((total, { ClinicNum }) => total + patientsOf(items, ClinicNum, true), 0);
    if (fresh.data && sum === 0)
      return tell({ kind: "warning", text: "There are no patients assigned to the selected clinics." });
    const from = some.map(({ Abbr }) => Abbr).join(", ");
    const text = `This will move all ${sum.toLocaleString("en-US")} patients to ${target.Abbr} from: ${from}. Deleted and archived patients are moved too.`;
    if (!(await ask({ title: "Move all patients?", text, yes: "Move them", isCareful: true }))) return;
    const From = some.map(({ ClinicNum }) => ClinicNum);
    const saved = await move.save({ Body: { From, To: target.ClinicNum } });
    say(
      saved,
      saved.ok ? `${saved.data.PatNums.length.toLocaleString("en-US")} patients are in ${target.Abbr} now.` : "",
    );
    void counts.refetch();
    setMarked(new Set());
  };

  const columns: readonly EditColumn<Clinic>[] = [
    ...(may
      ? ([
          {
            id: "mark",
            head: "Select",
            width: "4rem",
            kind: "show",
            show: (row: Clinic) => (
              <input
                type="checkbox"
                className={styles.tick}
                aria-label={`Select ${row.Abbr}`}
                checked={marked.has(row.ClinicNum)}
                onChange={() => {
                  const next = new Set(marked);
                  if (!next.delete(row.ClinicNum)) next.add(row.ClinicNum);
                  setMarked(next);
                }}
              />
            ),
          },
        ] as const)
      : []),
    { id: "abbr", head: "Abbr", width: "20%", kind: "show", show: (row) => row.Abbr },
    { id: "name", head: "Description", kind: "show", show: (row) => row.Description },
    { id: "specialty", head: "Specialty", kind: "show", isExtra: true, show: specialties },
    ...(may
      ? ([
          {
            id: "patients",
            head: "Patients",
            width: "6rem",
            kind: "show",
            show: (row: Clinic) =>
              counts.data ? patientsOf(patients, row.ClinicNum).toLocaleString("en-US") : counts.error ? "?" : "…",
          },
        ] as const)
      : []),
    ...(withHidden
      ? ([
          {
            id: "hidden",
            head: "Hidden",
            width: "6rem",
            kind: "show",
            show: (row: Clinic) => row.IsHidden && <Mark>Hidden</Mark>,
          },
        ] as const)
      : []),
  ];
  const hasClinics = lists && !isPrefOn(lists.Prefs, "EasyNoClinics");
  return (
    <>
      <ListPage
        title="Clinics"
        where="Lists"
        about={
          lists && !hasClinics
            ? "The practice doesn't use clinics. They are turned on in Setup > Advanced Setup > Show Features."
            : undefined
        }
        isReady={lists !== undefined}
        error={error}
        onRetry={refetch}
        allowed={allowed}
        onAdd={() => edit()}
      >
        <div className={styles.sieve}>
          <TextField label="Find" type="search" letters={22} value={typed} onChange={setTyped} />
          <CheckField label="Show Hidden" checked={withHidden} onChange={setHidden} />
          <CheckField
            label="Order Alphabetical"
            checked={isAlphabetical}
            readOnly={!may || savePrefs.isSaving}
            onChange={(is) => void alphabetical(is)}
          />
          <span role="status" className={styles.count}>
            {countText(shown.filter((one) => one !== headquarters).length, "clinic")}
          </span>
        </div>
        {shown.length === 0 ? (
          <Nothing>{typed ? "Nothing was found." : "Nothing here yet."}</Nothing>
        ) : (
          <EditList
            label="Clinics"
            rows={shown}
            columns={columns}
            rowKey={(row) => row.ClinicNum}
            nameOf={(row) => row.Abbr}
            nameAt={may ? 1 : 0}
            isQuiet={(row) => row.IsHidden}
            isFixed={(row) => row === headquarters}
            onOpen={may ? edit : undefined}
            onOrder={may && !isAlphabetical && !typed.trim() ? (keys) => void order(keys) : undefined}
          />
        )}
      </ListPage>
      {some.length > 0 && (
        <MarkedBar count={some.length} onClear={() => setMarked(new Set())}>
          <PickField
            label="To Clinic"
            labelHidden
            none="To Clinic: none"
            value={to}
            choices={rows
              .filter((one) => !one.IsHidden && !marked.has(one.ClinicNum))
              .map((one) => ({ value: one.ClinicNum, text: `To Clinic: ${one.Abbr}`, about: one.Description }))}
            onChange={setTo}
          />
          <Button
            kind="primary"
            busy={move.isSaving}
            why={
              !target
                ? "You must pick a 'To' clinic to move patients to."
                : marked.has(target.ClinicNum)
                  ? "The 'To' clinic should not also be one of the 'From' clinics."
                  : undefined
            }
            onPress={() => void moveAll()}
          >
            Move Patients
          </Button>
        </MarkedBar>
      )}
    </>
  );
}
