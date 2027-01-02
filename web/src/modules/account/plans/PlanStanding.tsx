// SPDX-License-Identifier: AGPL-3.0-or-later
// Below a plan's figures: since when something is overdue, what is paid ahead and until when that lasts, and money that was entered for another
// one. All of it is the server's answer.
import type { Blocked } from "../../../ui/Button";
import { Mark } from "../../../ui/Mark";
import type { Lists } from "../lists";
import { MoveMoney } from "./MoveMoney";
import own from "./Plan.module.css";
import { overdueText, paidAheadText, type Standing } from "./standing";

export function PlanStanding({
  standing,
  ...move
}: {
  standing: Standing;
  PatNum: number;
  lists: Lists;
  blocked: Blocked;
  onMoved: () => void;
}) {
  const overdue = overdueText(standing);
  const ahead = paidAheadText(standing);
  return (
    <>
      {(overdue || ahead) && (
        <p className={own.standing}>
          {overdue && <Mark kind="attention">{overdue}</Mark>}
          {ahead && <span>{ahead}</span>}
        </p>
      )}
      <MoveMoney standing={standing} {...move} />
    </>
  );
}
