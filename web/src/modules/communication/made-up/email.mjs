// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up e-mails for the made-up web server (answers.mjs): nothing ever leaves it. A subject with "fail" in it isn't taken by the mail
// service, and one with "doubt" may have gone. What is written is remembered until it ends. Refresh in the inbox of the first address brings one new
// message, and the second address needs a sign-in.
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
    address(1, { SenderAddress: `${practice.PracticeTitle} <${office}>`, CanReceive: true }),
    address(2, { EmailUsername: "billing@example.com", CredentialState: "NeedsSignIn", CanReceive: true }),
  ],
  EmailTemplates: [
    template(
      1,
      "Directions",
      "How to find us",
      "Hello [NamePreferredOrFirst],\r\n\r\nattached is how to find us. We see you on [ApptDate] at [ApptTime].",
    ),
    template(2, "Balance", "Your account", "Hello [NameF],\r\n\r\nplease call us about your account: [OfficePhone]."),
    template(
      3,
      "Newsletter",
      "News",
      [
        "[[img:logo.png]]",
        "<h1>News</h1>",
        "Hello [NameF], we have <b>new hours</b>:",
        "{|",
        '!Width="140"|Day!!Width="180"|Hours',
        "|-",
        "|Monday||8 to 5",
        "|-",
        "|Friday||8 to 12",
        "|}",
        'More on <a href="https://www.example.com">our page</a>.',
      ].join("\r\n"),
      "Html",
    ),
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
    [
      "EmailMasterTemplate",
      "<html><head><style>body { font-family: Verdana; } td, th { border: 1px solid #ccc; padding: 4px; }</style></head>@@@body@@@</html>",
    ],
    ["PatientCommunicationDateFormat", "dddd, MMMM d"],
  ].map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
};

/** The picture that came inside message 802. */
const logo = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAHgAAAAoCAMAAAACNM4XAAAABlBMVEUhYHjwyHi2F0f6AAAAKUlEQVR42u3NAQ0AAAgDoNu/tC3c/KAACVBjjojFYrFYLBaLxc0x8NYCQ0wJwb9nVrYAAAAASUVORK5CYII=",
  "base64",
);
/**
 * Message 802 as it came. It tries what such messages try: a script, a handler, a form, a picture that tells who opened it, a style that covers
 * the page, a link that says another place than it leads to. The page shows none of it, and `npm run look` finds out if it does.
 */
const asItCame = `From: Ines Demo <ines@example.com>
To: ${office}
Subject: Re: Statement
MIME-Version: 1.0
Content-Type: multipart/mixed; boundary="all"

--all
Content-Type: multipart/related; boundary="look"

--look
Content-Type: multipart/alternative; boundary="either"

--either
Content-Type: text/plain; charset=utf-8

Hello,

thank you. Could I pay half of it in January?

Ines Demo
--either
Content-Type: text/html; charset=utf-8

<html><head><style>@import url(https://example.com/look.css);
@font-face { font-family: x; src: url(https://example.com/x.woff) }
.head { background: #216078; color: white; padding: 12px; font: bold 20px Georgia, serif }
.all { position: fixed; top: 0; left: 0; background-image: url(https://example.com/all.png) }
td { border: 1px solid #c8c8c8; padding: 4px 12px }</style>
<script>parent.document.title = "taken"</script></head>
<body onload="parent.document.title='taken'" background="https://example.com/back.png">
<div class="all"><div class="head">Hello from Ines</div>
<p>Thank you. Could I pay half of it in <b>January</b>?</p>
<table cellspacing=0><tr><td>January<td align=right>50.00<tr><td>February<td align=right>50.00</table>
<p><img src="cid:logo@example.com" alt="Logo" width=120 height=40>
<img src="https://news.example/seen.png" width=1 height=1 onerror="parent.document.title='taken'">
<img src="x" onerror="parent.document.title='taken'"></p>
<form action="https://example.com/take"><input name=word><button>Sign in</button></form>
<p><a href="https://example.com/ines">My page</a>, <a href="https://other.example/in">www.example.com</a>,
<a href="javascript:parent.document.title='taken'">this</a></p></div></body></html>
--either--
--look
Content-Type: image/png; name="logo.png"
Content-ID: <logo@example.com>
Content-Disposition: inline; filename="logo.png"
Content-Transfer-Encoding: base64

--look--
--all
Content-Type: application/pdf; name="Card.pdf"
Content-Disposition: attachment; filename="Card.pdf"
Content-Transfer-Encoding: base64

--all--
`;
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
    "Hello,\r\n\r\nthank you. Could I pay half of it in January?\r\n\r\nInes Demo\r\n",
    {
      RawEmailIn: asItCame,
      FromAddress: "Ines Demo <ines@example.com>",
      ToAddress: office,
      CcAddress: "jay@example.com",
      RecipientAddress: office,
      HideIn: ["ApptEdit"],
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
  // In the inbox, and of no patient yet
  ...[
    [805, "Received", "2026-12-30T17:42", "Photos before the visit", "finn@example.com", "Here are the photos."],
    [806, "Received", "2026-12-30T08:15", "Crown for the case of last week", "lab@example.com", "It is on its way."],
    [807, "Read", "2026-12-21T07:00", "News for dental practices", "news@example.com", "Much is new."],
    [808, "ReceivedDirect", "2026-12-18T12:30", "A referral", "drtrial@example.com", "Please see this patient."],
  ].map(([number, state, when, subject, from, text]) =>
    message(number, state, when, subject, text, {
      PatNum: null,
      FromAddress: from,
      ToAddress: office,
      RecipientAddress: office,
      UserNum: null,
      ...(number === 807 && { HideIn: ["EmailInbox"] }),
    }),
  ),
  message(810, "ReceivedEncrypted", "2026-12-17T16:05", "Encrypted Message", "This message is encrypted.", {
    PatNum: null,
    FromAddress: "drdemo@example.com",
    ToAddress: office,
    RecipientAddress: office,
    UserNum: null,
  }),
  message(809, "Sent", "2026-12-29T07:00", "Your appointment", "We see you on Monday.", {
    PatNum: 1204,
    ToAddress: "pat1204@example.com",
    MsgType: "EReminder",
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
  ...[
    [5, 805, "photo1.jpg"],
    [6, 805, "photo2.jpg"],
    [7, 806, "smime.p7s"],
    [8, 808, "Referral.pdf"],
    [9, 808, "smime.p7s"],
    [10, 802, "logo.png"],
  ].map(([EmailAttachNum, EmailMessageNum, DisplayedFileName]) => ({
    EmailAttachNum,
    EmailMessageNum,
    EmailTemplateNum: null,
    DisplayedFileName,
    ActualFileName: `a/${EmailAttachNum}`,
  })),
];
let files = 0;
/** The practice's pictures for e-mails. */
const pictures = ["logo.png", "team.png", "way-to-us.png"];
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

const received = /^(Received|Read|SecureEmailReceived)/;
const unread = { Received: "Read", ReceivedDirect: "ReadDirect", SecureEmailReceivedUnread: "SecureEmailReceivedRead" };
const simple = (address) => /<(.*)>/.exec(address)?.[1] ?? address;

/** One row of the inbox, as searchEmailMessages gives it. */
const rowOf = (one, ETag, people) => {
  const Attachments = attaches.filter(({ EmailMessageNum }) => EmailMessageNum === one.EmailMessageNum);
  const { LName, FName, PatNum } = people.find((patient) => patient.PatNum === one.PatNum) ?? {};
  const isSigned = Attachments.some(({ DisplayedFileName }) => DisplayedFileName === "smime.p7s");
  const {
    BodyText: _text,
    CcAddress: _cc,
    BccAddress: _bcc,
    HtmlType: _kind,
    UserNum: _user,
    RawEmailIn: _raw,
    ...row
  } = one;
  return {
    PatNumSubj: null,
    BodyStart: "",
    HideIn: [],
    ...row,
    Attachments: Attachments.map(({ EmailAttachNum, DisplayedFileName }) => ({ EmailAttachNum, DisplayedFileName })),
    PatientName: PatNum ? { PatNum, LName, FName, MiddleI: "", Preferred: "" } : null,
    Signature: !isSigned ? "None" : one.FromAddress.startsWith("lab") ? "NotTrusted" : "Trusted",
    ETag,
  };
};

/** What the inbox asks for: one box of one address, and what is searched for in it. */
function searched(asked, versionOf, people) {
  const EmailAddressNums = lists.EmailAddresses.map(({ EmailAddressNum }) => EmailAddressNum);
  const EmailAddressNum = asked.EmailAddressNum ?? EmailAddressNums[0];
  const { EmailUsername } = lists.EmailAddresses.find((one) => one.EmailAddressNum === EmailAddressNum) ?? {};
  const has = (text, wanted) => !wanted || (text ?? "").toLowerCase().includes(wanted.toLowerCase());
  const fits = messages.filter((one) => {
    const isIn = received.test(one.SentOrReceived);
    const day = one.MsgDateTime.slice(0, 10);
    if (one.SentOrReceived === "Neither" || (asked.Box && isIn !== (asked.Box === "Inbox"))) return false;
    if ((isIn ? one.RecipientAddress : simple(one.FromAddress)) !== EmailUsername) return false;
    if (asked.WithoutHidden && one.HideIn?.includes("EmailInbox")) return false;
    if (asked.WithoutFailed && one.SentOrReceived === "SendFailed") return false;
    if (asked.MsgTypes && !isIn && !asked.MsgTypes.includes(one.MsgType)) return false;
    if (asked.PatNum && asked.PatNum !== one.PatNum) return false;
    if ((asked.DateStart && day < asked.DateStart) || (asked.DateEnd && day > asked.DateEnd)) return false;
    if (asked.HasAttachments && !attaches.some((file) => file.EmailMessageNum === one.EmailMessageNum)) return false;
    const addresses = [one.FromAddress, one.ToAddress, one.CcAddress, one.RecipientAddress].join(" ");
    return has(`${one.Subject} ${one.BodyText}`, asked.Text) && has(addresses, asked.Address);
  });
  fits.sort((one, other) => Date.parse(other.MsgDateTime) - Date.parse(one.MsgDateTime));
  const Items = fits.slice(0, asked.Limit ?? 100).map((one) => rowOf(one, versionOf(one), people));
  const ServerDateTime = new Date().toISOString();
  return { EmailAddressNum, EmailAddressNums, Items, HasMore: fits.length > Items.length, Covers: {}, ServerDateTime };
}

/** The same helpers as in communication.mjs. `family`: whom the patient belongs to, the guarantor first. */
export function emailAnswers({ may, refuse, tell, file, family, people }) {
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
        Items: ["Jay Trial <trial@example.com>", "lab@example.com", "jay@example.com"]
          .filter((one) => one.toLowerCase().includes(Text.toLowerCase()))
          .map((Address) => ({ Address, NumMessages: 1 })),
        HasMore: false,
        ServerDateTime: new Date().toISOString(),
      }),
    ],
    [/^POST \/api\/v1\/emailmessages\/Search$/, (_, asked) => searched(asked, versionOf, people)],
    [
      /^POST \/api\/v1\/emailmessages\/Receive$/,
      (session, { EmailAddressNum }) => {
        may(session, "EmailSend", "ChartModule");
        if (EmailAddressNum !== 1) return { EmailAddressNum, Status: "Failed", Received: 0, Error: "sign_in_needed" };
        const number = Math.max(...messages.map(({ EmailMessageNum }) => EmailMessageNum)) + 1;
        if (messages.some(({ Subject }) => Subject === "Is there a time this week?"))
          return { EmailAddressNum, Status: "Done", Received: 0 };
        const one = message(number, "Received", "2026-12-31T08:50", "Is there a time this week?", "Any day is fine.", {
          FromAddress: "Ines Demo <ines@example.com>",
          ToAddress: office,
          RecipientAddress: office,
          UserNum: null,
        });
        messages = [one, ...messages];
        changed(one, "received");
        return { EmailAddressNum, Status: "Done", Received: 1 };
      },
    ],
    [
      /^POST \/api\/v1\/emailmessages\/(\d+)\/Read$/,
      (session, { Read }, number) => {
        may(session, "EmailSend", "ChartModule");
        const one = found(number);
        const next = Read
          ? unread[one.SentOrReceived]
          : Object.keys(unread).find((state) => unread[state] === one.SentOrReceived);
        if (!next) return one;
        one.SentOrReceived = next;
        changed(one, "updated");
        return one;
      },
    ],
    [
      /^POST \/api\/v1\/emailmessages\/(\d+)\/Patient$/,
      (session, { PatNum }, number) => {
        may(session, "EmailSend");
        const one = found(number);
        one.PatNum = PatNum || null;
        changed(one, "updated");
        return one;
      },
    ],
    [
      /^GET \/api\/v1\/emailaddresses\/(\d+)\/Certificates$/,
      (session, _, number) => {
        may(session, "EmailSend", "Setup");
        const Subject = "CN=Made-up certificate";
        const one = { Thumbprint: "0".repeat(40), Subject, NotAfter: moment("2028-01-31T00:00"), Binding: "Address" };
        return { Items: Number(number) === 1 ? [{ ...one, Purpose: "Both", IsValidToday: true }] : [] };
      },
    ],
    [
      // The sender isn't trusted before somebody says so.
      /^POST \/api\/v1\/emailmessages\/(\d+)\/Decrypt$/,
      (session, { TrustSender }, number) => {
        may(session, "EmailSend");
        const one = found(number);
        const errors = [{ field: "reason", code: "untrusted_sender", message: "untrusted_sender" }];
        if (!TrustSender) throw refuse(422, "cannot_decrypt", "The message cannot be decrypted", { errors });
        Object.assign(one, { SentOrReceived: "ReceivedDirect", BodyText: "Please see this patient next week." });
        changed(one, "updated");
        return one;
      },
    ],
    [
      /^POST \/api\/v1\/emailmessages\/(\d+)\/Reprocess$/,
      (session, _, number) => {
        may(session, "EmailSend");
        const one = found(number);
        changed(one, "updated");
        return one;
      },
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
      (session, query, number, { answer }) => {
        may(session, "EmailSend", "ChartModule");
        const one = shown(found(number), answer);
        return query.get("WithRaw") === "false" ? { ...one, RawEmailIn: "" } : one;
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
      /^GET \/api\/v1\/practicefiles$/,
      (_, query) =>
        query.get("Folder") !== "EmailImages"
          ? pass
          : { Items: pictures.map((Name) => ({ Name, Size: 102, ModifiedAt: "2026-02-03T09:00:00-08:00" })) },
    ],
    [
      /^GET \/api\/v1\/practicefiles\/File$/,
      (_, query) => {
        if (query.get("Folder") !== "EmailImages") return pass;
        if (!pictures.includes(query.get("Name"))) throw refuse(404, "file_missing", "The file isn't there.");
        return file("application/octet-stream", logo);
      },
    ],
    [
      /^POST \/api\/v1\/practicefiles\/Files$/,
      (session, _, { given: { Folder, Name } }) => {
        if (Folder !== "EmailImages") return pass;
        may(session, "EmailSend", "Setup", "Billing");
        if (pictures.includes(Name)) throw refuse(409, "name_in_use", "Another file has this name.");
        pictures.push(Name);
        return { Name, Size: 102, ModifiedAt: new Date().toISOString() };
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
        if (one.DisplayedFileName === "logo.png") return file("application/octet-stream", logo);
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
