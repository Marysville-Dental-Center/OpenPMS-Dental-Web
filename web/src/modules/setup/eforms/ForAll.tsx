// SPDX-License-Identifier: AGPL-3.0-or-later
// What counts for all eForms (FrmEFormSetup): the space around a field that has none of its own, and two rules of the import.
import { useState } from "react";
import { ApiError } from "../../../api/client";
import { type Lists, useLists } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { CheckField, Fields, TextField } from "../../../ui/Field";
import { faultText, useListsAgain, useSaid } from "../asking";
import { ListPage } from "../ListPage";
import styles from "./EForms.module.css";
import { changesOf, type Settings, settingsOf, spaceFault } from "./eforms";

export function ForAll() {
  const { lists, error, refetch } = useLists("Prefs");
  return (
    <ListPage
      title="eForm Setup"
      where="Setup > Forms and Notes > eForms"
      about="They count for every eForm that has no space of its own, and for each import."
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
    >
      {lists && <Form prefs={lists.Prefs} />}
    </ListPage>
  );
}

function Form({ prefs }: { prefs: Lists<"Prefs">["Prefs"] }) {
  const { missing, may } = useRights();
  const { save, isSaving } = useSave("savePreferences");
  const again = useListsAgain();
  const said = useSaid();
  // With what one saw when one began, so that a colleague's newer value isn't written over.
  const [draft, setDraft] = useState<{ seen: typeof prefs; now: Settings } | null>(null);
  const [fault, setFault] = useState("");
  const shown = draft?.now ?? settingsOf(prefs);
  const changes = draft ? changesOf(draft.seen, draft.now) : [];
  const readOnly = !may("Setup");
  const faults = { below: spaceFault(shown.below), right: spaceFault(shown.right) };
  const isWrong = Boolean(faults.below || faults.right);
  const isChanged = draft !== null && (isWrong || changes.length > 0);
  useUnsaved(isChanged);
  const set = (change: Partial<Settings>) => {
    setFault("");
    setDraft({ seen: draft?.seen ?? prefs, now: { ...shown, ...change } });
  };
  const send = async () => {
    const saved = await save({ Body: { Items: changes } });
    if (saved.ok) {
      again("Prefs");
      setDraft(null);
      said(saved, "The settings are saved.");
      return;
    }
    const isTheirs = saved.error instanceof ApiError && saved.error.code === "changed_elsewhere";
    if (isTheirs) again("Prefs");
    setFault(
      isTheirs
        ? "Someone else has changed this just now. Press Cancel, look at it, and change it again."
        : faultText(saved.error),
    );
  };
  return (
    <>
      <Fields>
        <TextField
          label="Default space below each field"
          hint="20 is a typical setting"
          inputMode="numeric"
          letters={6}
          readOnly={readOnly}
          value={shown.below}
          fault={isChanged ? faults.below : null}
          onChange={(below) => set({ below })}
        />
        <TextField
          label="Default space to right of each field"
          hint="10 is a typical setting"
          inputMode="numeric"
          letters={6}
          readOnly={readOnly}
          value={shown.right}
          fault={isChanged ? faults.right : null}
          onChange={(right) => set({ right })}
        />
      </Fields>
      <CheckField
        label="Import a typed allergy that matches no allergy in the list as Other"
        readOnly={readOnly}
        checked={shown.allergies}
        onChange={(allergies) => set({ allergies })}
      />
      <CheckField
        label="Import a typed problem that matches no problem in the list as Other"
        readOnly={readOnly}
        checked={shown.problems}
        onChange={(problems) => set({ problems })}
      />
      {fault && <p role="alert">{fault}</p>}
      <div className={styles.buttons}>
        <Button
          {...(!isChanged && { why: "Nothing is changed." })}
          onPress={() => {
            setDraft(null);
            setFault("");
          }}
        >
          Cancel
        </Button>
        <Button
          kind="primary"
          {...(isWrong
            ? { why: "Each space is a whole number from 0 to 100." }
            : changes.length === 0 && { why: "Nothing is changed." })}
          {...missing("Setup")}
          busy={isSaving}
          onPress={() => void send()}
        >
          Save
        </Button>
      </div>
    </>
  );
}
