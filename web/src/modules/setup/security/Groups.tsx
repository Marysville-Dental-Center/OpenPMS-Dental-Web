// SPDX-License-Identifier: AGPL-3.0-or-later
// Security: what each group may do (UserControlSecurityUserGroup.cs, tab User Groups, and its tree). Each tick is saved at once.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useNow } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { type Lists, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { type Permission, useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import setup from "../Setup.module.css";
import { GroupPanel } from "./GroupPanel";
import { ItemsPanel } from "./ItemsPanel";
import { LimitPanel } from "./LimitPanel";
import { isGroupOfLastAdmins } from "./lastAdmin";
import styles from "./Security.module.css";
import {
  bestOf,
  countOf,
  findIn,
  type Grant,
  isOfItems,
  limitWords,
  type Node,
  permissionsIn,
  stateOf,
  takesDates,
  tree,
} from "./tree";
import { abouts } from "./tree.data";
import { lastGroupWords } from "./user";

export type GroupLists = Lists<
  "UserGroups" | "UserGroupAttaches" | "Userods" | "GroupPermissions" | "Defs" | "DisplayReports" | "Prefs"
>;
export type Change = Schemas["GroupPermissionChange"];

const all = permissionsIn(tree).length;

export function Groups() {
  const { lists } = useLists(
    "UserGroups",
    "UserGroupAttaches",
    "Userods",
    "GroupPermissions",
    "Defs",
    "DisplayReports",
    "Prefs",
  );
  const { open, close } = useSidePanel();
  const { missing } = useRights();
  const [chosen, setChosen] = useState<number | null>(null);
  const admin = missing("SecurityAdmin");
  if (!lists) return <Loading />;
  const groups = lists.UserGroups.filter(({ IsFromCentralManager }) => !IsFromCentralManager);
  const now = groups.find(({ UserGroupNum }) => UserGroupNum === chosen) ?? groups[0];
  const usersOf = (number: number) =>
    lists.Userods.filter(
      (user) =>
        !user.IsHidden &&
        lists.UserGroupAttaches.some((one) => one.UserNum === user.UserNum && one.UserGroupNum === number),
    );
  const edit = (group?: (typeof groups)[number]) =>
    void open(
      <GroupPanel
        key={group?.UserGroupNum ?? 0}
        group={group}
        defaultGroup={Number(lists.Prefs.find(({ PrefName }) => PrefName === "DefaultUserGroup")?.ValueString)}
        onAdded={setChosen}
        onClose={close}
      />,
    );
  return (
    <div className={styles.groups}>
      <nav aria-label="User Group" className={setup.side}>
        <h2>User Group</h2>
        <ul>
          {groups.map((one) => (
            <li key={one.UserGroupNum}>
              <button
                type="button"
                className={setup.entry}
                aria-current={one === now || undefined}
                onClick={() => setChosen(one.UserGroupNum)}
              >
                {one.Description}
                <span className={styles.hint}>{usersOf(one.UserGroupNum).length}</span>
              </button>
            </li>
          ))}
        </ul>
        <Button icon="add" {...admin} onPress={() => edit()}>
          Add Group
        </Button>
      </nav>
      {now && <Tree key={now.UserGroupNum} group={now} lists={lists} />}
      {now && (
        <Card title="Users currently associated">
          <ul className={styles.users}>
            {usersOf(now.UserGroupNum).map(({ UserNum, UserName }) => (
              <li key={UserNum}>{UserName}</li>
            ))}
            {usersOf(now.UserGroupNum).length === 0 && <li>None</li>}
          </ul>
          <Button {...admin} onPress={() => edit(now)}>
            Edit Group
          </Button>
          <p className={styles.hint}>A change is kept at once and goes for these users.</p>
        </Card>
      )}
    </div>
  );
}

function Tree({ group, lists }: { group: GroupLists["UserGroups"][number]; lists: GroupLists }) {
  const UserGroupNum = group.UserGroupNum;
  const inputs = { Query: { UserGroupNum } };
  const read = useApi("listGroupPermissions", inputs, { old: { types: ["grouppermission.*"] } });
  const { save, isSaving } = useSave("setUserGroupPermissions");
  const again = useListsAgain();
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const ask = useAsk();
  const tell = useTell();
  const today = useNow().day;
  const [typed, setTyped] = useState("");
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const admin = missing("SecurityAdmin");
  const mayNot = Boolean(admin.needs || admin.why);
  if (!read.data) return read.error ? <p role="alert">{faultText(read.error)}</p> : <Loading />;
  const grants = read.data.data.Items as Grant[];
  const given = new Set(grants.map(({ PermType }) => PermType as string));
  const count = permissionsIn(tree).filter((one) => given.has(one)).length;

  /** Nothing when it went well. */
  const change = async (Body: Change): Promise<string | null> => {
    const saved = await save(
      { Path: { UserGroupNum }, Body },
      // newest: one permission at a time, each of what one sees
      { etag: read.data.etag, screens: [{ name: "listGroupPermissions", inputs }] },
    );
    again("GroupPermissions");
    if (saved.ok) return null;
    void read.refetch();
    return faultText(saved.error);
  };
  const count1 = async (Body: Change) => {
    const fault = await change(Body);
    if (fault) tell({ kind: "danger", text: fault });
  };
  const limit = (permission: Permission) =>
    void open(
      <LimitPanel permission={permission} grant={bestOf(grants, permission, today)} onSave={change} onClose={close} />,
      { name: `limit ${permission}` },
    );
  const items = (permission: "Reports" | "AdjustmentTypeDeny") =>
    void open(
      <ItemsPanel
        permission={permission}
        group={group}
        lists={lists}
        chosen={grants.flatMap(({ PermType, FKey }) => (PermType === permission ? [FKey] : []))}
        onDeny={change}
        onSaved={() => void read.refetch()}
        onClose={close}
      />,
    );
  const turn = async (permission: Permission) => {
    if (isOfItems(permission)) return items(permission);
    if (stateOf(grants, permission) === "none") {
      if (takesDates(permission)) return limit(permission);
      return count1({ Grant: [{ PermType: permission }] });
    }
    if (permission === "SecurityAdmin") {
      let isLast: boolean;
      try {
        isLast = await isGroupOfLastAdmins(lists, UserGroupNum);
      } catch (error) {
        return tell({ kind: "danger", text: faultText(error) });
      }
      const text = isLast
        ? lastGroupWords
        : "Users of this group alone can't change users, groups and the security settings any more.";
      const question = { title: "Take Security Admin away?", text, yes: "Take it away", isCareful: true };
      if (!(await ask({ ...question, isDanger: isLast }))) return;
    }
    return count1({ Revoke: [permission] });
  };
  const everything = async (isAll: boolean) => {
    const text = isAll
      ? `${group.Description} gets every permission but Security Admin. Limits by date that are there stay.`
      : `All permissions but Security Admin are taken from ${group.Description}, and every adjustment type is denied.`;
    if (
      await ask({ title: isAll ? "Set All?" : "Set None?", text, yes: isAll ? "Set All" : "Set None", isCareful: true })
    )
      await count1(isAll ? { SetAll: true } : { SetNone: true });
  };

  const nodes = findIn(tree, typed);
  const draw = (node: Node, depth: number) => {
    const isOpen = typed.trim() !== "" || opened.has(node.id) || depth > 0;
    const state = node.permission && stateOf(grants, node.permission);
    const words = node.permission && limitWords(grants, node.permission, today);
    const counted = depth === 0 && countOf(node, grants);
    return (
      <li key={node.id}>
        <div className={styles.node}>
          {depth === 0 && (
            <button
              type="button"
              className={styles.opener}
              aria-expanded={isOpen}
              aria-label={`${node.text}: its permissions`}
              disabled={node.children.length === 0}
              onClick={() => {
                const next = new Set(opened);
                if (!next.delete(node.id)) next.add(node.id);
                setOpened(next);
              }}
            >
              {node.children.length > 0 && <Icon name={isOpen ? "down" : "right"} />}
            </button>
          )}
          {node.permission ? (
            <label>
              <input
                type="checkbox"
                checked={state !== "none"}
                aria-checked={state === "some" ? "mixed" : state === "all"}
                disabled={mayNot || isSaving}
                onChange={() => node.permission && void turn(node.permission)}
              />
              <span>
                {node.text}
                {abouts[node.permission] && <span className={styles.hint}> {abouts[node.permission]}</span>}
              </span>
            </label>
          ) : (
            <strong>{node.text}</strong>
          )}
          {words && node.permission && (
            <button
              type="button"
              className={styles.limit}
              disabled={mayNot}
              aria-label={`${node.text}: ${words}`}
              onClick={() => {
                const permission = node.permission;
                if (permission) isOfItems(permission) ? items(permission) : limit(permission);
              }}
            >
              {words}
            </button>
          )}
          {!words && state === "all" && node.permission && takesDates(node.permission) && !mayNot && (
            <button
              type="button"
              className={styles.limit}
              aria-label={`${node.text}: set a limit by date`}
              onClick={() => node.permission && limit(node.permission)}
            >
              no limit
            </button>
          )}
          {counted && counted.all > 1 && <span className={styles.count}>{`${counted.given} of ${counted.all}`}</span>}
        </div>
        {isOpen && node.children.length > 0 && <ul>{node.children.map((child) => draw(child, depth + 1))}</ul>}
      </li>
    );
  };
  return (
    <Card
      title={group.Description}
      actions={
        <>
          <Button {...admin} busy={isSaving} onPress={() => void everything(false)}>
            Set None
          </Button>
          <Button {...admin} busy={isSaving} onPress={() => void everything(true)}>
            Set All
          </Button>
        </>
      }
    >
      <p className={styles.hint} role="status">{`${count} of ${all} permissions`}</p>
      <TextField label="Find a permission" type="search" value={typed} onChange={setTyped} />
      <ul className={styles.tree} aria-label={`Permissions of ${group.Description}`}>
        {nodes.map((node) => draw(node, 0))}
      </ul>
      {nodes.length === 0 && <p>No permission has these words.</p>}
    </Card>
  );
}
