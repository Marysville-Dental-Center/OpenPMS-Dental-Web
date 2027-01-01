// SPDX-License-Identifier: AGPL-3.0-or-later
// What the groups chosen for a user let them do together (the tree beside the groups in FormUserEdit.cs). It is only looked at here.
import { useState } from "react";
import { useNow } from "../../../app/clock";
import { TextField } from "../../../ui/Field";
import styles from "./Security.module.css";
import { findIn, type Grant, givenIn, limitWords, type Node, permissionsIn, stateOf, togetherOf, tree } from "./tree";

const all = permissionsIn(tree).length;

export function Given({ grants, groups }: { grants: readonly Grant[]; groups: readonly number[] }) {
  const today = useNow().day;
  const [typed, setTyped] = useState("");
  const own = togetherOf(grants, groups);
  const given = givenIn(tree, own);
  const count = permissionsIn(tree).filter((one) => stateOf(own, one) !== "none").length;
  const nodes = findIn(given, typed);
  const draw = (node: Node) => {
    const isGiven = node.permission !== null && stateOf(own, node.permission) !== "none";
    const limit = node.permission && limitWords(own, node.permission, today);
    return (
      <li key={node.id}>
        {isGiven ? node.text : <span className={styles.hint}>{node.text}</span>}
        {limit && <span className={styles.hint}>{` (${limit})`}</span>}
        {node.children.length > 0 && <ul>{node.children.map(draw)}</ul>}
      </li>
    );
  };
  return (
    <>
      <p role="status">{`${count} of ${all} permissions, from the user groups chosen here`}</p>
      <TextField label="Find a permission" type="search" value={typed} onChange={setTyped} />
      <ul className={styles.given} aria-label="What the user may do">
        {nodes.map(draw)}
      </ul>
      {nodes.length === 0 && (
        <p>{typed.trim() ? "Nothing with these words is given." : "These groups give no permission."}</p>
      )}
    </>
  );
}
