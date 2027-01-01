// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup Recall, Setup Confirmation and Setup Reactivation (FormRecallSetup.cs, FormConfirmationsSetup.cs, FormReactivationSetup.cs), as pages
// of settings like those of Preferences.
import { choice, def, number, onOff, type Page, type Row, type See, words } from "../preferences/rows";

/** Short addresses that only the electronic services may use. */
function addressFault(value: string, see: See): string | null {
  const found = see
    .now("RedirectShortURLsFromHQ")
    .split(",")
    .find((one) => one && value.includes(one));
  return found ? `Message cannot contain the URL ${found} as this is only allowed for eServices.` : null;
}

const subject = (name: string, text: string): Row =>
  words(name, `${text}: subject line`, {
    isLong: true,
    lines: 1,
    fault: (value, see) =>
      value.length > 200 ? "Email subjects cannot be longer than 200 characters." : addressFault(value, see),
  });
const message = (name: string, text: string, hint: string): Row =>
  words(name, text, { isLong: true, lines: 3, hint, fault: addressFault });
const family = (name: string, text: string): Row =>
  message(name, `${text}, several of one family`, "[FamilyList] is where the list of family members stands");

const many = 10_000;
/** -1 is stored for "blank". */
const orBlank = { blank: "-1" };
const postcards = (name: string): Row =>
  choice(
    name,
    "Postcards per sheet",
    ["1", "3", "4"].map((one) => [one, one] as const),
    { hint: "With 1 the position has to be adjusted, and the preview doesn't work" },
  );
const status = (name: string, text: string) => def(name, text, "RecallUnschedStatus");

const fields = "[NameF], [DueDate], [ClinicName], [ClinicPhone], [PracticeName], [PracticePhone], [OfficePhone]";
/** The first has no number in its names. */
const reminder = (title: string, end: string) => ({
  title,
  rows: [
    subject(`RecallEmailSubject${end}`, "Email"),
    message(`RecallEmailMessage${end}`, "Email", `Available variables: [NameFL], ${fields}`),
    family(`RecallEmailFamMsg${end}`, "Email"),
    message(`RecallPostcardMessage${end}`, "Postcard", `Available variables: [NameFL], ${fields}`),
    family(`RecallPostcardFamMsg${end}`, "Postcard"),
  ],
});

export const recallPage: Page = {
  id: "recall",
  name: "Recall",
  title: "Recall",
  groups: [
    reminder("Messages: first reminder", ""),
    reminder("Messages: second reminder", "2"),
    reminder("Messages: third reminder", "3"),
    {
      title: "Recall List Default View",
      rows: [
        onOff("RecallGroupByFamily", "Group Families"),
        number("RecallDaysPast", "Days Past", 0, many, { ...orBlank, hint: "For example 545, or blank" }),
        number("RecallDaysFuture", "Days Future", 0, many, { ...orBlank, hint: "For example 7" }),
        choice("RecallExcludeIfAnyFutureAppt", "Exclude from list", [
          ["1", "if any future appt"],
          ["0", "if recall scheduled"],
        ]),
        { kind: "recallTypes", name: "RecallTypesShowingInList", text: "Types to show in recall list" },
      ],
    },
    {
      title: "Also show in list if # of days since",
      rows: [
        number("RecallShowIfDaysFirstReminder", "Initial Reminder", 0, many, orBlank),
        number("RecallShowIfDaysSecondReminder", "Second (or more) Reminder", 0, many, orBlank),
        number("RecallMaxNumberReminders", "Max # Reminders", 0, many, {
          ...orBlank,
          hint: "For example 4. Blank: no limit",
        }),
        number("RecallMaxNumberAutoReminders", "Max # Auto Reminders", 0, many, {
          ...orBlank,
          hint: "Blank: no limit",
        }),
      ],
    },
    {
      title: "Status after a reminder",
      rows: [
        status("RecallStatusMailed", "Status for mailed recall"),
        status("RecallStatusEmailed", "Status for emailed recall"),
        status("RecallStatusTexted", "Status for texted recall"),
        status("RecallStatusEmailedTexted", "Status for emailed and texted recall"),
      ],
    },
    {
      title: "Email, postcards and openings",
      rows: [
        choice("RecallUseEmailIfHasEmailAddress", "Use email if", [
          ["1", "Has email address"],
          ["0", "Email is preferred recall method"],
        ]),
        postcards("RecallPostcardsPerSheet"),
        onOff("RecallCardsShowReturnAdd", "Show return address"),
        number("RecallAdjustRight", "Adjust Postcard Position in Inches: Right", -100_000_000, 100_000_000, {
          decimals: 4,
        }),
        number("RecallAdjustDown", "Adjust Postcard Position in Inches: Down", -100_000_000, 100_000_000, {
          decimals: 4,
        }),
        onOff("AppointmentMakeRecallSearchesOpenings", "Make Recall automatically searches for openings", {
          hint: "If not, it only puts the appointment on the Pinboard",
        }),
        onOff("UnscheduledListNoRecalls", "Do not allow recall appointments on the Unscheduled List"),
      ],
    },
  ],
};

const one = "Available variables: [NameF], [date], [time]";
const all = "Available variables: [FamilyApptList]";
const confirmed = (name: string, text: string) => def(name, text, "ApptConfirmed", { withHidden: true });

export const confirmationPage: Page = {
  id: "confirmations",
  name: "Confirmations",
  title: "Confirmations",
  groups: [
    {
      title: "Messages",
      rows: [
        message("ConfirmPostcardMessage", "Postcard", one),
        message("ConfirmPostcardFamMessage", "Postcard, several of one family", all),
        subject("ConfirmEmailSubject", "E-mail"),
        message("ConfirmEmailMessage", "E-mail", one),
        message("ConfirmEmailFamMessage", "E-mail, several of one family", all),
        message("ConfirmTextMessage", "Text", one),
        message("ConfirmTextFamMessage", "Text, several of one family", all),
      ],
    },
    {
      title: "Status and families",
      rows: [
        confirmed("ConfirmStatusEmailed", "Status for e-mailed confirmation"),
        confirmed("ConfirmStatusTextMessaged", "Status for text messaged confirmation"),
        onOff("ConfirmGroupByFamily", "Group Families"),
      ],
    },
  ],
};

const names = "[NameFL], [NameF], [ClinicName], [ClinicPhone], [PracticeName], [PracticePhone], [OfficePhone]";

export const reactivationPage: Page = {
  id: "reactivation",
  name: "Reactivation",
  title: "Reactivation",
  groups: [
    {
      title: "Messages",
      rows: [
        subject("ReactivationEmailSubject", "E-mail"),
        message("ReactivationEmailMessage", "E-mail", `Available variables: ${names}`),
        family("ReactivationEmailFamMsg", "E-mail"),
        message("ReactivationPostcardMessage", "Postcard", `Available variables: ${names}`),
        family("ReactivationPostcardFamMsg", "Postcard"),
      ],
    },
    {
      title: "Reactivation List Default View",
      rows: [
        onOff("ReactivationGroupByFamily", "Group Families"),
        number("ReactivationDaysPast", "Days Past", 1, many, { ...orBlank, hint: "For example 1095, or blank" }),
      ],
    },
    {
      title: "Contact Rules",
      rows: [
        number("ReactivationContactInterval", "Contact Interval (days)", 1, many, { ...orBlank, hint: "Blank: none" }),
        number("ReactivationCountContactMax", "Max # Reminders", 0, many, {
          ...orBlank,
          hint: "For example 4. Blank: no limit",
        }),
      ],
    },
    {
      title: "Status after a reminder",
      rows: [
        status("ReactivationStatusMailed", "Status for mailed Reactivation"),
        status("ReactivationStatusEmailed", "Status for e-mailed Reactivation"),
        postcards("ReactivationPostcardsPerSheet"),
      ],
    },
  ],
};

export const reminderPages: readonly { page: Page; address: string }[] = [
  recallPage,
  confirmationPage,
  reactivationPage,
].map((page) => ({ page, address: `/setup/appointments/${page.id}` }));

/** What one translates for patients who speak another language. */
export const translated: readonly Row[] = recallPage.groups
  .filter(({ title }) => title.startsWith("Messages"))
  .flatMap(({ title, rows }) =>
    rows.flatMap((row) =>
      row.kind === "way" ? [] : [{ ...row, text: `${title.replace("Messages: ", "")}: ${row.text}` } as Row],
    ),
  );
