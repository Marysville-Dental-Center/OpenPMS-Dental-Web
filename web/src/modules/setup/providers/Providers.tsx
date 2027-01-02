// SPDX-License-Identifier: AGPL-3.0-or-later
// Providers (FormProviderSetup.cs): their order, who they are, and the patients of some given to another.
import { useState } from "react";
import { ask as read } from "../../../api/client";
import { useApi } from "../../../app/data";
import { prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { MarkedBar } from "../../../ui/MarkedBar";
import { MenuButton } from "../../../ui/Menu";
import { PickField } from "../../../ui/PickField";
import { faultText, useListsAgain } from "../asking";
import { toField } from "../colors";
import { type EditColumn, EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { CreateUsers } from "./CreateUsers";
import { ProviderPanel } from "./ProviderPanel";
import styles from "./Providers.module.css";
import { allOf, countOf, orderOf, providersShown, rightFor, type Sieve } from "./provider";

const start: Sieve = { typed: "", withHidden: true, withDeleted: false };

/** So many patients the API reassigns with one request. */
const atOnce = 1000;

export function Providers() {
  const { lists, error, refetch } = useLists(
    "Providers",
    "Userods",
    "UserGroups",
    "Prefs",
    "FeeScheds",
    "Defs",
    "Clinics",
    "ClaimForms",
    "Programs",
  );
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const [sieve, setSieve] = useState(start);
  const [hasCount, setCount] = useState(false);
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const [to, setTo] = useState<number | null>(null);
  const counts = useApi(
    "countPatientsBy",
    { Query: { By: ["PriProv", "SecProv"] } },
    { isOn: hasCount, old: { types: [] } },
  );
  const order = useSave("reorderProviders");
  const move = useSave("movePatientsToProvider");
  const reassign = useSave("reassignPrimaryProviders");
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const rows = lists ? providersShown(lists.Providers, sieve) : [];
  type Provider = (typeof rows)[number];
  const set = (change: Partial<Sieve>) => setSieve({ ...sieve, ...change });
  const isSchool = prefOf(lists?.Prefs ?? [], "EasyHideDentalSchools") === "0";
  const some = rows.filter(({ ProvNum }) => marked.has(ProvNum));
  const abbrs = some.map(({ Abbr }) => Abbr).join(", ");
  const target = lists?.Providers.find(({ ProvNum }) => ProvNum === to);
  const mayEdit = missing("ProviderEdit");
  const mayAdd = missing("ProviderAdd");
  const may = (one: typeof mayEdit) => !one.needs && !one.why;
  const mayOrder = (may(mayEdit) || may(mayAdd)) && !isSchool && !sieve.typed.trim();
  const admin = missing("SecurityAdmin");
  const mayMove = may(admin) ? missing("PatPriProvEdit") : admin;

  const hasUser = (row: Provider) => lists?.Userods.some(({ ProvNum }) => ProvNum === row.ProvNum) ?? false;
  const edit = (row?: Provider) =>
    lists &&
    void open(
      <ProviderPanel
        key={row?.ProvNum ?? 0}
        provider={row}
        // The new one takes the place of the first that is marked, or the last one.
        before={row ? null : (some[0]?.ProvNum ?? null)}
        lists={lists}
        readOnly={row ? !may(missing(rightFor(row, isSchool && hasUser(row)))) || row.ProvStatus === "Deleted" : false}
        onClose={close}
      />,
    );
  const say = (saved: { ok: true } | { ok: false; error: unknown }, done: string) =>
    tell(saved.ok ? { kind: "done", text: done } : { kind: "danger", text: faultText(saved.error) });
  const setOrder = async (keys: readonly number[]) => {
    if (!lists) return;
    const saved = await order.save({ Body: { ProvNums: [...orderOf(lists.Providers, keys)] } });
    if (!saved.ok) say(saved, "");
    again("Providers");
  };
  const alphabetize = async () => {
    const text =
      "Alphabetize all providers (by Abbrev) and move hidden providers to the bottom, followed by all non-person providers? This cannot be undone.";
    if (!(await ask({ title: "Alphabetize?", text, yes: "Alphabetize", isCareful: true }))) return;
    say(await order.save({ Body: { IsAlphabetized: true } }), "The providers are in order.");
    again("Providers");
  };
  const give = async (Kind: "Primary" | "Secondary") => {
    const From = some.map(({ ProvNum }) => ProvNum);
    if (Kind === "Primary" && !target) return;
    const word = Kind.toLowerCase();
    const By = Kind === "Primary" ? "PriProv" : "SecProv";
    const count = await read("countPatientsBy", { Query: { By: [By] } }).then(
      ({ data }) => allOf(data.Items, By, From),
      () => null,
    );
    if (count === 0) return tell({ kind: "warning", text: `The selected providers have no ${word} patients.` });
    const number =
      count === null
        ? "How many these are can't be told now."
        : `These are ${count.toLocaleString("en-US")}, deleted and archived ones too.`;
    const question = target
      ? `Move all ${word} patients to ${target.Abbr} from the following providers: ${abbrs}?`
      : `Remove all secondary patients from the selected providers: ${abbrs}?`;
    const text = `${question} ${number}`;
    if (!(await ask({ title: "All patients?", text, yes: target ? "Move them" : "Remove them", isCareful: true })))
      return;
    const saved = await move.save({ Body: { From, To: target?.ProvNum ?? null, Kind } });
    say(saved, saved.ok ? `${saved.data.PatNums.length} patients are changed.` : "");
    void counts.refetch();
  };
  const reassigned = async () => {
    const From = some.map(({ ProvNum }) => ProvNum);
    const first =
      "Looks for the provider whom each patient of the selected ones has seen most. This can take a few minutes. Nothing is changed before you are asked again.";
    if (!(await ask({ title: "Look for reassignments?", text: first, yes: "Look" }))) return;
    const found = await reassign.save({ Body: { From } });
    if (!found.ok) return say(found, "");
    const { Patients } = found.data;
    if (Patients.length === 0) return tell({ kind: "done", text: "No patients to reassign." });
    const text = `You are about to reassign ${Patients.length} patients to the provider they saw most. Continue?`;
    if (!(await ask({ title: "Reassign?", text, yes: "Reassign them", isCareful: true }))) return;
    let done = 0;
    for (let at = 0; at < Patients.length; at += atOnce) {
      const saved = await reassign.save({ Body: { From, Run: true, Patients: Patients.slice(at, at + atOnce) } });
      if (!saved.ok) {
        void counts.refetch();
        const before = `${done.toLocaleString("en-US")} of ${Patients.length.toLocaleString("en-US")} patients have another primary provider, and then it stopped. Press Reassign again for the others. `;
        return tell({ kind: "danger", text: `${done > 0 ? before : ""}${faultText(saved.error)}` });
      }
      done += saved.data.Patients.length;
    }
    tell({ kind: "done", text: `${done.toLocaleString("en-US")} patients have another primary provider.` });
    void counts.refetch();
  };
  const users = () => {
    if (!lists) return;
    if (some.some(({ ProvNum }) => lists.Userods.some((user) => user.ProvNum === ProvNum)))
      return tell({ kind: "danger", text: "Not allowed to create users on providers which already have users." });
    void open(
      // Those of the Central Manager are given in its own tool.
      <CreateUsers
        providers={some}
        groups={lists.UserGroups.filter(({ IsFromCentralManager }) => !IsFromCentralManager)}
        onClose={close}
      />,
      { name: "create users" },
    );
  };

  const count = (by: "PriProv" | "SecProv") => (row: Provider) =>
    counts.data ? countOf(counts.data.data.Items, by, row.ProvNum) : counts.error ? "?" : "…";
  const columns: readonly EditColumn<Provider>[] = [
    {
      id: "mark",
      head: "Select",
      width: "3.25rem",
      kind: "show",
      show: (row) => (
        <input
          type="checkbox"
          className={styles.tick}
          aria-label={`Select ${row.Abbr}`}
          checked={marked.has(row.ProvNum)}
          onChange={() => {
            const next = new Set(marked);
            if (!next.delete(row.ProvNum)) next.add(row.ProvNum);
            setMarked(next);
          }}
        />
      ),
    },
    {
      id: "color",
      head: "Color",
      width: "3rem",
      kind: "show",
      show: (row) => <span className={styles.dot} style={{ backgroundColor: toField(row.ProvColor) }} />,
    },
    { id: "abbr", head: "Abbrev", kind: "show", show: (row) => row.Abbr },
    { id: "last", head: "Last Name", kind: "show", show: (row) => row.LName },
    { id: "first", head: "First Name", kind: "show", show: (row) => row.FName },
    {
      id: "user",
      head: "User Name",
      kind: "show",
      isExtra: true,
      show: (row) => lists?.Userods.find(({ ProvNum }) => ProvNum === row.ProvNum)?.UserName ?? "",
    },
    ...(hasCount
      ? ([
          { id: "pri", head: "PriPats", width: "5rem", kind: "show", show: count("PriProv") },
          { id: "sec", head: "SecPats", width: "5rem", kind: "show", show: count("SecProv") },
        ] as const)
      : []),
    {
      id: "marks",
      head: "Kind",
      kind: "show",
      isExtra: true,
      show: (row) => (
        <span className={styles.marks}>
          {row.ProvStatus === "Deleted" && <Mark kind="danger">Deleted</Mark>}
          {row.IsHidden && row.ProvStatus !== "Deleted" && <Mark>Hidden</Mark>}
          {row.IsHiddenReport && <Mark>HideOnReports</Mark>}
          {row.IsInstructor && <Mark>Instructor</Mark>}
        </span>
      ),
    },
  ];
  return (
    <>
      <ListPage
        title="Providers"
        where="Lists"
        about={isSchool ? "Students and their classes are in Dental Schools." : undefined}
        isReady={lists !== undefined}
        error={error}
        onRetry={refetch}
        allowed={mayAdd}
        onAdd={() => edit()}
        actions={
          <MenuButton
            entries={[
              { text: "Alphabetize", ...missing("ProviderAlphabetize"), onSelect: () => void alphabetize() },
              {
                text: "Create Users",
                ...admin,
                ...(may(admin) && some.length === 0 && { why: "Please select one or more providers first." }),
                onSelect: users,
              },
            ]}
          >
            More for providers
          </MenuButton>
        }
      >
        <div className={styles.sieve}>
          <TextField
            label="Find a provider"
            type="search"
            letters={18}
            value={sieve.typed}
            onChange={(typed) => set({ typed })}
          />
          <CheckField label="Show Hidden" checked={sieve.withHidden} onChange={(withHidden) => set({ withHidden })} />
          <CheckField
            label="Show Deleted"
            checked={sieve.withDeleted}
            onChange={(withDeleted) => set({ withDeleted, ...(withDeleted && { withHidden: true }) })}
          />
          <CheckField label="Show Patient Count" checked={hasCount} onChange={setCount} />
        </div>
        <EditList
          label="Providers"
          rows={rows}
          columns={columns}
          rowKey={(row) => row.ProvNum}
          nameOf={(row) => row.Abbr}
          nameAt={2}
          isQuiet={(row) => row.IsHidden}
          onOpen={edit}
          onOrder={mayOrder ? (keys) => void setOrder(keys) : undefined}
        />
      </ListPage>
      {some.length > 0 && (
        <MarkedBar count={some.length} onClear={() => setMarked(new Set())}>
          <PickField
            label="To Provider"
            labelHidden
            none="To Provider: none"
            canBeNone
            value={to}
            choices={(lists?.Providers ?? [])
              .filter((one) => !one.IsHidden && !marked.has(one.ProvNum))
              .map((one) => ({
                value: one.ProvNum,
                text: `To Provider: ${one.Abbr}`,
                about: `${one.FName} ${one.LName}`.trim(),
                color: toField(one.ProvColor),
              }))}
            onChange={setTo}
          />
          <Button
            kind="primary"
            busy={move.isSaving}
            {...mayMove}
            {...(may(mayMove) && !target && { why: "You must pick a 'To' provider to move patients to." })}
            onPress={() => void give("Primary")}
          >
            Move Pri
          </Button>
          <Button busy={move.isSaving} {...admin} onPress={() => void give("Secondary")}>
            {target ? "Move Sec" : "Remove Sec"}
          </Button>
          <Button busy={reassign.isSaving} {...mayMove} onPress={() => void reassigned()}>
            Reassign
          </Button>
        </MarkedBar>
      )}
    </>
  );
}
