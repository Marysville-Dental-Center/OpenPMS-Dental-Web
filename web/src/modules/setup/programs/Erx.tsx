// SPDX-License-Identifier: AGPL-3.0-or-later
// What eRx has beside its settings (FormErxSetup.cs, FormDoseSpotProperyEdit.cs): a clinic that DoseSpot doesn't know yet, and who may prescribe
// with NewCrop.
import { useState } from "react";
import { prefOf, useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { SwitchField } from "../../../ui/Field";
import { faultText, useListsAgain } from "../asking";
import { type Draft, hasSecret, valueAt, type Whole, withValue } from "./link";
import styles from "./Programs.module.css";

const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
/** "OPMS-" and ten letters or digits, each equally likely. */
export function newAccount(): string {
  let text = "";
  while (text.length < 10) {
    const [byte = 255] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < 252) text += letters[byte % letters.length];
  }
  return `OPMS-${text}`;
}

export function Erx({
  whole,
  draft,
  clinic,
  onSaved,
  onChange,
}: {
  whole: Whole;
  draft: Draft;
  clinic: number;
  onSaved: () => void;
  onChange: (draft: Draft) => void;
}) {
  const { lists } = useLists("Prefs", "Providers", "ProviderErxs");
  const [said, setSaid] = useState<string | null>(null);
  const register = useSave("registerErxClinic");
  const enable = useSave("setProviderErxEnabled");
  const again = useListsAgain();
  const ask = useAsk();
  const { missing, may } = useRights();
  const option = valueAt(whole, draft, 0, "eRx Option");
  const stored = { ...draft, values: {}, secrets: {}, removed: [] };
  const isKnown = (at: number) =>
    (whole.Properties ?? []).some(
      ({ PropertyDesc, ClinicNum, Value }) =>
        PropertyDesc === "DoseSpot Clinic ID" && ClinicNum === at && Value?.trim(),
    ) && hasSecret(whole, stored, at, "DoseSpot Clinic Key");
  const others = (whole.Properties ?? []).some(({ ClinicNum }) => ClinicNum !== clinic && isKnown(ClinicNum));
  const providers = (lists?.Providers ?? []).filter(
    (one) => !one.IsHidden && !one.IsNotPerson && /^\d{10}$/.test(one.NationalProvID.replace(/\D/g, "")),
  );
  const isOn = (npi: string) =>
    (lists?.ProviderErxs ?? []).some(
      (one) => one.NationalProviderID === npi && one.ErxType === "NewCrop" && one.IsEnabled === "Enabled",
    );
  const call = async () => {
    const text =
      "DoseSpot makes the clinic with the keys of one that it knows already, and its ID and key are saved here at once.";
    if (!(await ask({ title: "Register this clinic?", text, yes: "Register", isCareful: true }))) return;
    const sent = await register.save({ Body: { ClinicNum: clinic } });
    setSaid(
      sent.ok
        ? "DoseSpot registered this clinic, and its ID and key were saved. If patients in this clinic are shared with other clinics, ask DoseSpot to link the clinics before using it."
        : `${faultText(sent.error)} Look at DoseSpot before you try again.`,
    );
    if (sent.ok) onSaved();
  };
  const generate = async () => {
    const title = "Replace the account ID with a new one?";
    const text = "Use a generated ID only if Ensora or the reseller accepts it.";
    if (valueAt(whole, draft, 0, "NewCrop Account ID").trim() && !(await ask({ title, text, yes: "Replace it" })))
      return;
    onChange(withValue(whole, draft, 0, "NewCrop Account ID", newAccount()));
  };
  const turn = async (NationalProviderID: string, IsEnabled: boolean) => {
    const sent = await enable.save({ Body: { NationalProviderID, IsEnabled, ErxType: "NewCrop" } });
    again("ProviderErxs");
    setSaid(sent.ok ? null : faultText(sent.error));
  };
  return (
    <>
      {option !== "0" && !isKnown(clinic) && others && (
        <div>
          <Button busy={register.isSaving} {...missing("Setup")} onPress={() => void call()}>
            Register this clinic at DoseSpot
          </Button>
        </div>
      )}
      {option !== "1" && (
        <>
          <div className={styles.line}>
            <Button {...missing("Setup")} onPress={() => void generate()}>
              Generate an Account ID
            </Button>
            {lists && prefOf(lists.Prefs, "NewCropAccountId") && (
              <span className={styles.quiet}>{`Previous Account ID: ${prefOf(lists.Prefs, "NewCropAccountId")}`}</span>
            )}
          </div>
          <section className={styles.stack} aria-label="Providers of NewCrop">
            <h3>Who may prescribe with NewCrop</h3>
            <p className={styles.quiet}>By national provider ID. Counts at once.</p>
            {providers.length === 0 && <p>No provider has a national provider ID of ten digits.</p>}
            {providers.map(({ ProvNum, Abbr, NationalProvID }) => {
              const npi = NationalProvID.replace(/\D/g, "");
              return (
                <SwitchField
                  key={ProvNum}
                  label={`${Abbr}, ${npi}`}
                  checked={isOn(npi)}
                  why={may("SecurityAdmin") ? undefined : "It needs the permission Security Admin."}
                  onChange={(next) => void turn(npi, next)}
                />
              );
            })}
          </section>
        </>
      )}
      {said && <p role="status">{said}</p>}
    </>
  );
}
