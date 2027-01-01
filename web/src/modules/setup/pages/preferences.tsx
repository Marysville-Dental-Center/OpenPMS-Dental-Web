import type { PageProps } from "../../../app/built";
import { Link } from "../../../app/Link";
import { troubleOf } from "../../../app/problems";
import { Card } from "../../../ui/Card";
import { Empty, Failed, Loading } from "../../../ui/States";
import { findSettings, groupsShown, pagesShown } from "../preferences/edit";
import { useInfos } from "../preferences/infos";
import styles from "../preferences/Preferences.module.css";
import { addressOfPage, pages } from "../preferences/pages";
import type { Group, Page } from "../preferences/rows";
import { Changed, Groups, Rows } from "../preferences/Settings";
import { type Preferences as Settings, usePreferences } from "../preferences/usePreferences";
import setup from "../Setup.module.css";
import { Back, SetupFrame } from "../SetupFrame";

export default function Preferences({ page: id }: PageProps) {
  const settings = usePreferences("Setup", "/setup/preferences");
  const { lists, error, refetch, see } = settings;
  const shown = pagesShown(see);
  const page = id === undefined ? shown[0] : shown.find((one) => one.id === id);
  const trouble = error && !lists ? troubleOf(error) : null;
  const side = (
    <nav aria-label="Preferences" className={setup.side}>
      <Back />
      <ul>
        {(lists ? shown : pages.filter(({ isShown }) => !isShown)).map((one) => (
          <li key={one.id}>
            <Link
              to={addressOfPage(one)}
              className={`${setup.entry} ${one.isPart ? styles.part : ""}`}
              aria-current={one.id === page?.id ? "page" : undefined}
            >
              {one.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
  return (
    <SetupFrame side={side} found={(typed) => lists && <Found typed={typed} settings={settings} />}>
      {lists ? (
        page ? (
          <One key={page.id} page={page} settings={settings} />
        ) : (
          <Empty title="There is no such page" />
        )
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={refetch}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
      <Changed settings={settings} />
    </SetupFrame>
  );
}

function One({ page, settings }: { page: Page; settings: Settings }) {
  return (
    <>
      <div className={styles.head}>
        <div>
          <h2>{page.title}</h2>
          <p className={styles.side}>Setup &gt; Preferences</p>
        </div>
        <p className={styles.side}>
          {settings.isLocked
            ? "You may look at it only: it needs the permission Setup."
            : "Goes for the whole practice"}
        </p>
      </div>
      <Groups groups={groupsShown(page, settings.see)} settings={settings} />
    </>
  );
}

const most = 10;

/** With a word in the search: the settings with it, which can be changed there and then. */
function Found({ typed, settings }: { typed: string; settings: Settings }) {
  const found = findSettings(typed, settings.see, useInfos());
  const all = found.reduce((sum, { count }) => sum + count, 0);
  if (all === 0) return null;
  return (
    <section aria-label="Settings with these words">
      <p role="status" className={styles.side}>{`${all} settings with these words`}</p>
      <div className={styles.groups}>
        {found.map(({ page, groups, count }) => (
          <Card
            key={page.id}
            title={page.title}
            actions={
              <Link to={addressOfPage(page)}>
                {count > most ? `${count - most} more, open the page` : "Open the page"}
              </Link>
            }
          >
            {firstOf(groups).map((group) => (
              <Rows key={group.title} group={group} settings={settings} />
            ))}
          </Card>
        ))}
      </div>
      <Changed settings={settings} />
    </section>
  );
}

function firstOf(groups: readonly Group[]): readonly Group[] {
  let left = most;
  return groups.flatMap(({ title, rows }) => {
    const some = rows.slice(0, left);
    left -= some.length;
    return some.length > 0 ? [{ title, rows: some }] : [];
  });
}
