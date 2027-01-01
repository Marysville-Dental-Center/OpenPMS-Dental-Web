// SPDX-License-Identifier: AGPL-3.0-or-later
// What the pages with one list of settings have in common: the card with its place, its words and Add; and until the rows are there, that
// they are on their way or why they aren't.
import type { ReactNode } from "react";
import { troubleOf } from "../../app/problems";
import type { Blocked } from "../../ui/Button";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Failed, Loading } from "../../ui/States";
import styles from "./Setup.module.css";

export function ListPage({
  title,
  where,
  about,
  isReady,
  error,
  onRetry,
  allowed = {},
  onAdd,
  actions,
  children,
}: {
  title: string;
  /** "Setup > Appointments" */
  where: string;
  about?: ReactNode;
  isReady: boolean;
  error: unknown;
  onRetry: () => void;
  /** What is missing to change something. */
  allowed?: Blocked;
  onAdd?: () => void;
  /** Before Add. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const trouble = !isReady && error ? troubleOf(error) : null;
  return (
    <Card
      title={title}
      icon="tasks"
      actions={
        isReady && (
          <>
            {actions}
            {onAdd && (
              <Button kind="primary" icon="add" {...allowed} onPress={onAdd}>
                Add
              </Button>
            )}
          </>
        )
      }
    >
      <p className={styles.quiet}>{`${where} > ${title}`}</p>
      {about && <p className={styles.quiet}>{about}</p>}
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={onRetry}>
          <p>{trouble.text}</p>
        </Failed>
      ) : isReady ? (
        children
      ) : (
        <Loading />
      )}
    </Card>
  );
}
