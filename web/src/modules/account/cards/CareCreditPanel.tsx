// SPDX-License-Identifier: AGPL-3.0-or-later
// CareCredit for one patient: the offer or the application, whether there is an account, reports, promotions, and what was done (FormCareCredit). And
// the page on which the patient pays by themselves (ControlAccount:1372).
import { useState } from "react";
import { type CareCreditAsking, useCareCredit } from "../../../app/careCredit";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, toDollars } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { fixFirst } from "../../../ui/wrong";
import styles from "../claims/Claim.module.css";
import { wordsOf } from "../claims/FinalizePayment";

interface Patient {
  PatNum: number;
  /** "Demo, Ines" */
  who: string;
  PriProv: number | null | undefined;
  ClinicNum: number | null | undefined;
}

/** The patient estimated balance stands there; any other amount can be typed. */
export function SelfService({ balance, onClose, ...patient }: Patient & { balance: Cents; onClose: () => void }) {
  const [amount, setAmount] = useState<Cents | null>(balance > 0 ? balance : null);
  const [isWrong, setWrong] = useState(false);
  const { start, isOpening } = useCareCredit();
  const title = "CareCredit Self-Service Link";
  const go = () => {
    onClose();
    void start(
      {
        LandingPage: "PR",
        PatNum: patient.PatNum,
        ClinicNum: patient.ClinicNum ?? 0,
        ProvNum: patient.PriProv ?? 0,
        PurchaseAmount: toDollars(amount ?? 0),
      },
      { title },
    );
  };
  return (
    <Panel
      title={title}
      about={patient.who}
      onClose={onClose}
      buttons={
        <Button kind="primary" busy={isOpening} why={isWrong ? fixFirst : undefined} onPress={go}>
          OK
        </Button>
      }
    >
      <MoneyField
        label="Amount"
        value={amount}
        onChange={(next, fault) => {
          setWrong(fault !== null);
          setAmount(next);
        }}
      />
    </Panel>
  );
}

export function CareCreditPanel({ onClose, ...patient }: Patient & { onClose: () => void }) {
  const { PatNum } = patient;
  const { lists, error } = useLists("Programs", "ProgramProperties", "Providers", "Clinics", "Prefs", "PatFieldDefs");
  const clinics = useClinics(lists);
  const merchants = useApi("listCareCreditMerchants", {});
  const account = useApi("getAccountModule", { Path: { PatNum }, Query: { Parts: ["PatFields"] } });
  const { missing } = useRights();
  const { start, isOpening } = useCareCredit();
  const [clinic, setClinic] = useState<number>(patient.ClinicNum ?? 0);
  const [chosen, setChosen] = useState<number | null>(null);
  const wrong = error ?? merchants.error ?? account.error;
  if (!lists || !clinics || !merchants.data || !account.data)
    return (
      <Panel title="CareCredit" about={patient.who} onClose={onClose}>
        {wrong ? <Bar kind="danger">{wordsOf(wrong)}</Bar> : <Loading />}
      </Panel>
    );
  const program = lists.Programs.find(({ ProgName }) => ProgName === "CareCredit");
  const isByProvider = lists.ProgramProperties.some(
    (one) =>
      one.ProgramNum === program?.ProgramNum &&
      one.PropertyDesc === "CareCreditIsMerchantNumberByProv" &&
      !one.ClinicNum &&
      one.PropertyValue === "1",
  );
  // A provider has a number for a clinic, or one for all of them.
  const numbers = merchants.data.data.Items;
  const stateOf = (ProvNum: number) =>
    (
      numbers.find((one) => one.ProvNum === ProvNum && one.ClinicNum === clinic) ??
      numbers.find((one) => one.ProvNum === ProvNum && one.ClinicNum === 0)
    )?.State;
  const providers = lists.Providers.filter((one) => !one.IsHidden && stateOf(one.ProvNum) !== undefined);
  const first = providers.find(({ ProvNum }) => ProvNum === patient.PriProv) ?? providers[0];
  const provider = providers.find(({ ProvNum }) => ProvNum === chosen) ?? first;
  const isClosed = isByProvider && provider !== undefined && stateOf(provider.ProvNum) === "Closed";
  const fields = new Set(
    lists.PatFieldDefs.filter(({ FieldType }) => FieldType === "CareCreditStatus").map(({ FieldName }) => FieldName),
  );
  const status = account.data.data.PatFields?.find(({ FieldName = "" }) => fields.has(FieldName))?.FieldValue ?? "";
  const isApproved = status.toLowerCase() === "pre-approved";
  const go = (asking: Omit<CareCreditAsking, "ClinicNum" | "ProvNum">, title: string) =>
    void start(
      { ...asking, ClinicNum: clinic, ProvNum: (isByProvider ? provider?.ProvNum : patient.PriProv) ?? 0 },
      { title, onDone: () => void account.refetch() },
    );
  const off =
    isByProvider && !provider
      ? { why: "No provider has a merchant number at this clinic." }
      : isClosed
        ? { why: "The merchant number is closed." }
        : {};
  const admin = missing("Setup");
  return (
    <Panel title="CareCredit" about={patient.who} onClose={onClose}>
      <div className={styles.panel}>
        {status && <p>{`CareCredit: ${status}`}</p>}
        {clinics.isOn && (
          <PickField
            label="Clinic"
            value={clinic}
            choices={[{ value: 0, text: "Unassigned" }, ...clinics.choices(clinic)]}
            readOnly={!isByProvider}
            onChange={(next) => setClinic(next ?? 0)}
          />
        )}
        {isByProvider && (
          <PickField
            label="Provider"
            value={provider?.ProvNum ?? null}
            choices={providers.map(({ ProvNum, Abbr }) => ({ value: ProvNum, text: Abbr }))}
            onChange={setChosen}
          />
        )}
        {isClosed && <Bar kind="warning">CareCredit has closed this merchant number.</Bar>}
        <div>
          <Button
            kind="primary"
            busy={isOpening}
            {...off}
            onPress={() =>
              go({ LandingPage: isApproved ? "QS" : "AP", PatNum, EstimatedFeeAmount: 1 }, "CareCredit, application")
            }
          >
            {isApproved ? "Accept or decline the offer" : "Apply"}
          </Button>
        </div>
        <div>
          <Button
            busy={isOpening}
            {...off}
            onPress={() => go({ LandingPage: "LU", ServiceType: "L", PatNum }, "CareCredit, lookup")}
          >
            Lookup
          </Button>
        </div>
        <div>
          <Button
            busy={isOpening}
            {...off}
            onPress={() => go({ LandingPage: "HM", ServiceType: "R" }, "CareCredit, reports")}
          >
            Reports
          </Button>
        </div>
        <div>
          <Button
            busy={isOpening}
            {...off}
            {...((admin.needs || admin.why) && admin)}
            onPress={() =>
              go({ LandingPage: "HM", ServiceType: "A", IsProvOverride: isByProvider }, "CareCredit, promotions")
            }
          >
            Promotions
          </Button>
        </div>
        <Link to="/billing/card-transactions?view=carecredit">Transactions</Link>
      </div>
    </Panel>
  );
}
