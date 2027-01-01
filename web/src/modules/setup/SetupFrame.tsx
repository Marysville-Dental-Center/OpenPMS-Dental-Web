// SPDX-License-Identifier: AGPL-3.0-or-later
// Around every page of Setup: the search for any setting, and at the left what else is in this part of it.
import { useLocation } from "@tanstack/react-router";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useApi } from "../../app/data";
import { Link } from "../../app/Link";
import { useRights } from "../../app/rights";
import { type Blocked, blockedText } from "../../ui/Button";
import { Card, PageHead } from "../../ui/Card";
import { TextField } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Empty } from "../../ui/States";
import { entryAt, type Found, find, findGone, groupAt, marked } from "./entries";
import { type Later, useLater } from "./later";
import { useInfos } from "./preferences/infos";
import styles from "./Setup.module.css";

export function SetupFrame({
  title = "Setup",
  side,
  found,
  children,
}: {
  title?: string;
  /** What stands at the left. Otherwise the pages of the same part of Setup. */
  side?: ReactNode;
  /** What a page itself finds: it stands above the pages with these words. */
  found?: (typed: string) => ReactNode;
  children: ReactNode;
}) {
  const path = useLocation({ select: (location) => location.pathname });
  const whole = useLocation({ select: (location) => `${location.pathname}${location.searchStr}` });
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(path);
  // Another page was chosen from what was found.
  if (at !== path) {
    setAt(path);
    setTyped("");
  }
  return (
    <div className={styles.page}>
      <PageHead title={title}>
        <TextField
          label="Find a setting"
          labelHidden
          type="search"
          placeholder="Find a setting"
          letters={28}
          value={typed}
          onChange={setTyped}
          onKeyDown={(event) => event.key === "Escape" && setTyped("")}
        />
      </PageHead>
      {typed.trim() && (
        <div className={styles.column}>
          {found?.(typed)}
          <WhatWasFound typed={typed} />
        </div>
      )}
      {/* It stays alive meanwhile, with what was typed in it. */}
      <div className={styles.parts} hidden={typed.trim() !== ""}>
        {side ?? <Group path={whole} />}
        <div className={styles.column}>{children}</div>
      </div>
    </div>
  );
}

/** The way back, and the pages beside this one. */
function Group({ path }: { path: string }) {
  const group = groupAt(path);
  return (
    <nav aria-label="Setup" className={styles.side}>
      <Back />
      {group && (
        <>
          <h2>{group.title}</h2>
          <Entries
            entries={group.entries.map(({ name, address }) => ({ name, address }))}
            now={entryAt(group.entries, path)?.address}
          />
        </>
      )}
    </nav>
  );
}

export const Back = () => (
  <Link to="/setup" className={`${styles.entry} ${styles.back}`}>
    <Icon name="left" />
    All of Setup
  </Link>
);

export function Entries({
  entries,
  now,
}: {
  entries: readonly { name: string; address: string }[];
  now: string | undefined;
}) {
  const list = useRef<HTMLUListElement>(null);
  // A long list begins where one is.
  useEffect(() => {
    // In braces: newer browsers give a promise back.
    list.current?.querySelector("[aria-current]")?.scrollIntoView?.({ block: "nearest" });
  }, []);
  return (
    <ul ref={list}>
      {entries.map(({ name, address }) => (
        <li key={name}>
          <Link to={address} className={styles.entry} aria-current={address === now ? "page" : undefined}>
            {name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

const most = 40;

interface More {
  more: readonly Found[];
  ofServer: typeof import("./finds")["ofServer"];
}
const later: Later<More> = { load: () => import("./finds"), now: { more: [], ofServer: () => [] } };

function WhatWasFound({ typed }: { typed: string }) {
  const { more, ofServer } = useLater(later);
  // Anybody may read what the settings of the server are. Without it the others are found all the same.
  const catalog = useApi("getSettingsCatalog", {}, { old: { types: [] } });
  const kept = useMemo(() => ofServer(catalog.data?.data.Items ?? []), [ofServer, catalog.data]);
  const { missing } = useRights();
  const found = find(typed, useInfos(), [...more, ...kept]);
  const gone = findGone(typed);
  if (found.length + gone.length === 0)
    return (
      <Empty title="Nothing has these words">
        <p>The search at the top looks everywhere, also for patients and reports.</p>
      </Empty>
    );
  return (
    <div className={styles.column}>
      {found.length > 0 && (
        <Card title="Pages" icon="settings">
          <p role="status" className={styles.quiet}>{`${found.length} with these words`}</p>
          <ul className={styles.found}>
            {found.slice(0, most).map((one) => (
              <li key={`${one.where} ${one.name} ${one.setting ?? ""}`}>
                <div>
                  <Link to={one.address}>
                    <Marked text={one.name} typed={typed} />
                  </Link>
                  {one.about && (
                    <p className={styles.quiet}>
                      <Marked text={one.about} typed={typed} />
                    </p>
                  )}
                  {one.right && <Needs blocked={missing(one.right)} />}
                </div>
                <span className={styles.quiet}>{one.where}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {gone.length > 0 && (
        <Card title="No longer needed">
          <Gone rows={gone} />
        </Card>
      )}
    </div>
  );
}

/** Who may not change it knows what to ask for. */
const Needs = ({ blocked }: { blocked: Blocked }) => {
  const text = blockedText(blocked);
  return text && <p className={styles.quiet}>{text}</p>;
};

/** What the old menus had, and why it isn't here. */
export const Gone = ({ rows }: { rows: readonly { name: string; why: string }[] }) => (
  <ul className={styles.found}>
    {rows.map(({ name, why }) => (
      <li key={name}>
        <div>
          {name}
          <p className={styles.quiet}>{why}</p>
        </div>
      </li>
    ))}
  </ul>
);

const Marked = ({ text, typed }: { text: string; typed: string }) =>
  marked(text, typed).map((piece) =>
    piece.isFound ? <mark key={piece.at}>{piece.text}</mark> : <span key={piece.at}>{piece.text}</span>,
  );
