// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit patient as a page of its own, for a bookmark or a second window. Saving and Cancel lead to the family.
import { useRouter } from "@tanstack/react-router";
import type { PageProps } from "../../../app/built";
import { useSidePanel } from "../../../app/panel";
import { addressFor } from "../../../app/places";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useKeys } from "../../../ui/keys";
import { Empty } from "../../../ui/States";
import styles from "../edit/Edit.module.css";
import type { ShellProps } from "../edit/EditPatient";
import { OpenPatient } from "../edit/OpenPatient";

export default function PatientEditPage({ number }: PageProps) {
  const router = useRouter();
  if (!number)
    return (
      <div className={styles.page}>
        <PageHead title="Edit patient" />
        <Empty title="No patient is selected" />
      </div>
    );
  const goToFamily = () => router.history.push(addressFor("family", "", number) ?? "/");
  return (
    <OpenPatient
      key={number}
      who={{ PatNum: number }}
      shell={(props) => <Page {...props} onCancel={goToFamily} />}
      onSaved={goToFamily}
    />
  );
}

function Page({ title, message, isSaving, onSave, children, onCancel }: ShellProps & { onCancel: () => void }) {
  const { mayLeave } = useSidePanel();
  const cancel = async () => {
    if (await mayLeave()) onCancel();
  };
  useKeys(onSave ? [{ keys: "Ctrl+S", does: "Save", run: () => void onSave() }] : []);
  return (
    <div className={styles.page}>
      <PageHead
        title={title}
        actions={
          <>
            {onSave && <span className={styles.quiet}>* Indicates Required Field</span>}
            <Button onPress={() => void cancel()}>Cancel</Button>
            {onSave && (
              <Button kind="primary" busy={isSaving} onPress={() => void onSave()}>
                {isSaving ? "Saving" : "Save"}
              </Button>
            )}
          </>
        }
      />
      {message}
      <div className={styles.sheet}>{children}</div>
    </div>
  );
}
