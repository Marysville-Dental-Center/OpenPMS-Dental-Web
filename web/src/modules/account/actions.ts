// SPDX-License-Identifier: AGPL-3.0-or-later
// What one can do here, as a list and not as buttons: where each action stands is the page's matter. The names and their order are those of
// Open PMS. Each says why it can't be done here yet, unless the page does it (`Doing`); what else speaks against it goes before.
import { webAddress } from "../../app/program-links";
import type { Permission, Rights } from "../../app/rights";
import { type Blocked, blockedText } from "../../ui/Button";
import type { MenuEntry } from "../../ui/Menu";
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
  /** Stands as a button, from the left: 1, 2, 3. All others are under "...". */
  button?: number;
  /** It does nothing itself and only opens its menu. */
  isOnlyMenu?: boolean;
  /** What is in its menu says nothing without its name. */
  isPrefix?: boolean;
  /** What it opens to choose from. */
  menu?: readonly Action[];
}
export type Actions = readonly (Action | "line")[];

const later = "Not here yet: use the Windows app.";
/** A program on the computer. */
const onlyThere = "Opens only from the Windows app";

const action = (id: string, name: string, more: Partial<Action> = {}): Action => ({
  id,
  name,
  short: name,
  notYet: later,
  ...more,
});

/** The buttons that the practice has put on the toolbar for its program links; those that are turned off aren't there. */
const programsOf = (lists: Lists) =>
  lists.all("ToolButItems").flatMap((one) => {
    const program = lists.find("Programs", "ProgramNum", one.ProgramNum);
    return one.ToolBar === "AccountModule" && program?.Enabled ? [{ ...one, program }] : [];
  });
/** CareCredit's pages are on the web, and the API opens them: it has a panel here. */
const programId = ({ ToolButItemNum, program }: ReturnType<typeof programsOf>[number]) =>
  program.ProgName === "CareCredit" ? "care-credit-window" : `program ${ToolButItemNum}`;

/** What opens from here as well: those with a web address, for this patient. */
export const programRuns = (lists: Lists, PatNum: number): Doing =>
  Object.fromEntries(
    programsOf(lists).flatMap((one) => {
      const address = webAddress(one.program, PatNum);
      return address ? [[programId(one), () => void window.open(address, "_blank", "noopener,noreferrer")]] : [];
    }),
  );

/** `isWholeFamily`: Entire Family is chosen, and not the list of the super family. */
export function pageActions(lists: Lists, { isWholeFamily }: { isWholeFamily: boolean }): readonly Action[] {
  const has = (program: string) => lists.find("Programs", "ProgName", program)?.Enabled === true;
  const claim: Partial<Action> = {
    needs: "ClaimView",
    ...(isWholeFamily && { notNow: "Not while Entire Family is chosen: choose a patient first." }),
  };
  const charges = lists.defs("AccountQuickCharge").filter((one) => !one.IsHidden);
  return [
    action("payment", "Payment", {
      short: "Take payment",
      needs: "PaymentCreate",
      isMain: true,
      button: 3,
      menu: [
        action("allocate-unearned", "Allocate Unearned", { needs: "PaymentCreate" }),
        ...(lists.isOn("ShowIncomeTransferManager") ? [action("income-transfer", "Income Transfer")] : []),
        ...(has("CareCredit") ? [action("care-credit", "Get CareCredit Self-Service Link")] : []),
      ],
    }),
    action("adjustment", "Adjustment", {
      menu: [action("sales-tax-adjustment", "Apply Sales Tax"), action("several-adjustments", "Add Multiple")],
    }),
    action("new-claim", "New Claim", {
      ...claim,
      button: 1,
      isPrefix: true,
      menu: [
        action("claim-primary", "Primary", claim),
        action("claim-secondary", "Secondary", claim),
        action("claim-medical", "Medical", claim),
        action("claim-other", "Other", claim),
      ],
    }),
    action("payment-plan", "Payment Plan", {
      isOnlyMenu: true,
      menu: [
        action("patient-plan", "Payment Plan", { needs: "PayPlanEdit" }),
        action("insurance-plan", "Insurance Payment Plan", { needs: "PayPlanEdit" }),
        action("installment-plan", "Installment Plan"),
      ],
    }),
    action("quick-procs", "Quick Procs", {
      needs: "AccountProcsQuickAdd",
      isPrefix: true,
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
      button: 2,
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
    ...programsOf(lists).map((one) => action(programId(one), one.ButtonText, { notYet: onlyThere })),
    action("cards", "Credit Card Manage", { short: "Cards" }),
  ];
}

/** Of one entry or of all that are marked: for a right click and for "...", the same. In the order of the Windows app. */
export function entryActions(
  entries: readonly Entry[],
  lists: Lists,
  /** There the same entry leads back. */
  { isByServiceDate = false } = {},
): Actions {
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
    action("refund", "Refund", {
      needs: "PaymentCreate",
      ...(payments.size !== 1 && { notNow: "Select exactly one payment." }),
    }),
    ...(entries.length === 1 && charges.length === 1
      ? [
          action("edit-charge", "Edit Charge", {
            needs: "PayPlanEdit",
            ...(isDownPayment && { notNow: "A down payment can't be edited." }),
          }),
        ]
      : []),
    ...(charges.length > 0 ? [action("delete-charge", "Delete Charge", { needs: "PayPlanEdit" })] : []),
    // In the Windows app they go to DentalXChange by themselves, which Canada doesn't have. Here they go along with the claim.
    ...(lists.isCanada
      ? []
      : [
          action("snip-attachment", "Snip Attachment", {
            ...attachment,
            notYet: "A page can't cut out of the screen. Press Windows+Shift+S, and then Paste Attachment(s).",
          }),
          action("select-attachment", "Select Attachment", attachment),
          action("paste-attachment", "Paste Attachment(s)", attachment),
          action("view-attachments", "View Attachments", attachment),
        ]),
    "line",
    action("service-date-view", isByServiceDate ? "Transaction View" : "Service Date View"),
    action("service-date-window", "Service Date View Window"),
  ];
}

/** What the entries for attachments do: they open the claim with its attachments, for a picture from Imaging or for what was copied. */
export function attachmentRuns(entries: readonly Entry[], go: (address: string) => void): Doing {
  const ClaimNum = entries.find(({ Claim }) => Claim)?.Claim?.ClaimNum;
  const to = (enter: string) => (ClaimNum ? () => go(`/claims/${ClaimNum}?enter=${enter}`) : undefined);
  return {
    "select-attachment": to("image"),
    "paste-attachment": to("paste"),
    "view-attachments": to("attachments"),
  };
}

/** Of a claim that is opened in the list. */
export const claimActions: readonly Action[] = [
  action("open-claim", "Open claim"),
  action("enter-payment", "Enter payment"),
  action("claim-attachments", "Attachments"),
  action("print-claim", "Print"),
];

/** Shows the two sections about ortho for a patient who has none yet. */
export const orthoAction: Action = action("ortho", "Ortho");

/** Of the section Ortho Cases: one case is active at a time. */
export const orthoCaseActions = ({
  hasActive,
  hasSelected,
  isActive = false,
}: {
  hasActive: boolean;
  hasSelected: boolean;
  /** The selected one. */
  isActive?: boolean;
}): readonly Action[] => [
  action("make-active", "Make Active", {
    ...(!hasSelected ? { notNow: "Select a case first." } : isActive && { notNow: "It is active already." }),
  }),
  action("add-ortho-case", "Add Ortho Case", { ...(hasActive && { notNow: "Not while a case is active." }) }),
];

/** Of the section Auto Ortho. */
export const autoOrthoActions: readonly Action[] = [
  action("placement-default", "Ortho Placement Date: Default"),
  action("placement-override", "Ortho Placement Date: Override..."),
  action("months-default", "Patient Ortho Months Treat: Default"),
  action("months-override", "Patient Ortho Months Treat: Override..."),
];

/** Whether it can be done, and if not, why: the permission first, as nothing else helps without it. */
export type State =
  | { kind: "can" }
  | { kind: "missing"; permission: NonNullable<Blocked["needs"]> }
  | { kind: "notNow"; why: string }
  | { kind: "notYet"; why: string };

type Checked = Pick<Action, "needs" | "notNow" | "notYet">;

export function stateOf({ needs, notNow, notYet }: Checked, missing: Rights["missing"]): State {
  const permission = needs && missing(needs).needs;
  if (permission) return { kind: "missing", permission };
  if (notNow) return { kind: "notNow", why: notNow };
  return notYet ? { kind: "notYet", why: notYet } : { kind: "can" };
}

/** What stands as a button: those that one may do. Without the permission it stands only under "...", which names the permission. */
export const buttonsOf = (actions: readonly Action[], missing: Rights["missing"]): readonly Action[] =>
  actions
    .filter((one) => one.button && stateOf(one, missing).kind !== "missing")
    .toSorted((one, other) => (one.button ?? 0) - (other.button ?? 0));

/** The same for a button or an entry of a menu. */
export function blockOf(one: Checked, missing: Rights["missing"]): Blocked {
  const state = stateOf(one, missing);
  if (state.kind === "can") return {};
  return state.kind === "missing" ? { needs: state.permission } : { why: state.why };
}

/** What the page does itself, by the id of the action. What isn't named is not there yet. */
export type Doing = Readonly<Record<string, (() => void) | undefined>>;

/** Without headings, and without entries that have more in them. */
type PlainEntries = readonly (MenuEntry | "line")[];

export const asMenu = (actions: Actions, missing: Rights["missing"], doing: Doing = {}): PlainEntries =>
  actions.map((one): MenuEntry | "line" => {
    if (one === "line") return one;
    const onSelect = doing[one.id];
    const { notYet, ...rest } = one;
    return { text: one.name, onSelect: onSelect ?? (() => {}), ...blockOf(onSelect ? rest : one, missing) };
  });

/** Of several actions one menu, each with what is below it. */
export const inOneMenu = (actions: readonly Action[], missing: Rights["missing"], doing: Doing = {}): PlainEntries =>
  actions.flatMap((one, index) => [
    ...(index > 0 && (one.menu || actions[index - 1]?.menu) ? (["line"] as const) : []),
    ...(one.isOnlyMenu ? [] : asMenu([one], missing, doing)),
    ...asMenu(one.menu ?? [], missing, doing).map((entry) =>
      entry === "line" || !one.isPrefix ? entry : { ...entry, text: `${one.name} > ${entry.text}` },
    ),
  ]);

/** "Claim: You need the permission ..." for somebody who tries all the same. */
export const sentenceOf = (one: Pick<Action, "name"> & Checked, missing: Rights["missing"]): string =>
  `${one.name}: ${blockedText(blockOf(one, missing)) ?? ""}`;

export { later };
