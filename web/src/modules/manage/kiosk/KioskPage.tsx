// SPDX-License-Identifier: AGPL-3.0-or-later
// Kiosk Manager: which screens wait for patients, who is on each, and whose forms come next (FormTerminalManager; docs/pages/kiosk.md).
import { useState } from "react";
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { wordsFor } from "../../../app/form";
import { Link } from "../../../app/Link";
import { useTell } from "../../../app/notice";
import { PatientField } from "../../../app/PatientField";
import { useUnsaved } from "../../../app/panel";
import { nameOf, usePatient } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { Failed, Loading, Nothing } from "../../../ui/States";
import styles from "./Kiosk.module.css";

type Kiosk = Schemas["FrontdeskKiosk"];
const ofKiosks = {
  keepsLast: true,
  old: { types: ["frontdesk.kiosk.updated", "sheet.*", "referencedata.prefs.changed"] },
};
const screens = [{ name: "listFrontdeskKiosks", inputs: {} }] as const;

/** What the page knows better than the words that hold everywhere. */
function kioskWords(error: unknown): string {
  const code = error instanceof ApiError ? error.code : null;
  if (code === "occupied") return "Another patient is on this kiosk by now. Clear it first.";
  if (code === "no_forms") return "There are no sheets to send to the computer or device for the current patient.";
  return wordsFor(error);
}

export function KioskPage() {
  const answer = useApi("listFrontdeskKiosks", {}, ofKiosks);
  const { PatNum: selected } = usePatient();
  const [other, setOther] = useState<number | null>(null);
  const PatNum = other ?? selected;
  const reread = async () => void (await answer.refetch());
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const all = answer.data?.data;
  return (
    <div className={styles.page}>
      <PageHead
        title="Kiosk Manager"
        actions={
          <Button why="A browser can't be a kiosk yet. Start it in the program on the computer that patients use.">
            Start a kiosk on this computer
          </Button>
        }
      />
      {all ? (
        <div className={styles.beside}>
          <div className={styles.stack}>
            {trouble && <p role="alert">{`The kiosks cannot be shown as they are now. ${trouble.title}.`}</p>}
            <Kiosks kiosks={all.Items} PatNum={PatNum} onDone={reread} />
            <Password isStored={all.HasClosePassword} onDone={reread} />
          </div>
          <ToLoad PatNum={PatNum} onChange={setOther} />
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </div>
  );
}

/** The forms that wait for the patient; the same read for the card and for the buttons. */
const useForms = (PatNum: number | null) =>
  useApi("getPatientKioskForms", { Path: { PatNum: PatNum ?? 0 } }, { isOn: PatNum !== null });

function Kiosks({
  kiosks,
  PatNum,
  onDone,
}: {
  kiosks: readonly Kiosk[];
  PatNum: number | null;
  onDone: () => Promise<void>;
}) {
  const ask = useAsk();
  const tell = useTell();
  const forms = useForms(PatNum).data?.data.Forms;
  const { save: load, isSaving: isLoading } = useSave("loadFrontdeskKiosk");
  const { save: clear, isSaving: isClearing } = useSave("clearFrontdeskKiosk");
  const { save: close, isSaving: isClosing } = useSave("closeFrontdeskKiosk");
  const isSaving = isLoading || isClearing || isClosing;
  const whyNotLoad =
    PatNum === null
      ? "There is currently no patient selected to send to the device."
      : forms?.length === 0
        ? "There are no sheets to send to the computer or device for the current patient."
        : undefined;
  const after = async (saved: { ok: true } | { ok: false; error: unknown }) => {
    await onDone();
    if (!saved.ok) tell({ kind: "danger", text: kioskWords(saved.error) });
  };
  const onClear = async ({ KioskNum, Patient }: Kiosk) => {
    const isSure = await ask({
      title: "A patient is currently using the kiosk.",
      text: "If you continue, they will lose the information that is on their screen.",
      yes: "Clear",
      isDanger: true,
    });
    // With who was on it when it was asked: never the next patient.
    if (isSure && Patient)
      await after(await clear({ Path: { KioskNum }, Body: { PatNum: Patient.PatNum } }, { screens }));
  };
  const onDelete = async ({ KioskNum, KioskName }: Kiosk) => {
    const isSure = await ask({
      title: `Delete ${KioskName}?`,
      text: "A row should not be deleted unless it is showing erroneously and there really is nothing running on the computer or device shown. A kiosk that still runs closes, and its patient's forms wait no more.",
      yes: "Delete",
      isDanger: true,
    });
    if (isSure) await after(await close({ Path: { KioskNum } }, { screens }));
  };
  return (
    <Card title="Active Kiosks" icon="forms">
      {kiosks.length === 0 ? (
        <Nothing>No kiosk is running. Start one in the program on the computer that patients use.</Nothing>
      ) : (
        <div className={styles.scrolled}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Device Name</th>
                <th scope="col">Session Name</th>
                <th scope="col">Patient</th>
                <th scope="col">Action</th>
                <th scope="col">More</th>
              </tr>
            </thead>
            <tbody>
              {kiosks.map((kiosk) => {
                const { KioskNum, ComputerName, KioskName, IsSessionOpen, Patient, Forms } = kiosk;
                return (
                  <tr key={KioskNum}>
                    <th scope="row">{ComputerName}</th>
                    <td>
                      {KioskName} {!IsSessionOpen && <Mark kind="attention">Not running any more</Mark>}
                    </td>
                    <td>
                      {Patient ? nameOf(Patient) : "No patient"}
                      {Patient && <p className={styles.forms}>{Forms.map((one) => one.Description).join(", ")}</p>}
                    </td>
                    <td>
                      {Patient ? (
                        <Button
                          busy={isSaving}
                          aria={{ "aria-label": `Clear ${KioskName}` }}
                          onPress={() => void onClear(kiosk)}
                        >
                          Clear
                        </Button>
                      ) : (
                        <Button
                          busy={isSaving}
                          why={whyNotLoad}
                          aria={{ "aria-label": `Load ${KioskName}` }}
                          onPress={async () =>
                            PatNum !== null &&
                            (await after(await load({ Path: { KioskNum }, Body: { PatNum } }, { screens })))
                          }
                        >
                          Load
                        </Button>
                      )}
                    </td>
                    <td>
                      <MenuButton
                        kind="subtle"
                        icon="more"
                        iconOnly
                        entries={[{ text: "Delete", icon: "delete", onSelect: () => void onDelete(kiosk) }]}
                      >
                        {`More for ${KioskName}`}
                      </MenuButton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function ToLoad({ PatNum, onChange }: { PatNum: number | null; onChange: (PatNum: number | null) => void }) {
  const answer = useForms(PatNum);
  const forms = answer.data?.data.Forms;
  return (
    <Card title="Patient to Load to Device" icon="person">
      <div className={styles.stack}>
        <PatientField label="Patient" value={PatNum} onChange={onChange} />
        {PatNum !== null && (
          <>
            <h3>Forms to Load to Device</h3>
            {answer.error && !forms ? (
              <p role="alert">{troubleOf(answer.error).title}</p>
            ) : !forms ? (
              <Loading />
            ) : forms.length === 0 ? (
              <Nothing>No form waits for this patient.</Nothing>
            ) : (
              <ol className={styles.waiting}>
                {forms.map(({ SheetNum, Description }) => (
                  <li key={SheetNum}>{Description}</li>
                ))}
              </ol>
            )}
            <p>
              <Link to={`/patients/${PatNum}/forms`}>Add or Remove Forms</Link>
            </p>
          </>
        )}
      </div>
    </Card>
  );
}

/** It is never read: a blank field keeps the one that there is, and only Clear takes it away. */
function Password({ isStored, onDone }: { isStored: boolean; onDone: () => Promise<void> }) {
  const tell = useTell();
  const ask = useAsk();
  const { missing } = useRights();
  const { save, isSaving } = useSave("savePreferences");
  const [typed, setTyped] = useState("");
  useUnsaved(typed !== "");
  const store = async (ValueString: string, text: string) => {
    const saved = await save({ Body: { Items: [{ PrefName: "TerminalClosePassword", ValueString }] } }, { screens });
    await onDone();
    if (!saved.ok) return tell({ kind: "danger", text: wordsFor(saved.error) });
    setTyped("");
    tell({ kind: "done", text });
  };
  const onClear = async () => {
    const isSure = await ask({
      title: "Clear the password?",
      text: "Anybody at a kiosk can close it then.",
      yes: "Clear",
      isDanger: true,
    });
    if (isSure) await store("", "The password is cleared.");
  };
  const blocked = missing("Setup");
  return (
    <Card title="Password" icon="lock">
      <div className={styles.stack}>
        <p>
          To close a kiosk, go to that computer and click the hidden button at the lower right. You will need to enter
          this password:
        </p>
        <div className={styles.edit}>
          <TextField
            label="Password"
            type="password"
            letters={24}
            maxLength={255}
            value={typed}
            readOnly={Boolean(blocked.needs)}
            onChange={setTyped}
          />
          <Button
            busy={isSaving}
            why={typed ? undefined : "Type a password first."}
            {...blocked}
            onPress={() => void store(typed, "The password is saved.")}
          >
            Save Password
          </Button>
          <Button
            busy={isSaving}
            why={isStored ? undefined : "None is saved."}
            {...blocked}
            onPress={() => void onClear()}
          >
            Clear
          </Button>
        </div>
        <p className={styles.forms}>{isStored ? "One is saved. Blank keeps it." : "None is saved."}</p>
      </div>
    </Card>
  );
}
