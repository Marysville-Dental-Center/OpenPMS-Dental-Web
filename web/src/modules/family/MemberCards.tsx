// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import type { Schemas } from "../../api/types";
import { useOpenPanel } from "../../app/panels";
import { lettersOf } from "../../app/patient";
import { useRights } from "../../app/rights";
import { ShownPatientLink } from "../../app/ShownPatientLink";
import { Card } from "../../ui/Card";
import { useToday } from "../../ui/dates";
import { Face, Mark } from "../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Actions, type Doing, entryOf } from "./Actions";
import type { CardActions } from "./card-actions";
import styles from "./Family.module.css";
import type { Lists } from "./lists";
import { type MemberActionName, type MemberCard, memberActions, memberCards } from "./member-cards";
import { Picture } from "./Picture";

/** Above these stands a line. */
const begins: ReadonlySet<MemberActionName> = new Set(["Set Guarantor", "Delete"]);

function Member({ member, menu, picture }: { member: MemberCard; menu: MenuEntries; picture?: Schemas["Document"] }) {
  const face = <Face letters={lettersOf(member.fullName)} size="large" />;
  return (
    <li className={`${styles.member} ${member.isShown ? styles.shown : ""}`} aria-current={member.isShown || undefined}>
      {picture ? <Picture document={picture}>{face}</Picture> : face}
      <div className={styles.about}>
        <p className={styles.name}>
          {/* A click anywhere on the card goes to this member; with Ctrl it opens beside. */}
          {member.isShown ? (
            <strong>{member.fullName}</strong>
          ) : (
            <ShownPatientLink PatNum={member.PatNum} to={`/patients/${member.PatNum}/family`} className={styles.person}>
              {member.fullName}
            </ShownPatientLink>
          )}
          {member.isGuarantor && <Mark kind="accent">Guarantor</Mark>}
        </p>
        <p className={styles.quiet}>{member.line}</p>
        {member.recallDay && (
          <p className={styles.quiet}>
            Recall due <span className={member.isOverdue ? styles.alert : ""}>{member.recallDay}</span>
          </p>
        )}
      </div>
      <MenuButton kind="subtle" icon="more" iconOnly head={member.fullName} entries={menu}>
        {`More for ${member.fullName}`}
      </MenuButton>
    </li>
  );
}

export function MemberCards({
  answer,
  lists,
  actions,
  doing,
}: {
  answer: Schemas["FamilyModule"];
  lists: Lists;
  actions: CardActions;
  /** What the menu of a member does. */
  doing: (PatNum: number) => Doing;
}) {
  const today = useToday();
  const { missing } = useRights();
  const openPanel = useOpenPanel();
  const members = useMemo(() => memberCards(answer, lists, today), [answer, lists, today]);
  return (
    <Card
      title="Family members"
      icon="family"
      actions={
        <Actions
          of={actions}
          more="More for the family"
          doing={{ Add: () => void openPanel("patient-edit", { JoinPatNum: answer.PatNum }) }}
        />
      }
    >
      <ul className={styles.members}>
        {members.map((member) => (
          <Member
            key={member.PatNum}
            member={member}
            menu={memberActions(member, answer, missing, lists.isElsewhere).flatMap((one) => [
              ...(begins.has(one.name) ? (["line"] as const) : []),
              entryOf(one, doing(member.PatNum)),
            ])}
            {...(member.isShown && lists.hasPictures && answer.Picture && { picture: answer.Picture })}
          />
        ))}
      </ul>
    </Card>
  );
}
