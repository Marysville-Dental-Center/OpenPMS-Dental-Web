// SPDX-License-Identifier: AGPL-3.0-or-later
// The permissions of a group as the security window has them: a tree with headings, what is given, and the limits by date
// (UserControlSecurityTree.cs).
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { type Permission, permissionName } from "../../../app/rights";
import { shortDate } from "../../../ui/dates";
import { datedText, treeText } from "./tree.data";

export type Grant = ListRows["GroupPermissions"];
export type PermType = Schemas["EnumPermType"];

export interface Node {
  /** The permission, or the words of a heading. */
  id: string;
  permission: Permission | null;
  text: string;
  children: readonly Node[];
}

interface Growing extends Node {
  children: Growing[];
}

function grow(text: string): readonly Node[] {
  const top: Growing[] = [];
  const open: Growing[] = [];
  for (const line of text.trim().split("\n")) {
    const word = line.trim();
    const depth = (line.length - line.trimStart().length) / 2;
    const isHeading = word.startsWith('"');
    const name = isHeading ? word.slice(1, -1) : word;
    const node: Growing = {
      id: isHeading ? `${open[depth - 1]?.id ?? ""}>${name}` : name,
      permission: isHeading ? null : (name as Permission),
      text: isHeading ? name : permissionName(name),
      children: [],
    };
    (depth === 0 ? top : (open[depth - 1]?.children ?? top)).push(node);
    open[depth] = node;
  }
  return top;
}

export const tree: readonly Node[] = grow(treeText);
const dated = new Set(datedText.split(" "));
export const takesDates = (permission: string): boolean => dated.has(permission);

export const permissionsIn = (nodes: readonly Node[]): readonly Permission[] =>
  nodes.flatMap((node) => [...(node.permission ? [node.permission] : []), ...permissionsIn(node.children)]);

/** Those of which a group may have single items only: reports, adjustment types. */
export const ofItems = ["Reports", "AdjustmentTypeDeny"] as const;
export type OfItems = (typeof ofItems)[number];
export const isOfItems = (permission: string): permission is OfItems => ofItems.some((one) => one === permission);

export type State = "all" | "some" | "none";

const isLimited = ({ NewerDate, NewerDays }: Grant) => Boolean(dateOf(NewerDate) || NewerDays);
/** The program writes no date as the year 1. */
export const dateOf = (date: string | null | undefined): string | null =>
  date && date.slice(0, 4) > "1880" ? date.slice(0, 10) : null;

/** From when on a grant goes; the smaller, the more it gives. */
function reach(grant: Grant, today: string): string {
  if (!isLimited(grant)) return "";
  const date = dateOf(grant.NewerDate);
  if (date) return date;
  return new Date(Date.parse(`${today}T12:00:00Z`) - grant.NewerDays * 86_400_000).toISOString().slice(0, 10);
}

/** What several groups give together is the most that one of them gives. */
export function bestOf(grants: readonly Grant[], permission: string, today: string): Grant | undefined {
  return grants
    .filter(({ PermType }) => PermType === permission)
    .sort((one, other) => reach(one, today).localeCompare(reach(other, today)))[0];
}

export function stateOf(grants: readonly Grant[], permission: string): State {
  const own = grants.filter(({ PermType }) => PermType === permission);
  if (own.length === 0) return "none";
  return isOfItems(permission) && own.every(({ FKey }) => FKey !== 0) ? "some" : "all";
}

/** What stands behind a permission: the limit, or how many of its items. */
export function limitWords(grants: readonly Grant[], permission: string, today: string): string {
  const own = grants.filter(({ PermType }) => PermType === permission);
  if (permission === "AdjustmentTypeDeny")
    return own.length === 0 ? "" : `${own.some(({ FKey }) => FKey === 0) ? "All" : own.length} adjustment types denied`;
  if (permission === "Reports")
    return own.length === 0 || own.some(({ FKey }) => FKey === 0) ? "" : `${own.length} reports only`;
  const best = bestOf(own, permission, today);
  const date = dateOf(best?.NewerDate);
  if (date) return `if date newer than ${shortDate(date)}`;
  return best?.NewerDays ? `if days newer than ${best.NewerDays}` : "";
}

/** What the members of all these groups have: the most that one of them gives, but an adjustment type is denied only when each of them denies it. */
export function togetherOf(grants: readonly Grant[], groups: readonly number[]): readonly Grant[] {
  const own = grants.filter(({ UserGroupNum }) => UserGroupNum !== null && groups.includes(UserGroupNum));
  const isDenied = ({ FKey }: Grant) =>
    groups.every((group) =>
      own.some(
        (one) =>
          one.PermType === "AdjustmentTypeDeny" && one.UserGroupNum === group && (one.FKey === 0 || one.FKey === FKey),
      ),
    );
  const seen = new Set<string>();
  return own.filter((one) => {
    if (!isOfItems(one.PermType)) return true;
    const key = `${one.PermType} ${one.FKey}`;
    if (seen.has(key) || (one.PermType === "AdjustmentTypeDeny" && !isDenied(one))) return false;
    seen.add(key);
    return true;
  });
}

/** The tree without what nobody gives. What stands above something that is given stays. */
export function givenIn(nodes: readonly Node[], grants: readonly Grant[]): readonly Node[] {
  return nodes.flatMap((node) => {
    const children = givenIn(node.children, grants);
    const isGiven = node.permission !== null && stateOf(grants, node.permission) !== "none";
    return isGiven || children.length > 0 ? [{ ...node, children }] : [];
  });
}

/** How many of a part are given: "9 of 71". */
export function countOf(node: Node, grants: readonly Grant[]): { given: number; all: number } {
  const names = permissionsIn([node]);
  const given = new Set(grants.map(({ PermType }) => PermType as string));
  return { given: names.filter((one) => given.has(one)).length, all: names.length };
}

/** The parts of the tree that have the words, with everything above them, and everything below a heading that has them. */
export function findIn(nodes: readonly Node[], typed: string): readonly Node[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return nodes;
  return nodes.flatMap((node) => {
    if (words.every((word) => `${node.text} ${node.permission ?? ""}`.toLowerCase().includes(word))) return [node];
    const children = findIn(node.children, typed);
    return children.length > 0 ? [{ ...node, children }] : [];
  });
}

/** The days a limit can have at most. */
export const mostDays = 3000;

/** Every row of the category is stored as all, as the Windows app does. */
export const areAll = (chosen: ReadonlySet<number>, all: readonly number[]): boolean =>
  all.length > 0 && all.every((one) => chosen.has(one));
