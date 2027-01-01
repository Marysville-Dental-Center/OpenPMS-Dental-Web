// SPDX-License-Identifier: AGPL-3.0-or-later
// The dashboards of a patient (FormDashboardWidgetSetup.cs): which there are, and which user group may open them. What stands on one is set in the
// sheet editor, which opens from here.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, ask as read } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { type Lists, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { type Saved, useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import type { Blocked } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { SwitchField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { Nothing } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { type EditColumn, EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import { addressOf } from "./editor/NewLayout";
import { readBuiltIn, useBuiltIn } from "./editor/offered";
import { usualFont } from "./editor/rules";
import { Import, useExport } from "./Import";
import styles from "./Sheets.module.css";
import { copyOf, copyOfBuiltIn, type Def, nameFault, nameOf } from "./sheets";

const where = "Setup > Forms and Notes";
const kind = "PatientDashboardWidget";
type Body = Operations["saveSheetDef"]["Body"];
type Given = Lists<"GroupPermissions">["GroupPermissions"];

/** What a group may open. 0 among the rows is every dashboard, those made later too. */
export function grantsOf(all: Given, UserGroupNum: number): { isAll: boolean; nums: readonly number[] } {
  const own = all.filter((one) => one.UserGroupNum === UserGroupNum && one.PermType === "DashboardWidget");
  return { isAll: own.some(({ FKey }) => !FKey), nums: own.flatMap(({ FKey }) => (FKey ? [FKey] : [])) };
}

/** What the API is told that a group is to have, and what it had when somebody looked at it. */
export const groupOf = (
  UserGroupNum: number,
  old: ReturnType<typeof grantsOf>,
  next: ReturnType<typeof grantsOf>,
): Operations["setItemPermissions"]["Body"]["Groups"][number] => ({
  UserGroupNum,
  FKeys: next.isAll ? [] : [...next.nums],
  IsAll: next.isAll,
  FKeysOld: old.isAll ? [] : [...old.nums],
  IsAllOld: old.isAll,
});

export function Dashboards() {
  const { UserNum } = useSession().session.User;
  const { lists, error, refetch } = useLists("SheetDefs", "UserGroups", "UserGroupAttaches", "GroupPermissions");
  const { missing } = useRights();
  const { history } = useRouter();
  const { open, close } = useSidePanel();
  const memory = useQueryClient();
  const again = useListsAgain();
  const tell = useTell();
  const ask = useAsk();
  const making = useSave("saveSheetDef", { record: "the dashboard" });
  const erasing = useSave("deleteSheetDef");
  const granting = useSave("setItemPermissions", { hasOwnRule: true });
  const built = useBuiltIn();
  const toFile = useExport();
  const [chosen, setChosen] = useState<number | null>(null);
  const [made, setMade] = useState<number | null>(null);
  const [isGranting, setGranting] = useState(false);
  // Once the panel is gone: before that, something would still seem to wait in it.
  useEffect(() => {
    if (made) history.push(addressOf(made));
  }, [made, history]);

  const rows = useMemo(() => lists?.SheetDefs.filter(({ SheetType }) => SheetType === kind) ?? [], [lists]);
  const group =
    chosen ??
    lists?.UserGroupAttaches.find((one) => one.UserNum === UserNum)?.UserGroupNum ??
    lists?.UserGroups[0]?.UserGroupNum ??
    0;
  const now = grantsOf(lists?.GroupPermissions ?? [], group);
  const setup = missing("Setup");
  const admin: Blocked = setup.needs ? setup : missing("SecurityAdmin");
  const whyNot = admin.needs
    ? `You need the permission "${[admin.needs].flat().join(" or ")}".`
    : isGranting
      ? "It is being saved."
      : undefined;
  const say = (wrong: unknown) => tell({ kind: "danger", text: faultText(wrong) });

  const grant = async (next: ReturnType<typeof grantsOf>): Promise<boolean> => {
    setGranting(true);
    const saved = await granting.save({
      Body: { PermType: "DashboardWidget", Groups: [groupOf(group, now, next)] },
    });
    if (!saved.ok) say(saved.error);
    // The next change says what the group had before it, so the list has to be there first.
    await memory.invalidateQueries({ queryKey: ["getReferenceData", "GroupPermissions"] });
    setGranting(false);
    return saved.ok;
  };
  const turn = ({ SheetDefNum }: Def, isOn: boolean) => {
    // One taken from a group that may open all leaves it each of the others by itself.
    const had = now.isAll ? rows.map((one) => one.SheetDefNum) : now.nums;
    const nums = isOn ? [...had, SheetDefNum] : had.filter((one) => one !== SheetDefNum);
    void grant({ isAll: false, nums });
  };

  /** Whoever makes one: the chosen group may open it, which the API lets somebody do with Setup alone. */
  const store = async (body: Body): Promise<Saved<"saveSheetDef">> => {
    const saved = await making.save({ Body: body });
    if (!saved.ok) return saved;
    again("SheetDefs", "SheetFieldDefs");
    const num = saved.data.SheetDef.SheetDefNum;
    if (num && group && !now.isAll) await grant({ isAll: false, nums: [...now.nums, num] });
    return saved;
  };
  const copy = async (bodyOf: () => Promise<Body>) => {
    try {
      const saved = await store(await bodyOf());
      if (!saved.ok) throw saved.error;
      tell({ kind: "done", text: `Copied as ${saved.data.SheetDef.Description}.` });
    } catch (wrong) {
      say(wrong);
    }
  };
  const remove = async (def: Def) => {
    const Path = { SheetDefNum: def.SheetDefNum };
    try {
      // Read before the question: what was asked about is deleted, and nothing that somebody has made of it since.
      const { etag } = await read("getSheetDefWhole", { Path });
      const isSure = await ask({
        title: `Delete ${nameOf(def)}?`,
        text: "The dashboard goes with everything that stands on it, for everybody who has it open. It can't be brought back.",
        yes: "Delete",
        isDanger: true,
      });
      if (!isSure) return;
      const saved = await erasing.save({ Path }, { etag });
      if (!saved.ok) throw saved.error;
      tell({ kind: "done", text: `${nameOf(def)} is deleted.` });
    } catch (wrong) {
      say(wrong instanceof ApiError && wrong.status === 404 ? "Somebody else has deleted it already." : wrong);
    }
    again("SheetDefs", "SheetFieldDefs", "GroupPermissions");
  };
  const add = () =>
    void open(
      <NewDashboard
        store={store}
        isSaving={making.isSaving}
        onClose={(num) => {
          close();
          if (num) setMade(num);
        }}
      />,
      { name: "new dashboard" },
    );

  const columns: readonly EditColumn<Def>[] = [
    { id: "name", head: "Description", kind: "show", show: nameOf },
    {
      id: "allowed",
      head: "Allowed",
      width: "7rem",
      kind: "switch",
      isOn: ({ SheetDefNum }) => now.isAll || now.nums.includes(SheetDefNum),
      why: () => whyNot,
      onChange: turn,
    },
  ];
  const shipped = built.all?.filter(({ SheetType }) => SheetType === kind) ?? [];
  return (
    <>
      <ListPage
        title="Patient Dashboards"
        where={where}
        about="What stands beside the pages of a patient when somebody opens one from the … of the patient. They stand there by their names, so a name that begins with a number comes first."
        isReady={lists !== undefined}
        error={error}
        onRetry={refetch}
        allowed={setup}
        actions={
          <Import dashboards={{ save: store, isSaving: making.isSaving }} onMade={(address) => history.push(address)} />
        }
        onAdd={add}
      >
        <div className={styles.group}>
          <PickField
            label="User group"
            value={group}
            choices={(lists?.UserGroups ?? []).map((one) => ({ value: one.UserGroupNum, text: one.Description }))}
            onChange={setChosen}
          />
          <SwitchField
            label="This group may open all"
            hint="Those made later too"
            checked={now.isAll}
            why={whyNot}
            onChange={(isAll) => void grant({ isAll, nums: isAll ? [] : rows.map((one) => one.SheetDefNum) })}
          />
        </div>
        {rows.length === 0 ? (
          <Nothing>No dashboard yet.</Nothing>
        ) : (
          <EditList
            label="Patient Dashboards"
            rows={rows}
            rowKey={({ SheetDefNum }) => SheetDefNum}
            nameOf={nameOf}
            columns={columns}
            onOpen={({ SheetDefNum }) => history.push(addressOf(SheetDefNum))}
            menu={(def) => [
              { text: "Edit", onSelect: () => history.push(addressOf(def.SheetDefNum)) },
              {
                text: "Duplicate",
                ...setup,
                onSelect: () =>
                  void copy(async () =>
                    copyOf((await read("getSheetDefWhole", { Path: { SheetDefNum: def.SheetDefNum } })).data),
                  ),
              },
              { text: "Export", onSelect: () => void toFile(def) },
              { text: "Delete", isDanger: true, ...setup, onSelect: () => void remove(def) },
            ]}
          />
        )}
      </ListPage>
      <ListPage
        title="Built-in Dashboards"
        where={`${where} > Patient Dashboards`}
        about={
          built.why
            ? `Those that come with the program. ${built.why}`
            : "They never change. To have one of your own, copy it."
        }
        isReady
        error={null}
        onRetry={refetch}
      >
        {shipped.length > 0 && (
          <EditList
            label="Built-in Dashboards"
            rows={shipped}
            rowKey={(one) => shipped.indexOf(one)}
            nameOf={({ Description }) => Description}
            columns={[{ id: "name", head: "Description", kind: "show", show: ({ Description }) => Description }]}
            menu={(one) => [
              {
                text: "Copy",
                ...setup,
                onSelect: () =>
                  void copy(async () => {
                    const whole = await readBuiltIn(one);
                    if (!whole?.SheetDef || !whole.Fields) throw new Error("It didn't come with its fields");
                    return copyOfBuiltIn(whole);
                  }),
              },
            ]}
          />
        )}
      </ListPage>
    </>
  );
}

function NewDashboard({
  store,
  isSaving,
  onClose,
}: {
  store: (body: Body) => Promise<Saved<"saveSheetDef">>;
  isSaving: boolean;
  /** With the number of the one that was made. */
  onClose: (num: number | null) => void;
}) {
  const made = useRef<number | null>(null);
  const size = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : 0);
  return (
    <RecordPanel<{ Description: string; Width: string; Height: string }>
      title="New Dashboard"
      // As the Windows app begins one.
      first={{ Description: "", Width: "400", Height: "800" }}
      fields={() => [
        { kind: "text", name: "Description", label: "Description", required: true, letters: 40 },
        { kind: "text", name: "Width", label: "Width", hint: "400 fits beside a page", isNumber: true, letters: 6 },
        { kind: "text", name: "Height", label: "Height", isNumber: true, letters: 6 },
      ]}
      faultOf={({ Description, Width, Height }) =>
        nameFault(Description, kind) ??
        (size(Width) < 10 || size(Width) > 2000
          ? "Width: a number from 10 to 2000."
          : size(Height) < 10 || size(Height) > 4000
            ? "Height: a number from 10 to 4000."
            : null)
      }
      isSaving={isSaving}
      onSave={async ({ Description, Width, Height }) => {
        const saved = await store({
          SheetDef: {
            SheetType: kind,
            Description,
            FontName: usualFont,
            FontSize: 9,
            Width: size(Width),
            Height: size(Height),
            PageCount: 1,
          },
          Fields: [],
        });
        if (!saved.ok) return faultText(saved.error);
        made.current = saved.data.SheetDef.SheetDefNum ?? null;
        return null;
      }}
      onClose={() => onClose(made.current)}
    />
  );
}
