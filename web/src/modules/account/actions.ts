// SPDX-License-Identifier: AGPL-3.0-or-later
// What one can do here, as a list and not as buttons: where each action stands is the page's matter. The names and their order are those of
// Open PMS. Nothing of it writes yet, so each says why not; what else speaks against it goes before.
import type { Permission, Rights } from "../../app/rights";
import { type Blocked, blockedText } from "../../ui/Button";
import type { MenuEntries, MenuEntry } from "../../ui/Menu";
import type { Entry } from "./entry-words";
import type { Lists } from "./lists";

export interface Action {
  id: string;
  /** As it is called in Open PMS. Menus say this, and the hint of a button that is shorter. */
  name: string;
  /** For a button. */
  short: string;
  needs?: Permission;
  /** Why it can't be done with what is chosen now. */
  notNow?: string;
  /** Why nobody can do it here yet. */
  notYet?: string;
  /** The one thing that most people do here. */
  isMain?: boolean;
  /** What it opens to choose from. */
  menu?: readonly Action[];
}
export type Actions = readonly (Action | "line")[];

const later = "Not here yet: use the Windows app.";
const ofComputer = "The web app opens no program of the computer: open it there, or use the Windows app.";

const action = (id: string, name: string, more: Partial<Action> = {}): Action => ({
  id,
  name,
  short: name,
  notYet: later,
  ...more,
});

/** `isWholeFamily`: Entire Family is chosen, and not the list of the super family. */
export function pageActions(lists: Lists, { isWholeFamily }: { isWholeFamily: boolean }): readonly Action[] {
  const has = (program: string) => lists.find("Programs", "ProgName", program)?.Enabled === true;
  const claim: Partial<Action> = {
    needs: "ClaimView",
    ...(isWholeFamily && { notNow: "Not while Entire Family is chosen: choose a patient first." }),
  };
  const charges = lists.defs("AccountQuickCharge").filter((one) => !one.IsHidden);
  const programs = lists.all("ToolButItems").filter((one) => one.ToolBar === "AccountModule");
  return [
    action("payment", "Payment", {
      short: "Take payment",
      isMain: true,
      menu: [
        action("allocate-unearned", "Allocate Unearned"),
        ...(lists.isOn("ShowIncomeTransferManager") ? [action("income-transfer", "Income Transfer")] : []),
        ...(has("CareCredit") ? [action("care-credit", "Get CareCredit Self-Service Link")] : []),
      ],
    }),
    action("adjustment", "Adjustment", {
      menu: [action("sales-tax-adjustment", "Apply Sales Tax"), action("several-adjustments", "Add Multiple")],
    }),
    action("new-claim", "New Claim", {
      ...claim,
      menu: [
        action("claim-primary", "Primary", claim),
        action("claim-secondary", "Secondary", claim),
        action("claim-medical", "Medical", claim),
        action("claim-other", "Other", claim),
      ],
    }),
    action("payment-plan", "Payment Plan", {
      menu: [
        action("patient-plan", "Payment Plan", { needs: "PayPlanEdit" }),
        action("insurance-plan", "Insurance Payment Plan", { needs: "PayPlanEdit" }),
        action("installment-plan", "Installment Plan"),
      ],
    }),
    action("quick-procs", "Quick Procs", {
      needs: "AccountProcsQuickAdd",
      menu: [
        ...(lists.text("SalesTaxProcCode")
          ? [action("sales-tax", "Sales Tax", { needs: "AccountProcsQuickAdd" })]
          : []),
        ...charges.map((one) => action(`quick ${one.DefNum}`, one.ItemName, { needs: "AccountProcsQuickAdd" })),
        ...(charges.length === 0
          ? [
              action("no-quick-procs", "No quick charge procedures defined. Go to Setup | Definitions to add.", {
                notNow: "There are none.",
              }),
            ]
          : []),
      ],
    }),
    ...(lists.isOn("EasyHideRepeatCharges") ? [] : [action("repeating-charge", "Repeating Charge")]),
    action("statement", "Statement", {
      menu: [
        action("walkout", "Walkout"),
        action("email", "Email", { needs: "EmailSend" }),
        action("receipt", "Receipt"),
        action("invoice", "Invoice"),
        action("limited", "Limited"),
        action("limited-custom", "Limited (Custom)"),
        action("more-options", "More Options"),
        action("service-date-window", "Service Date View Window"),
      ],
    }),
    ...programs
      .filter((one) => lists.find("Programs", "ProgramNum", one.ProgramNum)?.Enabled)
      .map((one) => action(`program ${one.ToolButItemNum}`, one.ButtonText, { notYet: ofComputer })),
    action("cards", "Credit Card Manage", { short: "Cards" }),
  ];
}

/** Of one entry or of all that are marked: for a right click and for "...", the same. In the order of the Windows app. */
export function entryActions(entries: readonly Entry[], lists: Lists): Actions {
  const payments = new Set(entries.flatMap(({ Payment }) => Payment?.PayNum ?? []));
  const claims = entries.filter(({ Claim }) => Claim).length;
  const charges = entries.filter(({ PayPlan }) => PayPlan?.PayPlanChargeNum);
  const isDownPayment = charges[0]?.PayPlan?.Note?.includes("Down Payment");
  const attachment: Partial<Action> = {
    needs: "ClaimView",
    ...(claims !== 1 && { notNow: "Select exactly one claim." }),
  };
  return [
    action("add-adjustment", "Add Adjustment", {
      needs: "ProcCompleteAddAdj",
      ...(entries.some(({ Procedure }) => !Procedure) && { notNow: "You can only select procedures." }),
    }),
    action("refund", "Refund", { ...(payments.size !== 1 && { notNow: "Select exactly one payment." }) }),
    ...(entries.length === 1 && charges.length === 1
      ? [
          action("edit-charge", "Edit Charge", {
            needs: "PayPlanEdit",
            ...(isDownPayment && { notNow: "A down payment can't be edited." }),
          }),
        ]
      : []),
    ...(charges.length > 0 ? [action("delete-charge", "Delete Charge", { needs: "PayPlanEdit" })] : []),
    // For a clearinghouse that Canada doesn't have.
    ...(lists.isCanada
      ? []
      : [
          action("snip-attachment", "Snip Attachment for DentalXChange", { ...attachment, short: "Snip Attachment" }),
          action("select-attachment", "Select Attachment for DentalXChange", {
            ...attachment,
            short: "Select Attachment",
          }),
          action("paste-attachment", "Paste Attachment(s) for DentalXChange", {
            ...attachment,
            short: "Paste Attachment(s)",
          }),
          action("sent-attachments", "View Sent Attachments for DentalXChange", {
            ...attachment,
            short: "View Sent Attachments",
          }),
        ]),
    "line",
    action("service-date-view", "Service Date View"),
    action("service-date-window", "Service Date View Window"),
  ];
}

/** Of the section Ortho Cases. */
export const orthoCaseActions: readonly Action[] = [
  action("make-active", "Make Active"),
  action("add-ortho-case", "Add Ortho Case"),
];

/** Of the section Auto Ortho. */
export const autoOrthoActions: readonly Action[] = [
  action("placement-default", "Ortho Placement Date: Default"),
  action("placement-override", "Ortho Placement Date: Override"),
  action("months-default", "Patient Ortho Months Treat: Default"),
  action("months-override", "Patient Ortho Months Treat: Override"),
];

/** Whether it can be done, and if not, why: the permission first, as nothing else helps without it. */
export type State =
  | { kind: "can" }
  | { kind: "missing"; permission: string }
  | { kind: "notNow"; why: string }
  | { kind: "notYet"; why: string };

type Checked = Pick<Action, "needs" | "notNow" | "notYet">;

export function stateOf({ needs, notNow, notYet }: Checked, missing: Rights["missing"]): State {
  const permission = needs && missing(needs).needs;
  if (permission) return { kind: "missing", permission };
  if (notNow) return { kind: "notNow", why: notNow };
  return notYet ? { kind: "notYet", why: notYet } : { kind: "can" };
}

/** What stands as a button: the main ones that one may do. Without the permission it stands only under "...", which names the permission. */
export const buttonsOf = (actions: readonly Action[], missing: Rights["missing"]): readonly Action[] =>
  actions.filter((one) => one.isMain && stateOf(one, missing).kind !== "missing");

/** The same for a button or an entry of a menu. */
export function blockOf(one: Checked, missing: Rights["missing"]): Blocked {
  const state = stateOf(one, missing);
  if (state.kind === "can") return {};
  return state.kind === "missing" ? { needs: state.permission } : { why: state.why };
}

/** What the page does itself, by the id of the action. What isn't named is not there yet. */
export type Doing = Readonly<Record<string, (() => void) | undefined>>;

export const asMenu = (actions: Actions, missing: Rights["missing"], doing: Doing = {}): MenuEntries =>
  actions.map((one): MenuEntry | "line" => {
    if (one === "line") return one;
    const onSelect = doing[one.id];
    const { notYet, ...rest } = one;
    return { text: one.name, onSelect: onSelect ?? (() => {}), ...blockOf(onSelect ? rest : one, missing) };
  });

/** "Claim: You need the permission ..." for somebody who tries all the same. */
export const sentenceOf = (one: Pick<Action, "name"> & Checked, missing: Rights["missing"]): string =>
  `${one.name}: ${blockedText(blockOf(one, missing)) ?? ""}`;

export { later };
