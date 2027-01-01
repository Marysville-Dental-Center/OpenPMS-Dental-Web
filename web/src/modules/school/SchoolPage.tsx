// SPDX-License-Identifier: AGPL-3.0-or-later
// A dental school: what its students have done, how they were graded, and what both go by. Each part has its address, `?part=evaluations`.
import type { ComponentType } from "react";
import { useAddress } from "../../app/address";
import { Link } from "../../app/Link";
import { useLists } from "../../app/lists";
import { PageHead } from "../../ui/Card";
import { Loading } from "../../ui/States";
import { Evaluations } from "./Evaluations";
import { EvaluationForms } from "./Forms";
import { Classes, Courses } from "./Lists";
import { Requirements } from "./Needed";
import { EvaluationReport } from "./Report";
import { ClassRequirements, StudentRequirements, useMe } from "./Requirements";
import { GradingScales } from "./Scales";
import styles from "./School.module.css";
import { Dispensary, Groups } from "./Setup";

const parts: readonly (readonly [id: string, name: string, part: ComponentType])[] = [
  ["requirements", "Student Requirements", ClassRequirements],
  ["evaluations", "Evaluations", Evaluations],
  ["report", "Report of Evaluations", EvaluationReport],
  ["dispensary", "Dispensary", Dispensary],
  ["classes", "Classes", Classes],
  ["courses", "Courses", Courses],
  ["needed", "Requirements Needed", Requirements],
  ["forms", "Evaluation Definitions", EvaluationForms],
  ["scales", "Grading Scales", GradingScales],
  ["groups", "User Groups", Groups],
];

export function SchoolPage() {
  const [{ part, student }] = useAddress();
  const { lists } = useLists("Providers");
  const me = useMe();
  const [id, , Part] = parts.find(([one]) => one === part) ?? parts[0] ?? ["", "", Classes];
  // A student sees their own requirements, as in the Windows app.
  const shown = Number(student) || (me.isStudent ? me.own?.ProvNum : undefined);
  return (
    <div className={styles.page}>
      <PageHead title="Dental School" />
      <div className={styles.parts}>
        <nav aria-label="Dental School">
          <ul className={styles.side}>
            {parts.map(([one, name]) => (
              <li key={one}>
                <Link
                  to={one === "requirements" ? "/school" : `/school?part=${one}`}
                  className={styles.entry}
                  aria-current={one === id ? "page" : undefined}
                >
                  {name}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/setup/providers" className={styles.entry}>
                Students and instructors
              </Link>
            </li>
          </ul>
        </nav>
        <div className={styles.column} key={id}>
          {id === "requirements" && lists && !me.isKnown ? (
            <Loading />
          ) : id === "requirements" && shown ? (
            <StudentRequirements ProvNum={shown} />
          ) : (
            <Part />
          )}
        </div>
      </div>
    </div>
  );
}
