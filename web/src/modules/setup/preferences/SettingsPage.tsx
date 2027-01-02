// SPDX-License-Identifier: AGPL-3.0-or-later
// A page with cards of settings that are saved together: where it stands, the cards, what it has beside them, and the bar that saves.
import type { ReactNode } from "react";
import type { Permission } from "../../../app/rights";
import { Loading } from "../../../ui/States";
import { faultText } from "../asking";
import styles from "../Setup.module.css";
import { groupsShown } from "./edit";
import type { Page } from "./rows";
import { Changed, Groups } from "./Settings";
import { type Preferences as Settings, usePreferences } from "./usePreferences";

export function SettingsPage({
  page,
  where,
  right = "Setup",
  actions,
  children,
}: {
  page: Page;
  /** "Setup > Account" */
  where: string;
  right?: Permission;
  /** Below the title. */
  actions?: (settings: Settings) => ReactNode;
  /** Below the cards. */
  children?: (settings: Settings) => ReactNode;
}) {
  const settings = usePreferences(right);
  if (!settings.lists) return settings.error ? <p role="alert">{faultText(settings.error)}</p> : <Loading />;
  return (
    <>
      <div>
        <h2>{page.title}</h2>
        <p className={styles.quiet}>{`${where} > ${page.name}`}</p>
        {settings.isLocked && <p className={styles.quiet}>You may look at it only.</p>}
      </div>
      {actions?.(settings)}
      <Groups groups={groupsShown(page, settings.see)} settings={settings} />
      {children?.(settings)}
      <Changed settings={settings} />
    </>
  );
}
