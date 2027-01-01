// SPDX-License-Identifier: AGPL-3.0-or-later
// The kinds of alerts that an alert category can have, in the words of the Windows app, without those that belong to services that Open PMS
// doesn't have (FrmAlertCategoryEdit.xaml.cs).
import type { Schemas } from "../../../api/types";

type AlertType = Schemas["AlertType"];
export const alertTypes: readonly { value: AlertType; text: string }[] = (
  [
    ["Generic", "Generic"],
    ["OnlinePaymentsPending", "Online Payments Pending"],
    ["RadiologyProcedures", "Radiology Orders"],
    ["CallbackRequested", "Patient Requests Callback"],
    ["WebSchedNewPat", "Web Sched New Patient"],
    ["WebSchedNewPatApptCreated", "Web Sched New Patient Appointment Created"],
    ["NumberBarredFromTexting", "Number Barred From Texting"],
    ["MaxConnectionsMonitor", "MySQL Maximum Connection Issues"],
    ["WebSchedASAPApptCreated", "Web Sched ASAP Appointment Created"],
    ["MultipleEConnectors", "Multiple eConnectors"],
    ["EConnectorDown", "eConnection Down"],
    ["EConnectorError", "eConnection Error"],
    ["DoseSpotProviderRegistered", "DoseSpot Provider Registered"],
    ["DoseSpotClinicRegistered", "DoseSpot Clinic Registered"],
    ["WebSchedRecallApptCreated", "Web Sched Recall Appointment Created"],
    ["ClinicsChanged", "Clinic Feature Changed"],
    ["ClinicsChangedInternal", "Clinic Feature Changed (internal)"],
    ["MultipleOpenDentalServices", "Multiple OpenDentalServices"],
    ["OpenDentalServiceDown", "OpenDentalService Down"],
    ["WebMailReceived", "New WebMail"],
    ["EconnectorEmailTooManySendFails", "eConnector Email Send Failures"],
    ["SupplementalBackups", "Supplemental Backups"],
    ["EConnectorMySqlTime", "eConnector Time"],
    ["CareCreditBatchError", "CareCredit Batch Errors"],
    ["PatientArrival", "Patient Arrival"],
    ["EmailSecure", "New Secure Email"],
    ["WebSchedExistingPatApptCreated", "Web Sched Existing Pat Appointment Created"],
    ["CloudAlertWithinLimit", "Cloud Sessions Limit"],
    ["WebFormsReady", "Web Forms Ready to Retrieve"],
    ["Update", "Update Completed - Action Required"],
    ["ReplicationMonitor", "Replication Monitor Warning"],
    ["WebSchedRecallsNotSending", "Web Sched Recalls Not Sending"],
    ["TenDlc", "Clinic Has Gone Over Daily Max Message Limit for TenDlc"],
    ["AddToCalendar", "Invalid Automated Messaging Tags Detected - AddToCalendar Not Allowed"],
    ["EConnectorRedistributableMissing", "Couldn't generate a tooth chart or perio chart image in the mobile app"],
    ["SMSThread", "The SMS thread is not configured to run and we have queued messages."],
    ["SignatureCleared", "Procedure or Group Note's Signature Cleared"],
    ["Pearl", "Pearl AI Imaging Error"],
    ["MaintenanceDueSoon", "Maintenance Due Soon"],
    ["MaintenanceOverdue", "Maintenance Overdue"],
    ["InventoryLowStock", "Inventory Low Stock"],
    ["InventoryExpiring", "Inventory Expiring"],
    ["PredeterminationNotSent", "Predetermination Not Sent"],
  ] as const
).map(([value, text]) => ({ value, text }));
