// SPDX-License-Identifier: AGPL-3.0-or-later
// What each program link has to be set, where it had a window of its own: the settings by their names in the database, with the words, the
// checks and the questions of those windows. Every other link shows its settings as they are called.
import { type Draft, hasSecret, keyOf, valueAt, type Whole } from "./link";

/** The draft with the clinic that is shown. */
export interface Now {
  whole: Whole | null;
  draft: Draft;
  clinic: number;
}
export const get = ({ whole, draft, clinic }: Now, name: string): string => valueAt(whole, draft, clinic, name);

type Choices = readonly (readonly [value: string, text: string])[];
export type Item = {
  /** The name in the database, of a setting or of a credential. */
  name: string;
  text: string;
  hint?: string;
  /** Each clinic may have its own. */
  byClinic?: boolean;
  isShown?: (now: Now) => boolean;
  /** Asked before it is changed. */
  ask?: string;
} & (
  | { is: "text"; lines?: number }
  | { is: "number"; decimals?: boolean }
  | { is: "switch" }
  | { is: "choice"; choices: Choices }
  /** Any of them, stored with commas. */
  | { is: "marks"; choices: Choices }
  | { is: "def"; category: "AdjTypes" | "BillingTypes"; like?: "+" | "-" }
  | { is: "userGroup" }
  | { is: "secret" }
  /** The server itself keeps it and makes the calls: `name` as the server calls it. */
  | { is: "credential" }
  /** Only said: the page can't do it yet. */
  | { is: "words" }
  /** A setting of the practice that is saved with the link. */
  | { is: "pref"; as: "text" | "time" | "every" | "billingType" }
);
type Part = "desc" | "path" | "button" | "override" | "more";

export interface Window {
  title: string;
  about?: string;
  /** Of the common part of all links. */
  parts: readonly Part[];
  /** Words above a group of settings. */
  groups: readonly { title?: string; items: readonly Item[] }[];
  /** What may not be saved so. */
  fault?: (now: Now) => string | null;
  /** Asked before it is saved. */
  question?: (now: Now) => string | null;
  /** Below the switch Enabled. */
  enabling?: string;
  test?: "link" | "usps" | "postcards" | "pdmp" | "erx";
  /** Until somebody tested it, it can't be turned on. */
  needsTest?: boolean;
  /** A clinic has all settings of its own or the practice's. */
  isWholeClinic?: boolean;
  steps?: readonly string[];
  /** Needs more than Setup. */
  needs?: "SecurityAdmin";
}

const text = (name: string, words = name, more: Partial<Item> = {}): Item =>
  ({ is: "text", name, text: words, ...more }) as Item;
const onOff = (name: string, words = name, more: Partial<Item> = {}): Item =>
  ({ is: "switch", name, text: words, ...more }) as Item;
const secret = (name: string, words = name, more: Partial<Item> = {}): Item =>
  ({ is: "secret", name, text: words, ...more }) as Item;
const choice = (name: string, words: string, choices: Choices, more: Partial<Item> = {}): Item =>
  ({ is: "choice", name, text: words, choices, ...more }) as Item;
const same = (...words: readonly string[]): Choices => words.map((one) => [one, one] as const);

const isHttps = (address: string): boolean => {
  const url = URL.canParse(address) ? new URL(address) : null;
  return url?.protocol === "https:" && url.hostname !== "" && !url.username && !url.password;
};
const guid = /^\{?[0-9a-f]{8}-?([0-9a-f]{4}-?){3}[0-9a-f]{12}\}?$/i;
const isPersonal = (tenant: string) => ["common", "consumers"].includes(tenant.toLowerCase());
const modes: Choices = [
  ["0", "Tight Integration"],
  ["1", "Standalone"],
  ["2", "Full"],
];
const readManual =
  "Read the manual carefully before changing this option. Make sure you understand the difference between the bridging modes and how it will affect you.";
const isAlone = (now: Now) => get(now, "eClinicalWorksMode") === "1";
const triggers: Choices = [
  ["0", "Set complete"],
  ["1", "Time Arrived"],
  ["2", "Time Dismissed"],
];
const invited = "minutes after";
const usesDoseSpot = (now: Now) => get(now, "eRx Option") !== "0";
const usesNewCrop = (now: Now) => get(now, "eRx Option") !== "1";
const isPdmpLicense = choice(
  "PDMP Provider License Field",
  "PDMP Provider License Field",
  same("StateLicense", "StateRxID"),
  {
    byClinic: true,
  },
);

/** A partner code that the database comes with; the server refuses it, and the window shows it as blank. */
const notOwnCode = "1065";
const careCreditPaths = [
  ["CareCreditTokenPath", "Token path"],
  ["CareCreditPrefillPath", "Prefill path"],
  ["CareCreditPullbackPath", "Pullback path"],
  ["CareCreditBatchPath", "Batch path"],
] as const;

export const windows: Readonly<Record<string, Window>> = {
  Clerri: {
    title: "Clerri Setup",
    about: "Adds a button to the Family module that opens the office's dashboard at Clerri.",
    parts: ["button"],
    groups: [
      {
        items: [
          text("Dashboard Address", "Dashboard Address", {
            hint: "From Clerri. Must start with https://. [ClientKey] and [PatNum] are replaced; nothing else is.",
          }),
          secret("Client Key", "Client Key", { byClinic: true }),
        ],
      },
    ],
    fault: (now) => {
      const address = get(now, "Dashboard Address").trim();
      if (!address) return now.draft.Enabled ? "Enter the dashboard address from Clerri." : null;
      if (!isHttps(address.replaceAll("[ClientKey]", "key").replaceAll("[PatNum]", "1")))
        return "The dashboard address must be a complete address that starts with https://.";
      const clinics = [0, ...(now.whole?.Properties ?? []).map(({ ClinicNum }) => ClinicNum), now.clinic];
      const hasKey = clinics.some((clinic) => hasSecret(now.whole, now.draft, clinic, "Client Key"));
      return now.draft.Enabled && address.includes("[ClientKey]") && !hasKey
        ? "Enter the Client Key from Clerri before enabling."
        : null;
    },
  },
  GmailApi: {
    title: "Gmail API Setup",
    about: "Send and receive email through the Gmail API using your own Google Cloud OAuth client.",
    parts: [],
    groups: [
      {
        items: [
          text("Client ID"),
          {
            is: "words",
            name: "ClientSecret",
            text: "The client secret is entered in the Windows app for now. What is saved there stays.",
          },
        ],
      },
    ],
    fault: (now) => {
      const id = get(now, "Client ID").trim();
      if (now.draft.Enabled && !id) return "Enter the client ID before enabling.";
      return /\s/.test(id) ? "The client ID can't contain spaces." : null;
    },
    question: (now) => {
      const id = get(now, "Client ID").trim().toLowerCase();
      return id && !id.endsWith(".apps.googleusercontent.com")
        ? "Google client IDs end in .apps.googleusercontent.com. Save this one anyway?"
        : null;
    },
  },
  Microsoft365Email: {
    title: "Microsoft 365 Email Setup",
    about: "Sends email through Microsoft Graph for the addresses that sign in at Microsoft.",
    parts: [],
    groups: [
      { items: [text("Application (client) ID"), text("Directory (tenant) ID")] },
      {
        title: "Advanced",
        items: [
          text("Redirect URI", "Redirect URI", { hint: "http://localhost, as in the app registration" }),
          choice("Sign-in Method", "Sign-in method", [
            ["SystemBrowser", "System browser"],
            ["DeviceCode", "Device code"],
          ]),
          onOff("Allow personal accounts", "Allow personal Microsoft accounts", {
            hint: "Microsoft's agreement for health data covers its business services, not personal accounts",
          }),
          onOff("Large messages (Mail.ReadWrite)", "Large messages (sign-in asks for Mail.ReadWrite)"),
        ],
      },
    ],
    steps: [
      "A tenant administrator does this once, in the Microsoft Entra admin center:",
      "1. Entra ID > App registrations > New registration. Supported account types: this organizational directory only.",
      "2. Authentication > Add a platform > Mobile and desktop applications, with the redirect URI http://localhost. Leave Allow public client flows off unless the device code is used. Add no client secret or certificate.",
      "3. API permissions > Microsoft Graph > Delegated: User.Read, Mail.Send, offline_access, openid, profile. Mail.Read only if incoming email will be downloaded, Mail.ReadWrite only for large messages. Then Grant admin consent.",
      "4. Recommended: Enterprise apps > the app > Properties > Assignment required = Yes, then add only the users whose mailboxes send from this program.",
      "5. Copy the Application (client) ID and Directory (tenant) ID into this panel. Then sign in with each address in Setup > Manage > E-mail.",
    ],
    fault: (now) => {
      const [client, tenant] = [get(now, "Application (client) ID").trim(), get(now, "Directory (tenant) ID").trim()];
      const mayPersonal = get(now, "Allow personal accounts") === "1";
      const uri = get(now, "Redirect URI").trim();
      if (!client && now.draft.Enabled) return "Enter the Application (client) ID.";
      if (client && !guid.test(client))
        return "The Application (client) ID must be a GUID, as shown on the app registration's Overview page.";
      if (!tenant && now.draft.Enabled) return "Enter the Directory (tenant) ID.";
      const isDomain = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(tenant);
      if (tenant && !guid.test(tenant) && !isDomain && !isPersonal(tenant) && tenant.toLowerCase() !== "organizations")
        return "The Directory (tenant) ID must be a GUID, a verified domain, or organizations.";
      if (tenant && isPersonal(tenant) && !mayPersonal)
        return "The Directory (tenant) ID common or consumers lets personal Microsoft accounts sign in. Allow personal accounts to use it, or enter the office's tenant ID.";
      if (tenant && !isPersonal(tenant) && mayPersonal)
        return "Personal Microsoft accounts can sign in only with the Directory (tenant) ID common or consumers.";
      return uri && !/^http:\/\/localhost(:\d{1,5})?\/?$/i.test(uri)
        ? "The Redirect URI must be http://localhost, optionally with a port, matching the app registration."
        : null;
    },
    question: (now) =>
      now.draft.Enabled && get(now, "Sign-in Method") === "DeviceCode"
        ? "Device code sign-in needs Allow public client flows turned on in the app registration, and many tenants block it. Use it only where the browser can't reach this computer. Continue?"
        : null,
  },
  Mountainside: {
    title: "Mountainside Setup",
    parts: ["desc"],
    groups: [
      {
        title: "HL7 Sync Folder",
        items: [
          {
            is: "pref",
            as: "text",
            name: "HL7FolderOut",
            text: "Out from Mountainside",
            hint: "Must be valid on the computer where the HL7 process is running",
          },
        ],
      },
    ],
    fault: ({ draft }) => (draft.prefs.HL7FolderOut?.trim() === "" ? "HL7 out folder may not be blank." : null),
  },
  eClinicalWorks: {
    title: "eClinicalWorks Setup",
    needs: "SecurityAdmin",
    enabling: readManual.replace("changing this option", "turning this bridge on or off"),
    parts: ["desc"],
    groups: [
      {
        items: [
          choice("eClinicalWorksMode", "Mode", modes, { ask: readManual }),
          text("eCWServer", "eCW Database Server", { isShown: (now) => !isAlone(now) }),
          text("HL7Server", "Open PMS - Dental HL7 Server", {
            hint: "The computer name (not IP) where the HL7 Service is running",
          }),
          text("HL7ServiceName", "HL7 Service Name"),
          {
            is: "userGroup",
            name: "DefaultUserGroup",
            text: "Default User Group for new users",
            isShown: (now) => !isAlone(now),
          },
          onOff("ShowImagesModule", "Show Images Module", { isShown: (now) => !isAlone(now) }),
          onOff("FeeSchedulesSetManually", "Patient Fee Schedules Set Manually", {
            hint: "Instead of importing from HL7",
            isShown: (now) => !isAlone(now),
          }),
          text("MedicalPanelUrl", "Medical Panel URL", { hint: "Typically blank" }),
          onOff("IsLBSessionIdExcluded", "Exclude LBSESSIONID", { hint: "If the medical panel is not working" }),
          onOff("IsQuadAsToothNum", "Send Quadrant as Tooth Number"),
          onOff("HideChartRxButtons", "Hide Chart Rx Buttons"),
          onOff("ProcRequireSignature", "Require Signatures for Procedure Notes"),
          onOff("ProcNotesNoIncomplete", "Don't Allow Incomplete Procedure Notes"),
        ],
      },
      {
        title: "HL7 Sync Folders",
        items: [
          {
            is: "pref",
            as: "text",
            name: "HL7FolderIn",
            text: "In to eClinicalWorks",
            isShown: (now) => !isAlone(now),
          },
          {
            is: "pref",
            as: "text",
            name: "HL7FolderOut",
            text: "Out from eClinicalWorks",
            hint: "Folders must be valid on the computer where the HL7 process is running",
          },
        ],
      },
    ],
    fault: (now) =>
      !isAlone(now) && !Number(get(now, "DefaultUserGroup")) ? "Please select a default user group first." : null,
  },
  USPSAddresses: {
    title: "USPS Address Validation Setup",
    about:
      "Sends the street, unit, city, state and ZIP of a patient address being saved or imported to the U.S. Postal Service, and nothing else.",
    parts: [],
    test: "usps",
    groups: [
      {
        items: [
          text("Consumer Key"),
          secret("Consumer Secret"),
          choice("Environment", "Environment", same("Production", "Testing")),
        ],
      },
    ],
    fault: (now) =>
      now.draft.Enabled && (!get(now, "Consumer Key").trim() || !hasSecret(now.whole, now.draft, 0, "Consumer Secret"))
        ? "Enter the Consumer Key and Consumer Secret before enabling."
        : null,
  },
  PostcardMania: {
    title: "PostcardMania Setup",
    about: "Mails postcards to patients you select, through the office's own account.",
    parts: [],
    test: "postcards",
    needsTest: true,
    isWholeClinic: true,
    enabling: "Turning this on needs an API key and secret, and a successful Test connection.",
    groups: [
      {
        title: "Account",
        items: [
          secret("API Key", "API Key", { byClinic: true }),
          secret("API Secret", "API Secret", { byClinic: true }),
          choice("Environment", "Environment", same("Sandbox", "Production"), {
            byClinic: true,
            hint: "Sandbox: nothing will be printed or mailed",
          }),
          text("Child Reference", "Child Reference", { byClinic: true }),
        ],
      },
      {
        title: "Sending (all clinics)",
        items: [
          choice("Default Mail Class", "Default Mail Class", [
            ["FirstClass", "First Class"],
            ["Standard", "Standard"],
          ]),
          onOff("Use Preferred Name", "Address cards with the patient's preferred name when there is one"),
          onOff("Send Patient Reference", "Send a patient reference (P and the patient number) with each card"),
        ],
      },
      {
        title: "Privacy",
        items: [
          onOff("BAA On File", "A signed business associate agreement with the vendor is on file", {
            hint: "Check addresses, Estimate and Send stay blocked until then, because patient names and addresses go out",
          }),
        ],
      },
    ],
    fault: (now) => {
      if (get(now, "Child Reference").trim().length > 50) return "The Child Reference can be at most 50 characters.";
      for (const clinic of new Set([0, now.clinic])) {
        const has = (name: string) => hasSecret(now.whole, now.draft, clinic, name);
        if (has("API Key") && !has("API Secret")) return "Enter the API secret that goes with the API key.";
      }
      return now.draft.Enabled && !now.whole?.Enabled && !hasSecret(now.whole, now.draft, now.clinic, "API Key")
        ? "Enter an API key and secret before turning this on."
        : null;
    },
  },
  Podium: {
    title: "Podium Setup",
    about: "The server sends the invitations to write a review.",
    parts: [],
    test: "link",
    groups: [
      {
        items: [
          text("Enter the integration name Podium issued the practice.", "Integration name (required)"),
          { is: "credential", name: "ApiToken", text: "API Token (required)" },
          text("Enter your Location ID (required)", "Location ID (required)", { byClinic: true }),
          onOff("Show Commlogs In Chart", "Show commlogs in chart and account"),
        ],
      },
      {
        title: "Trigger Rules",
        items: [
          {
            is: "number",
            decimals: true,
            name: "Send after appointment completed (minutes)",
            text: `Set complete: ${invited} it was completed`,
          },
          {
            is: "number",
            decimals: true,
            name: "Send after appointment time arrived (minutes)",
            text: `Time Arrived: ${invited} the patient arrived`,
          },
          {
            is: "number",
            decimals: true,
            name: "Send after appointment time dismissed (minutes)",
            text: `Time Dismissed: ${invited} the patient was dismissed`,
          },
          choice("New patient trigger type", "New Patient Trigger", triggers),
          choice("Existing patient trigger type", "Existing Patient Trigger", triggers),
        ],
      },
    ],
    fault: (now) => {
      const name = get(now, "Enter the integration name Podium issued the practice.").trim();
      return now.draft.Enabled && !name ? "Enter the integration name that Podium issued the practice." : null;
    },
  },
  CareCredit: {
    title: "CareCredit Connection",
    about:
      "The values from Synchrony's implementation guide. The merchant numbers, the payment type and Quickscreen are in Setup > Card Processors.",
    parts: [],
    test: "link",
    enabling: "The server tests the saved settings: save changed addresses and paths first, then test.",
    groups: [
      {
        title: "Connection",
        items: [
          { is: "credential", name: "ClientId", text: "Client ID" },
          { is: "credential", name: "ClientSecret", text: "Client secret" },
          choice("CareCreditEnvironment", "Environment", same("Sandbox", "Production")),
          text("CareCreditApiBaseUrl", "API base URL", { hint: "Starts with https://" }),
          text("CareCreditIhsBaseUrl", "Hosted-page base URL", { hint: "Starts with https://" }),
          text("CareCreditPartnerCode", "Partner code", {
            hint: `The one that Synchrony issued the practice. ${notOwnCode} comes with the database and isn't it`,
          }),
          ...careCreditPaths.map(([name, words]) => text(name, words)),
          text("CareCreditSessionParam", "Session parameter"),
          choice("CareCreditClientAuth", "Client authentication", [
            ["BasicHeader", "Basic header"],
            ["FormBody", "Form body"],
          ]),
          text("CareCreditTokenScope", "Scope (optional)"),
        ],
      },
      {
        title: "Background tasks",
        items: [
          {
            is: "pref",
            as: "time",
            name: "CareCreditBatchProcessDateTime",
            text: "Batch process time",
            hint: "7:20 AM while none was chosen",
          },
          {
            is: "pref",
            as: "time",
            name: "CareCreditBatchPullbackDateTime",
            text: "First batch result check",
            hint: "7:50 AM while none was chosen",
          },
        ],
      },
    ],
    fault: (now) => {
      const isOn = now.draft.Enabled;
      const wrong = (
        [
          ["CareCreditApiBaseUrl", "API base URL"],
          ["CareCreditIhsBaseUrl", "Hosted-page base URL"],
        ] as const
      ).map(([name, words]) => {
        const address = get(now, name).trim();
        if (!address) return isOn && `${words} is missing.`;
        return !isHttps(address) && `${words}: The address must be a complete one that starts with https://.`;
      });
      const paths = careCreditPaths.map(([name, words]) => {
        const path = get(now, name).trim();
        if (!path) return isOn && name !== "CareCreditBatchPath" && `${words} is missing.`;
        return (
          /:\/\/|^\/\/|[\\\s?#]/.test(path) && `${words} must be a path under the API base URL, such as /v1/example.`
        );
      });
      const hasCode = !["", notOwnCode].includes(get(now, "CareCreditPartnerCode").trim());
      const code = isOn && !hasCode && "Enter the partner code Synchrony issued the practice.";
      const time = Object.values(now.draft.prefs).includes("") && "Enter the batch times.";
      return [...wrong, ...paths, code, time].find((one) => typeof one === "string") ?? null;
    },
  },
  Transworld: {
    title: "Transworld SFTP Setup",
    parts: [],
    test: "link",
    isWholeClinic: true,
    enabling:
      "For all clinics. To enable a clinic, set its IDs, the SFTP address and port, the user name and the password.",
    groups: [
      {
        title: "SFTP Server Details",
        items: [
          text("SftpServerAddress", "Address", { byClinic: true }),
          { is: "number", name: "SftpServerPort", text: "Port", byClinic: true },
          text("SftpUsername", "Username", { byClinic: true }),
          { is: "credential", name: "SftpPassword", text: "Password", byClinic: true },
        ],
      },
      {
        title: "Services and Client IDs",
        items: [
          {
            is: "marks",
            name: "SelectedServices",
            text: "Services Enabled",
            byClinic: true,
            choices: [
              ["0", "Accelerator"],
              ["1", "Profit Recovery"],
              ["2", "Professional Collections"],
            ],
          },
          text("ClientIdAccelerator", "Accelerator", {
            byClinic: true,
            isShown: (now) => get(now, "SelectedServices").includes("0"),
          }),
          text("ClientIdCollection", "Profit Recovery/Collection", {
            byClinic: true,
            isShown: (now) => /[12]/.test(get(now, "SelectedServices")),
          }),
          onOff("IsThankYouLetterEnabled", '"Thank You" letter', { byClinic: true }),
          {
            is: "def",
            category: "AdjTypes",
            like: "+",
            name: "SyncExcludePosAdjType",
            text: "Exclude Positive Adj Type",
            byClinic: true,
          },
          {
            is: "def",
            category: "AdjTypes",
            like: "-",
            name: "SyncExcludeNegAdjType",
            text: "Exclude Negative Adj Type",
            byClinic: true,
          },
        ],
      },
      {
        title: "Account Activity Updates (affects all clinics)",
        items: [
          { is: "pref", as: "time", name: "TransworldServiceTimeDue", text: "Send time" },
          { is: "pref", as: "every", name: "TransworldServiceSendFrequency", text: "Repeat Every" },
          { is: "pref", as: "billingType", name: "TransworldPaidInFullBillingType", text: "Paid in Full Billing Type" },
        ],
      },
    ],
    fault: (now) => {
      const port = get(now, "SftpServerPort").trim();
      return /^\d{0,5}$/.test(port) ? null : "Please enter a valid integer for the Sftp Server Port.";
    },
  },
  XDR: {
    title: "XDR Setup",
    parts: ["path", "override", "button"],
    groups: [
      {
        items: [
          text("Location ID", "Location ID", { byClinic: true }),
          choice("Enter 0 to use PatientNum, or 1 to use ChartNum", "XDR Patient ID", [
            ["0", "PatientNum"],
            ["1", "ChartNum"],
          ]),
          text("InfoFile path"),
        ],
      },
    ],
  },
  BencoPracticeManagement: { title: "Benco Practice Management Setup", parts: ["desc", "path", "button"], groups: [] },
  PDMP: {
    title: "Program Link",
    parts: ["desc", "button", "more"],
    test: "pdmp",
    groups: [
      {
        title: "Settings",
        items: [
          text("PDMP Url", "PDMP Url", { byClinic: true }),
          text("PDMP Username", "PDMP Username", { byClinic: true }),
          secret("PDMP Password", "PDMP Password", { byClinic: true }),
          text("PDMP FacilityID", "PDMP FacilityID", { byClinic: true }),
          isPdmpLicense,
          text("PDMP Sender Developer", "PDMP Sender Developer", { byClinic: true }),
          text("PDMP Sender Product", "PDMP Sender Product", { byClinic: true }),
        ],
      },
    ],
    fault: (now) => urlFault(now, "PDMP Url"),
  },
  Bamboo: {
    title: "Program Link",
    parts: ["desc", "button", "more"],
    test: "pdmp",
    groups: [
      {
        title: "Settings",
        items: [
          text("Bamboo Url", "Bamboo Url", { byClinic: true }),
          secret("Bamboo Client Key", "Bamboo Client Key", { byClinic: true }),
          secret("Bamboo Client Password", "Bamboo Client Password", { byClinic: true }),
          text("Bamboo Username", "Bamboo Username", { byClinic: true }),
          secret("Bamboo Password", "Bamboo Password", { byClinic: true }),
          text("Bamboo FacilityID", "Bamboo FacilityID", { byClinic: true }),
          text("Bamboo Facility NPI", "Bamboo Facility NPI", { byClinic: true }),
          text("Bamboo Facility DEA", "Bamboo Facility DEA", { byClinic: true }),
          text("Bamboo Sender Developer", "Bamboo Sender Developer", { byClinic: true }),
          text("Bamboo Sender Product", "Bamboo Sender Product", { byClinic: true }),
        ],
      },
    ],
    fault: (now) => urlFault(now, "Bamboo Url"),
  },
  eRx: {
    title: "eRx Setup",
    about:
      "Prescriptions are written in the eRx vendor's own screens, opened from the Chart. Enter the values the office got from the vendor.",
    parts: [],
    test: "erx",
    groups: [
      {
        items: [
          choice("eRx Option", "eRx Solution", [
            ["1", "DoseSpot"],
            ["0", "NewCrop"],
            ["2", "DoseSpot with NewCrop"],
          ]),
        ],
      },
      {
        title: "DoseSpot",
        items: [
          choice("DoseSpot Environment", "Environment", same("Production", "Staging"), { isShown: usesDoseSpot }),
          secret("DoseSpot Subscription Key", "Subscription Key", { isShown: usesDoseSpot }),
          onOff("DoseSpot Through Service", "The server contacts DoseSpot", {
            hint: "The web app needs it. The keys stay on the server, and staff without the permission Rx Create can record in Edit Patient that DoseSpot may share a patient's medication history. Off: each computer with the Windows app contacts DoseSpot itself",
            isShown: usesDoseSpot,
          }),
          text("DoseSpot Clinic ID", "Clinic ID", { byClinic: true, isShown: usesDoseSpot }),
          secret("DoseSpot Clinic Key", "Clinic Key", { byClinic: true, isShown: usesDoseSpot }),
        ],
      },
      {
        title: "NewCrop",
        items: [
          choice("NewCrop Environment", "Environment", same("Production", "Preproduction"), { isShown: usesNewCrop }),
          text("NewCrop Partner Name", "Partner Name", { isShown: usesNewCrop }),
          text("NewCrop Account Name", "Account Name", { isShown: usesNewCrop }),
          secret("NewCrop Password", "Password", { isShown: usesNewCrop }),
          text("NewCrop Account ID", "Account ID", { isShown: usesNewCrop }),
          text("NewCrop Site ID", "Site ID", { isShown: usesNewCrop, hint: "1 when blank" }),
          text("NewCrop Product Name", "Product Name", { isShown: usesNewCrop }),
        ],
      },
    ],
  },
};
function urlFault(now: Now, name: string): string | null {
  const address = get(now, name).trim();
  return address && !isHttps(address) ? "The address must be a complete one that starts with https://." : null;
}

/** They are set up on a page of their own. */
export const elsewhere: Readonly<Record<string, { address: string; text: string }>> = {
  ...Object.fromEntries(
    ["PayConnect", "Xcharge", "PaySimple", "EdgeExpress", "CareCredit"].map((name) => [
      name,
      { address: "/setup/cards", text: "Setup > Card Processors" },
    ]),
  ),
  QuickBooksOnline: { address: "/accounting", text: "Accounting" },
};

const old = ["ClinicHideButton", "Disable Advertising", "Disable Advertising HQ", ""];
/** Of a link without words of its own: as its settings are called in the database. */
export function plainWindow(whole: Whole | null): Window {
  const rows = (whole?.Properties ?? []).filter((one) => !old.includes(one.PropertyDesc));
  const names = [...new Set(rows.map(({ PropertyDesc }) => PropertyDesc))];
  const items = names.map((name): Item => {
    const byClinic = rows.some((one) => one.PropertyDesc === name && one.ClinicNum > 0);
    if (rows.some((one) => one.PropertyDesc === name && one.IsMasked)) return secret(name, name, { byClinic });
    if (whole?.ProgName === "Pearl" && name === "Log Level")
      return choice(name, name, same("0", "1", "2"), { hint: "Use 2 only while troubleshooting" });
    return text(name, name, { byClinic });
  });
  return {
    title: "Program Link",
    parts: ["desc", "path", "override", "button", "more"],
    groups: items.length > 0 ? [{ title: "Additional Properties", items }] : [],
  };
}

/** Of every link. */
export function linkFault(now: Now): string | null {
  const { draft, whole } = now;
  if (!draft.ProgDesc.trim()) return "Please enter a description first.";
  const isWeb = whole?.ProgName === "Overjet" || whole?.ProgName === "IAP";
  return isWeb && draft.Path.trim() && !isHttps(draft.Path.trim())
    ? "This link takes only a full address that starts with https://."
    : null;
}

/** A web page can't start a program on the computer. What is a web address, or goes through the server, it can. */
export function opensFrom(program: { ProgName?: string; Path?: string }): "web" | "windows" {
  const isAddress = /^(https?:\/\/|www\.)/i.test((program.Path ?? "").trim());
  return isAddress ||
    ((program.ProgName ?? "") in { ...windows, ...elsewhere } &&
      !["XDR", "BencoPracticeManagement"].includes(program.ProgName ?? ""))
    ? "web"
    : "windows";
}
export const typedFor = (draft: Draft, clinic: number, name: string): string | undefined =>
  draft.secrets[keyOf(clinic, name)];
