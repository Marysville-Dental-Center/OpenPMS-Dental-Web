// SPDX-License-Identifier: AGPL-3.0-or-later
// Preferences (FormPreferences.cs): the practice's single choices, page by page. What one changes counts for all pages with one Save.
import { useState } from "react";
import type { PageProps } from "../../../app/built";
import { Link } from "../../../app/Link";
import { troubleOf } from "../../../app/problems";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { Empty, Failed, Loading } from "../../../ui/States";
import { groupsOf } from "../entries";
import { findSettings, groupsShown, pagesShown, rowOf } from "../preferences/edit";
import styles from "../preferences/Preferences.module.css";
import { addressOfPage, noLanguage, pages } from "../preferences/pages";
import type { Group, Page, Row, Way } from "../preferences/rows";
import { Setting } from "../preferences/Setting";
import { type Preferences as Settings, usePreferences } from "../preferences/usePreferences";
import setup from "../Setup.module.css";
import { Back, SetupFrame } from "../SetupFrame";

export default function Preferences({ page: id }: PageProps) {
  const settings = usePreferences();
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
              onClick={settings.stay}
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

const Groups = ({ groups, settings }: { groups: readonly Group[]; settings: Settings }) => (
  <div className={styles.groups}>
    {groups.map((group) => (
      <Card key={group.title} title={group.title} level={3}>
        <Rows group={group} settings={settings} />
      </Card>
    ))}
  </div>
);

function Rows({ group: { hint, rows }, settings }: { group: Group; settings: Settings }) {
  return (
    <>
      {hint && <p className={styles.hint}>{hint}</p>}
      {rows.map((row) =>
        row.kind === "way" ? <To key={row.text} {...row} /> : <Choice key={row.name} row={row} settings={settings} />,
      )}
    </>
  );
}

function Choice({ row, settings }: { row: Row; settings: Settings }) {
  const { lists, draft, faults, see, isLocked, valueNow, change } = settings;
  if (!lists) return null;
  const none = rowOf(noLanguage) as Row;
  return (
    <>
      <Setting
        row={row}
        value={valueNow(row)}
        before={draft[row.name] && (draft[row.name]?.before ?? row.without ?? "")}
        fault={faults[row.name]}
        why={isLocked ? "You may look at it only" : row.why?.(see)}
        practice={lists}
        onChange={(value) => void change(row, value)}
        other={{ value: valueNow(none), onChange: (value) => void change(none, value) }}
      />
      {row.name === "PatientPhoneUsePhonenumberTable" && !isLocked && (
        <div className={styles.way}>
          <span>The numbers of all patients</span>
          <Button busy={settings.isSyncing} onPress={() => void settings.syncPhones()}>
            Sync
          </Button>
        </div>
      )}
    </>
  );
}

const entries = groupsOf("Setup").flatMap((group) => group.entries);
function To({ text, to }: Way) {
  const entry = entries.find(({ name }) => name === to);
  return (
    <p className={styles.way}>
      <span>{text}</span>
      {entry && <Link to={entry.address}>{entry.name}</Link>}
    </p>
  );
}

const most = 10;

/** With a word in the search: the settings with it, which can be changed there and then. */
function Found({ typed, settings }: { typed: string; settings: Settings }) {
  const found = findSettings(typed, settings.see);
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

/** At the foot, as soon as something was changed. */
function Changed({ settings }: { settings: Settings }) {
  const { draft, faults, see, isSaving, save, discard, stay } = settings;
  const [isTold, setTold] = useState(false);
  const count = Object.keys(draft).length;
  if (count === 0) return null;
  const wrong = Object.keys(faults);
  const places = wrong.map((name) => {
    const page = pagesShown(see).find(({ groups }) =>
      groups.some(({ rows }) => rows.some((row) => row.kind !== "way" && row.name === name)),
    );
    return { name, text: rowOf(name)?.text ?? name, page };
  });
  return (
    <section aria-label="What you changed" className={styles.bar}>
      <strong role="status">{`${count} changed`}</strong>
      {isTold && places.length > 0 && (
        <span className={styles.fault}>
          {places.map(({ name, text, page }) => (
            <span key={name}>
              {page ? (
                <Link to={addressOfPage(page)} onClick={stay}>
                  {text}
                </Link>
              ) : (
                text
              )}{" "}
            </span>
          ))}
          must be fixed first.
        </span>
      )}
      <Button
        kind="primary"
        busy={isSaving}
        onPress={() => {
          setTold(true);
          void save();
        }}
      >
        Save
      </Button>
      <Button onPress={discard}>Discard</Button>
    </section>
  );
}
