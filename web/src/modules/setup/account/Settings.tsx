// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of settings in Setup > Account, with what each has beside its settings.
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { useSaid } from "../asking";
import { codesIn } from "../codes";
import { rowOf } from "../preferences/edit";
import styles from "../preferences/Preferences.module.css";
import { SettingsPage } from "../preferences/SettingsPage";
import type { Preferences } from "../preferences/usePreferences";
import { BillingAccounts } from "./BillingAccounts";
import { allAtOnce, allocationsPage, cardProceduresPage, electronicBillingPage, usesSignIn } from "./pages";

const where = "Setup > Account";

/** They only fill in the page: what counts is Save. */
function setAll({ change }: Preferences, values: Readonly<Record<string, string>>) {
  for (const [name, value] of Object.entries(values)) {
    const row = rowOf(name);
    if (row) void change(row, value);
  }
}

export const Allocations = () => (
  <SettingsPage
    page={allocationsPage}
    where={where}
    actions={(settings) =>
      !settings.isLocked && (
        <fieldset className={styles.actions} aria-label="Set all at once">
          <span className={styles.hint}>Set all at once, but for Unearned Income</span>
          {Object.entries(allAtOnce).map(([name, values]) => (
            <Button key={name} onPress={() => setAll(settings, values)}>
              {name}
            </Button>
          ))}
        </fieldset>
      )
    }
  />
);

export const CardProcedures = () => (
  <SettingsPage page={cardProceduresPage} where={where}>
    {({ see, isLocked }) => <Sync ProcCodes={[...codesIn(see.now("DefaultCCProcs"))]} isLocked={isLocked} />}
  </SettingsPage>
);

function Sync({ ProcCodes, isLocked }: { ProcCodes: string[]; isLocked: boolean }) {
  const { save, isSaving } = useSave("setDefaultCardProcedures");
  const ask = useAsk();
  const said = useSaid();
  const sync = async () => {
    const list = ProcCodes.length > 0 ? ProcCodes.join(", ") : "no procedures";
    const text = `Every saved card with a recurring charge gets ${list} in place of its own, but for those that are excluded from it and those from the patient portal.`;
    if (!(await ask({ title: "Sync Procs?", text, yes: "Change the cards", isCareful: true }))) return;
    said(await save({ Body: { ProcCodes } }), "The cards have these procedures.");
  };
  return (
    <Card title="Cards that are saved already" level={3}>
      <p className={styles.hint}>They keep their procedures until you put those above on all of them.</p>
      <div>
        <Button busy={isSaving} {...(isLocked && { why: "You may look at it only." })} onPress={() => void sync()}>
          Sync Procs
        </Button>
      </div>
    </Card>
  );
}

export const ElectronicBilling = () => (
  <SettingsPage page={electronicBillingPage} where={where}>
    {({ see, isLocked }) => (
      <BillingAccounts hasClinics={see.hasClinics} usesSignIn={usesSignIn(see)} isLocked={isLocked} />
    )}
  </SettingsPage>
);
