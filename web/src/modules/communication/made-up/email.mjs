// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up e-mails for the made-up web server (answers.mjs): nothing ever leaves it. A subject with "fail" in it isn't taken by the mail
// service, and one with "doubt" may have gone. What is written is remembered until it ends.
import { practice } from "../../../../dev/people.mjs";
import { pass } from "../../../../dev/world.mjs";
import { drExample, frontDesk, moment } from "../../overview/made-up/overview.mjs";

const office = "office@example.com";
const address = (EmailAddressNum, more) => ({
  EmailAddressNum,
  SMTPserver: "mail.example.com",
  EmailUsername: office,
  SenderAddress: "",
  UserNum: null,
  CredentialState: "Stored",
  ...more,
});
const template = (EmailTemplateNum, Description, Subject, BodyText, TemplateType = "Regular") => ({
  EmailTemplateNum,
  Description,
  Subject,
  BodyText,
  TemplateType,
});

export const lists = {
  EmailAddresses: [
    address(1, { SenderAddress: `${practice.PracticeTitle} <${office}>` }),
    address(2, { EmailUsername: "billing@example.com", CredentialState: "NeedsSignIn" }),
  ],
  EmailTemplates: [
    template(
      1,
      "Directions",
      "How to find us",
      "Hello [NamePreferredOrFirst],\r\n\r\nattached is how to find us. We see you on [ApptDate] at [ApptTime].",
    ),
    template(2, "Balance", "Your account", "Hello [NameF],\r\n\r\nplease call us about your account: [OfficePhone]."),
    template(3, "Newsletter", "News", "<h1>News</h1>", "Html"),
  ],
  EmailAutographs: [
    {
      EmailAutographNum: 1,
      Description: "Front desk",
      EmailAddress: office,
      AutographText: `${practice.PracticeTitle}\r\n${practice.Address}, ${practice.City}\r\n${practice.Phone}`,
    },
    {
      EmailAutographNum: 2,
      Description: "With logo",
      EmailAddress: "",
      AutographText: "<b>Example Dental Practice</b>",
    },
  ],
  Referrals: [
    {
      ReferralNum: 811,
      FName: "Finn",
      LName: "Specimen",
      MName: "",
      Title: "",
      Telephone: "5035550144",
      EMail: "finn@example.com",
      DisplayNote: "",
    },
  ],
  Prefs: [
    ["EmailDefaultAddressNum", "1"],
    ["EnableEmailAddressAutoComplete", "1"],
    ["PatientCommunicationDateFormat", "dddd, MMMM d"],
    ["RedirectShortURLsFromHQ", ""],
  ].map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
};

const message = (EmailMessageNum, SentOrReceived, when, Subject, BodyText, more) => ({
  EmailMessageNum,
  PatNum: 912,
  SentOrReceived,
  Subject,
  BodyText,
  HtmlType: "Regular",
  ToAddress: "ines@example.com",
  FromAddress: office,
  CcAddress: "",
  BccAddress: "",
  RecipientAddress: "",
  UserNum: frontDesk,
  MsgType: "Manual",
  MsgDateTime: moment(when),
  FailReason: "",
  IsSendInDoubt: false,
  ...more,
});
let messages = [
  message(801, "Sent", "2026-12-22T11:15", "Statement", "Your statement is attached.", {
    UserNum: drExample,
    MsgType: "Statement",
  }),
  message(
    802,
    "Read",
    "2026-12-23T08:20",
    "Re: Statement",
    '<html><head><style>p { color: red }</style></head><body><p>Hello,</p><p>thank you. Could I pay half of it in <b>January</b>?</p><p><img src="https://example.com/seen.png">Ines Demo<br><a href="https://example.com/ines">My page</a></p></body></html>',
    {
      FromAddress: "Ines Demo <ines@example.com>",
      ToAddress: office,
      CcAddress: "jon@example.com",
      RecipientAddress: office,
      UserNum: null,
    },
  ),
  message(803, "SendFailed", "2026-12-28T15:40", "How to find us", "Hello Ines,\r\n\r\nattached is how to find us.", {
    ToAddress: "ines@example.com, nobody@example.com",
    FailReason: "Sent failed with error: the address nobody@example.com doesn't exist.",
  }),
  message(804, "SendFailed", "2026-12-29T09:12", "Your crown", "Hello Ines,\r\n\r\nplease call us about the crown.", {
    FailReason: "The mail service did not confirm the message. It may have been sent.",
    IsSendInDoubt: true,
  }),
];
let attaches = [
  {
    EmailAttachNum: 1,
    EmailMessageNum: 801,
    EmailTemplateNum: null,
    DisplayedFileName: "Statement.pdf",
    ActualFileName: "a/1.pdf",
  },
  {
    EmailAttachNum: 2,
    EmailMessageNum: 802,
    EmailTemplateNum: null,
    DisplayedFileName: "Card.pdf",
    ActualFileName: "a/2.pdf",
  },
  {
    EmailAttachNum: 3,
    EmailMessageNum: null,
    EmailTemplateNum: 1,
    DisplayedFileName: "Directions.pdf",
    ActualFileName: "a/3.pdf",
  },
  {
    EmailAttachNum: 4,
    EmailMessageNum: 803,
    EmailTemplateNum: null,
    DisplayedFileName: "Directions.pdf",
    ActualFileName: "a/3.pdf",
  },
];
let files = 0;
const images = [
  [8101, "Document", "Insurance card", "card.jpg", "2026-12-22T10:20"],
  [8102, "Radiograph", "Bitewing", "bitewing.jpg", "2026-05-14T09:20"],
  [8103, "Document", "Signed consent", "consent.pdf", "2026-11-12T10:30"],
  [8104, "Photo", "Tooth 14", "tooth14.jpg", "2026-12-16T09:30"],
].map(([DocNum, ImgType, Description, FileName, when]) => ({
  DocNum,
  DocCategory: null,
  ImgType,
  Description,
  FileName,
  DateCreated: moment(when),
  HasSmallPicture: !FileName.endsWith(".pdf"),
}));
const versions = new Map();

function pdf(words) {
  const text = `BT /F1 24 Tf 72 700 Td (${words}) Tj ET`;
  const parts = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const body = parts.map((part, at) => `${at + 1} 0 obj\n${part}\nendobj\n`).join("");
  return Buffer.from(`%PDF-1.4\n${body}trailer\n<< /Size 6 /Root 1 0 R >>\n%%EOF\n`, "latin1");
}

/** What the templates fill in beside the patient's own record. */
export const factsOf = ({ PatNum }, patients) => ({
  NextAppointment:
    PatNum === 912
      ? {
          AptNum: 9201,
          AptDateTime: moment("2027-01-14T09:00"),
          DateTimeAskedToArrive: null,
          ProvNum: drExample,
          Procedures: [],
        }
      : null,
  RecallDateDue: null,
  MonthlyCardsOnFile: "",
  Guarantor: null,
  Family: patients.map(({ PatNum, LName, FName }) => ({ PatNum, LName, FName, MiddleI: "", Preferred: "" })),
  ReferredFrom: [],
});

/** The same helpers as in communication.mjs. `family`: whom the patient belongs to, the guarantor first. */
export function emailAnswers({ may, refuse, tell, file, family }) {
  const list = (Items) => ({ Items, Next: null });
  const versionOf = ({ EmailMessageNum }) => String(versions.get(EmailMessageNum) ?? 1);
  const shown = (one, answer) => {
    answer.setHeader("ETag", versionOf(one));
    return one;
  };
  const found = (number) => {
    const one = messages.find(({ EmailMessageNum }) => EmailMessageNum === Number(number));
    if (!one) throw refuse(404, "not_found", "There is no such e-mail.");
    return one;
  };
  const changed = (one, what) => {
    versions.set(one.EmailMessageNum, Number(versionOf(one)) + 1);
    tell({ Type: `emailmessage.${what}`, Resource: "emailmessages", Key: one.EmailMessageNum, PatNum: one.PatNum });
  };
  const checked = (one, request) => {
    if (request.headers["if-match"] !== versionOf(one))
      throw refuse(412, "precondition_failed", "Changed by somebody else");
  };
  const attach = (one, sources) => {
    attaches = attaches.filter(({ EmailMessageNum }) => EmailMessageNum !== one.EmailMessageNum);
    for (const { DisplayedFileName, ActualFileName, DocNum } of sources)
      attaches.push({
        EmailAttachNum: Math.max(...attaches.map(({ EmailAttachNum }) => EmailAttachNum)) + 1,
        EmailMessageNum: one.EmailMessageNum,
        EmailTemplateNum: null,
        DisplayedFileName,
        ActualFileName: ActualFileName ?? `a/document${DocNum}`,
      });
  };
  const add = (
    { Attachments = [], Confirm: _asked, EmailAddressNum: _from, EmailAutographNum: _end, ...fields },
    user,
  ) => {
    const number = Math.max(...messages.map(({ EmailMessageNum }) => EmailMessageNum)) + 1;
    const one = { ...message(number, "Neither", "2026-12-31T09:05", "", ""), ...fields, UserNum: user.UserNum };
    one.MsgDateTime = new Date().toISOString();
    messages = [one, ...messages];
    attach(one, Attachments);
    return one;
  };
  return [
    [
      /^GET \/api\/v1\/emailmessages$/,
      (session, query) => {
        may(session, "EmailSend", "ChartModule");
        return list(messages.filter(({ PatNum }) => PatNum === Number(query.get("PatNum"))));
      },
    ],
    [
      /^POST \/api\/v1\/emailmessages$/,
      (session, _, { given, answer }) => {
        may(session, "EmailSend");
        const one = add(given, session.user);
        changed(one, "created");
        return shown(one, answer);
      },
    ],
    [
      /^POST \/api\/v1\/emailmessages\/Contacts$/,
      (_, { Text = "" }) => ({
        Items: ["Jon Trial <trial@example.com>", "lab@example.com", "jon@example.com"]
          .filter((one) => one.toLowerCase().includes(Text.toLowerCase()))
          .map((Address) => ({ Address, NumMessages: 1 })),
        HasMore: false,
        ServerDateTime: new Date().toISOString(),
      }),
    ],
    [
      /^POST \/api\/v1\/emailmessages\/Send$/,
      (session, _, { given }) => {
        may(session, "EmailSend");
        const { EmailMessageNum, EmailAddressNum, Confirm = [] } = given;
        if (lists.EmailAddresses.find((one) => one.EmailAddressNum === EmailAddressNum)?.CredentialState !== "Stored")
          throw refuse(409, "address_not_ready", "The address isn't set up.");
        const one = EmailMessageNum ? found(EmailMessageNum) : add(given, session.user);
        if (one.IsSendInDoubt && !Confirm.includes("send_in_doubt"))
          throw refuse(409, "confirm_required", "It may have gone.", { Reason: "send_in_doubt" });
        const isDoubtful = /doubt/i.test(one.Subject);
        const isFailed = isDoubtful || /fail/i.test(one.Subject);
        Object.assign(one, {
          SentOrReceived: isFailed ? "SendFailed" : "Sent",
          IsSendInDoubt: isDoubtful,
          FailReason: isFailed ? "Sent failed with error: made up." : "",
        });
        changed(one, "sent");
        return one;
      },
    ],
    [
      /^GET \/api\/v1\/emailmessages\/(\d+)$/,
      (session, _, number, { answer }) => {
        may(session, "EmailSend", "ChartModule");
        return shown(found(number), answer);
      },
    ],
    [
      /^PUT \/api\/v1\/emailmessages\/(\d+)$/,
      (session, _, number, { given, answer, request }) => {
        may(session, "EmailSend");
        const one = found(number);
        checked(one, request);
        Object.assign(one, given);
        changed(one, "updated");
        return shown(one, answer);
      },
    ],
    [
      /^DELETE \/api\/v1\/emailmessages\/(\d+)$/,
      (session, _, number, { request }) => {
        may(session, "EmailSend");
        const one = found(number);
        checked(one, request);
        messages = messages.filter((other) => other !== one);
        changed(one, "deleted");
      },
    ],
    [
      /^POST \/api\/v1\/emailmessages\/(\d+)\/Attachments$/,
      (session, _, number, { given }) => {
        may(session, "EmailSend");
        const one = found(number);
        attach(one, given.Attachments);
        changed(one, "updated");
        return one;
      },
    ],
    [
      /^POST \/api\/v1\/emailattaches\/Files$/,
      (session) => {
        may(session, "EmailSend");
        files += 1;
        return { ActualFileName: `a/given${files}` };
      },
    ],
    [
      /^GET \/api\/v1\/emailattaches$/,
      (session, query) => {
        may(session, "EmailSend", "ChartModule");
        const [field, number] = ["EmailMessageNum", "EmailTemplateNum"]
          .map((name) => [name, Number(query.get(name))])
          .find(([, value]) => value) ?? ["", 0];
        return list(attaches.filter((one) => one[field] === number));
      },
    ],
    [
      /^GET \/api\/v1\/emailattaches\/(\d+)\/File$/,
      (session, _, number) => {
        may(session, "EmailSend", "ChartModule");
        const one = attaches.find(({ EmailAttachNum }) => EmailAttachNum === Number(number));
        if (!one) throw refuse(404, "file_missing", "The file isn't there.");
        return file("application/octet-stream", pdf(`Invented: ${one.DisplayedFileName}`));
      },
    ],
    [
      /^GET \/api\/v1\/patients\/(\d+)\/ImagesToChoose$/,
      (session, query, number) => {
        if (query.get("For") !== "Email") return pass;
        may(session, "EmailSend");
        const PatNum = Number(number);
        return { PatNum, Images: PatNum === 912 ? images : [], Covers: { PatNums: [PatNum] } };
      },
    ],
    [
      /^GET \/api\/v1\/patients\/(\d+)\/Family$/,
      (session, _, number) => {
        may(session, "FamilyModule");
        const Members = family(Number(number));
        return { Guarantor: Members[0]?.PatNum ?? 0, SuperFamily: null, Members };
      },
    ],
    [
      /^GET \/api\/v1\/patients\/(\d+)\/Referrals$/,
      (_session, _, number) => ({
        PatNum: Number(number),
        RefAttaches:
          Number(number) === 912
            ? [{ RefAttachNum: 1, ReferralNum: 811, PatNum: 912, RefType: "RefTo", ItemOrder: 0, ETag: "1" }]
            : [],
        Procedures: [],
        Slips: [],
        PriProv: null,
        LastVisitProvNum: null,
        Covers: { PatNums: [Number(number)] },
      }),
    ],
  ];
}
