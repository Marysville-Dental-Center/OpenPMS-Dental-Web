// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link } from "../../app/Link";
import styles from "./Family.module.css";

/** A click on a name selects this patient; with Ctrl it opens beside. */
export const PersonLink = ({ PatNum, name }: { PatNum: number; name: string }) => (
  <Link to={`/patients/${PatNum}/family`} className={styles.person}>
    {name}
  </Link>
);
