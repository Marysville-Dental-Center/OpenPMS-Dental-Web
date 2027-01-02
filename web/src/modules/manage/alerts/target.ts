// SPDX-License-Identifier: AGPL-3.0-or-later
// Where Open leads, and under which of the five parts of the list an alert stands (AlertList.GetOpenTarget, GetTab; FormOpenDental.menuItemAlerts_Click).
// Each page says itself which permission it needs.
import type { Schemas } from "../../../api/types";
import { resourceOf } from "./names";

type Workflow = Schemas["WorkflowAlert"];
type Program = Schemas["MyAlertItem"];
export type Tab = "claims" | "patients" | "setup" | "system";

export interface Target {
  tab: Tab;
  /** What it opens, in words. */
  name: string;
  address: string;
}

const to = (tab: Tab, name: string, address: string): Target => ({ tab, name, address });
const withNumber = (number: number | null | undefined, make: (number: number) => Target): Target | null =>
  number && number > 0 ? make(number) : null;

const held = (name: string, view = "") => to("claims", name, `/insurance/held${view && `?view=${view}`}`);
const cards = (view = "") => to("patients", "Card Transactions", `/billing/card-transactions${view && `?${view}`}`);
const run = (number: number) => to("system", "Workflow, Runs", `/workflow?run=${number}`);
const jobs = to("system", "Workflow, Jobs", "/workflow?tab=jobs");
const radiology = to("patients", "Radiology Order List", "/chart/radiology-orders");
const supply = (number: number) => to("system", "Supply Inventory", `/supplies?supply=${number}`);
const lab = (number: number, PatNum?: number | null) =>
  to("patients", "Medical Lab", PatNum ? `/patients/${PatNum}/labs?lab=${number}` : "/where/labs");

type Window = NonNullable<NonNullable<Workflow["ActionKeys"]>["SetupWindow"]>;
/** null: there is no page for it here, so the alert goes by what it is about. */
const windows: Readonly<Record<Window, readonly [name: string, address: string] | null>> = {
  Clearinghouses: ["Clearinghouses", "/setup/insurance/clearinghouses"],
  Clearinghouse: ["Clearinghouses", "/setup/insurance/clearinghouses"],
  ClearinghousePayers: ["Payer IDs", "/setup/insurance/payer-ids"],
  WorkflowSetup: ["Workflow, Jobs", "/workflow?tab=jobs"],
  ElectronicBilling: ["Electronic Billing", "/where/setup-account"],
  PreferencesAccount: ["Preferences, Account", "/setup/preferences/account"],
  PreferencesFamily: ["Preferences, Family", "/setup/preferences/family"],
  PreferencesTreatPlan: ["Preferences, Frequency Limitations", "/setup/preferences/treat-plan-frequency"],
  ScheduledProcesses: ["Scheduled Processes", "/setup/advanced/scheduled-processes"],
  PaymentTypes: ["Definitions, Payment Types", "/setup/definitions/payment-types"],
  PracticeInfo: ["Practice", "/setup/practice"],
  Providers: ["Providers", "/lists/providers"],
  Carrier: ["Insurance Carriers", "/lists/carriers"],
  CommunicationSettings: ["CRM Setup", "/setup/crm"],
  HieSetup: ["HIE", "/setup/advanced/hie"],
  FrontDeskDevices: ["Front Desk Devices", "/setup/devices"],
  EmailAddress: ["E-mail Addresses", "/setup/manage/e-mail"],
  TimeSynchronization: ["Time Synchronization", "/where/setup-ehr"],
  ClearinghouseConnectors: null,
  Hl7Defs: ["HL7 definitions", "/setup/hl7"],
  WindowsAccounts: ["Windows accounts", "/setup/security?view=accounts"],
};

/** By what settles it. Without an action, or without the number that it needs, the alert goes by what it is about. */
function byAction({ Action, ActionKeys: keys }: Workflow): Target | null {
  if (!keys) return null;
  if (Action === "OpenDelivery") return withNumber(keys.DeliveryNum, () => held("Claims Held"));
  if (Action === "OpenMailing") return withNumber(keys.MailingNum, () => held("Claims Held, To mail", "mail"));
  if (Action === "OpenClaim") return withNumber(keys.ClaimNum, (one) => to("claims", "Claim", `/claims/${one}`));
  if (Action === "OpenEra")
    return withNumber(keys.EtransNum, (one) => to("claims", "ERA", `/insurance/eras?era=${one}`));
  if (Action === "OpenTask") return withNumber(keys.TaskNum, (one) => to("system", "Task", `/tasks/${one}`));
  if (Action === "CompleteAttachments")
    return withNumber(keys.ProcNum, (one) => to("claims", "Procedure, its attachments", `/procedures/${one}`));
  if (Action === "OpenAppointment")
    return withNumber(keys.AptNum, (one) => to("patients", "Appointment", `/appointments/${one}`));
  if (Action === "OpenPatient")
    return withNumber(keys.PatNum, (one) => to("patients", "Account", `/patients/${one}/account`));
  if (Action === "OpenTreatPlan")
    return withNumber(keys.PatNum, (one) => to("patients", "Treatment Plan", `/patients/${one}/treatment-plan`));
  if (Action === "OpenMedLab") return withNumber(keys.MedLabNum, (one) => lab(one, keys.PatNum));
  const window = Action === "OpenSetup" && keys.SetupWindow ? windows[keys.SetupWindow] : undefined;
  return window ? to("setup", ...window) : null;
}

/** About what a patient said on a form or in their health history: where somebody decides about it, whatever else the alert offers. */
function ofPatientsAnswers({ Code, References = [] }: Workflow): Target | null {
  const [, what, number] = /^(eform_import|health_history_left_out)\.([1-9]\d{0,17})$/.exec(Code ?? "") ?? [];
  if (!what) return null;
  if (what === "health_history_left_out") return to("patients", "Medical", `/patients/${number}/medical`);
  const PatNum =
    References.find(({ Kind }) => Kind === "EForm")?.PatNum ?? References.find(({ Kind }) => Kind === "Patient")?.Num;
  return withNumber(PatNum, (one) =>
    to("patients", "Import of the form", `/patients/${one}/forms?Import=${number}&Is=eForm`),
  );
}

/** Some say by their code what they are about. */
function byCode(Code: string): Target | null {
  const [, what, number] = /^([a-z_]+)\.(0|[1-9]\d{0,17})$/.exec(Code) ?? [];
  if (what === "pdmp_certificate_ends") return to("setup", "Program Links", "/setup/program-links");
  const one = Number(number ?? 0);
  if (what === "charges_stopped")
    return withNumber(one, () => to("patients", "Charges", `/billing/charges?run=${one}`));
  if (what === "quickbooks_send_in_doubt")
    return withNumber(one, () => to("patients", "Deposit Slip", `/deposits?deposit=${one}`));
  if (what === "postcards_order_in_doubt") return withNumber(one, () => to("system", "Postcards", "/postcards"));
  return null;
}

function byResource(Resource: string | null | undefined): Target | null {
  const { path, number } = resourceOf(Resource) ?? { path: "", number: 0 };
  if (path === "carecredit/responses") return cards("view=carecredit");
  if (!number) return null;
  if (path === "clearinghouse/interventions") return held("Payer Site Needs a Person");
  if (path === "clearinghouse/deliveries" || path === "clearinghouse/batches")
    return held("Claims Held, Failed", "failed");
  if (path === "clearinghouse/payers") return to("claims", "Payer IDs", "/setup/insurance/payer-ids");
  if (path === "workflow/runs") return run(number);
  if (path === "workflow/jobs") return jobs;
  if (path === "maintitems") return to("system", "Maintenance", `/maintenance?item=${number}`);
  if (path === "supplies") return supply(number);
  if (path === "providers") return radiology;
  if (path === "medlabs") return lab(number);
  if (path === "cardtransactions" || path === "recurringcharges") return cards();
  if (path === "ledgersaves") return cards(`save=${number}`);
  if (path === "payments") return to("patients", "Payment", `/payments/${number}`);
  if (path === "programlinks") return to("setup", "Program Links", "/setup/program-links");
  return null;
}

export function workflowTarget(alert: Workflow): Target | null {
  if (alert.State === "Resolved") return null;
  return (
    ofPatientsAnswers(alert) ??
    byAction(alert) ??
    byCode(alert.Code ?? "") ??
    byResource(alert.Resource) ??
    withNumber(alert.RunNum, run) ??
    withNumber(alert.JobNum, () => jobs)
  );
}

const forms: Partial<Record<NonNullable<Program["FormToOpen"]>, (FKey: number) => Target | null>> = {
  FormOnlinePayments: () => cards("view=online"),
  FormRadOrderList: () => radiology,
  FormApptEdit: (FKey) => withNumber(FKey, () => to("patients", "Appointment", `/appointments/${FKey}`)),
  FormPatientEdit: (FKey) => withNumber(FKey, () => to("patients", "Patient Information", `/patients/${FKey}/edit`)),
  // The program's own alerts of old; the numbers are typed in by hand now.
  FormDoseSpotAssignUserId: () => to("setup", "Security", "/setup/security"),
  FormDoseSpotAssignClinicId: () => to("setup", "Program Links", "/setup/program-links"),
  FormEmailAddresses: () => to("setup", "E-mail Addresses", "/setup/manage/e-mail"),
  FormCareCreditTransactions: () => cards("view=carecredit"),
  FormModuleSetup: () => to("setup", "Preferences", "/setup/preferences"),
  FormMaintenanceBoard: () => to("system", "Maintenance", "/maintenance"),
  FormMedLabEdit: (FKey) => withNumber(FKey, () => lab(FKey)),
  FormSupplyInventory: () => to("system", "Supply Inventory", "/supplies"),
};
/** Windows of services that Open PMS doesn't have open nowhere. They keep their part of the list. */
const reserved: Partial<Record<NonNullable<Program["FormToOpen"]>, Tab>> = {
  FormWebSchedAppts: "patients",
  FormEmailInbox: "patients",
  FormWebForms: "patients",
  FormEServicesWebSchedRecall: "setup",
  FormEServicesSignupPortal: "setup",
  FormEServicesWebSchedNewPat: "setup",
  FormEServicesEConnector: "setup",
  FormCloudManagement: "setup",
  FormEServicesAutoMsging: "setup",
  FrmStatementSendSetup: "setup",
};

const opens = ({ Actions, FormToOpen }: Program) => (Actions?.includes("OpenForm") ? FormToOpen : undefined);
export function programTarget(alert: Program): Target | null {
  const form = opens(alert);
  return (form && forms[form]?.(alert.FKey ?? 0)) ?? null;
}
export function programTab(alert: Program): Tab {
  const form = opens(alert);
  return programTarget(alert)?.tab ?? (form && reserved[form]) ?? "system";
}
