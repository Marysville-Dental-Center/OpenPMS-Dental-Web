// SPDX-License-Identifier: AGPL-3.0-or-later
// A page of settings with its name and its place, what else belongs to it, and the bar that saves what was changed.
import type { ReactNode } from "react";
import type { Permission } from "../../../app/rights";
import { Loading } from "../../../ui/States";
import { faultText } from "../asking";
import { groupsShown } from "../preferences/edit";
import type { Page } from "../preferences/rows";
import { Changed, Groups } from "../preferences/Settings";
import { usePreferences } from "../preferences/usePreferences";
import styles from "../Setup.module.css";

export function PreferencePage({
  page,
  where,
  right = "Setup",
  children,
}: {
  page: Page;
  /** Without it the page has its title already. */
  where?: string;
  right?: Permission;
  children?: ReactNode;
}) {
  const settings = usePreferences(right);
  if (!settings.lists) return settings.error ? <p role="alert">{faultText(settings.error)}</p> : <Loading />;
  return (
    <>
      {where && (
        <div>
          <h2>{page.title}</h2>
          <p className={styles.quiet}>{where}</p>
          {settings.isLocked && <p className={styles.quiet}>You may look at it only.</p>}
        </div>
      )}
      <Groups groups={groupsShown(page, settings.see)} settings={settings} />
      {children}
      <Changed settings={settings} />
    </>
  );
}
