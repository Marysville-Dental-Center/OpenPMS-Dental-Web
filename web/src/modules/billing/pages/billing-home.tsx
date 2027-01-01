// SPDX-License-Identifier: AGPL-3.0-or-later
// Billing: all that waits, each with a way to it (docs/pages/billing-home.md). The other numbers come with one read of their own.
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { addressFor, isBuilt } from "../../../app/places";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { Icon } from "../../../ui/Icon";
import { Mark, Tile } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import styles from "../Billing.module.css";
import { groups, type Line, reports } from "../home";
import { useWords } from "../lists";
import { useGo } from "../parts";

/** The count alone: no statement is read for it. */
const countOnly = { IsSent: false, Limit: 0 };

export default function BillingHome() {
  const go = useGo();
  const { isKnown, missing } = useRights();
  const { words } = useWords();
  const statements = useApi("getBillingList", { Query: countOnly }, { isOn: isKnown && !missing("Billing").needs });
  const counts = { statements: statements.data?.data.Count };
  return (
    <div className={`${styles.page} ${styles.long}`}>
      <PageHead
        title="Billing"
        actions={
          <>
            {reports.map(({ name, address }) => (
              <Button key={name} onPress={() => go(address)}>
                {name}
              </Button>
            ))}
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                { text: "Import Ins Plans (834)", onSelect: () => go(addressFor("plan-import") ?? "/") },
                ...(words?.pref("LanguageAndRegion").endsWith("-CA")
                  ? [{ text: "Canadian claims", onSelect: () => go(addressFor("canada-claims") ?? "/") }]
                  : []),
              ]}
            >
              More in Billing
            </MenuButton>
          </>
        }
      />
      <div className={styles.home}>
        {groups.map(({ title, lines }) => (
          <Card key={title} title={title} isFlush>
            <ul>
              {lines.map((line) => (
                <li key={line.place}>
                  <Entry
                    line={line}
                    needs={line.needs && missing(line.needs).needs}
                    count={line.counts && counts[line.counts]}
                  />
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}

function Entry({
  line: { name, what, place, icon },
  needs,
  count,
}: {
  line: Line;
  /** The permission that one lacks, by its name. The page itself says it too. */
  needs: string | readonly string[] | undefined;
  count: number | undefined;
}) {
  return (
    <Link to={addressFor(place) ?? "/"}>
      <Tile icon={icon} />
      <span>
        <strong>{name}</strong>
        <small>{needs ? `You need the permission "${needs}".` : what}</small>
      </span>
      {!isBuilt(place) && <Mark>Windows app</Mark>}
      {count !== undefined && <b>{count.toLocaleString("en-US")}</b>}
      <Icon name="right" />
    </Link>
  );
}
