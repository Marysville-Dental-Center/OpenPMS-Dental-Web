// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up HL7 definitions and messages. The server behind them exchanges the messages itself, as the one after the next version does.

const field = (OrdinalPos, FieldName, DataType, more = {}) => ({
  OrdinalPos,
  FieldName,
  FixedText: "",
  DataType,
  TableId: "",
  ...more,
});
const segment = (SegmentName, ItemOrder, Fields, more = {}) => ({
  SegmentName,
  ItemOrder,
  CanRepeat: false,
  IsOptional: false,
  ...more,
  Fields,
});
const header = segment("MSH", 0, [field(8, "messageType", "MSG"), field(9, "messageControlId", "ST")]);
const message = (MessageType, MessageStructure, InOrOut, ItemOrder, Segments) => ({
  MessageType,
  MessageStructure,
  InOrOut,
  ItemOrder,
  Segments: [header, ...Segments],
});
const head = {
  ModeTx: "File",
  FieldSeparator: "|",
  ComponentSeparator: "^",
  SubcomponentSeparator: "&",
  RepetitionSeparator: "~",
  EscapeCharacter: "\\",
  ShowDemographics: "Show",
  ShowAppts: true,
  ShowAccount: true,
  IsQuadAsToothNum: false,
  HasLongDCodes: false,
  IsProcApptEnforced: false,
};
const patient = segment("PID", 1, [
  field(2, "pat.PatNum", "CX"),
  field(5, "pat.nameLFM", "XPN"),
  field(7, "pat.birthdateTime", "DTM"),
]);
const charge = segment("FT1", 2, [field(6, "", "IS", { FixedText: "CG" }), field(22, "proc.ProcFee", "CP")], {
  CanRepeat: true,
  IsOptional: true,
});

const builtIn = {
  Definitions: [
    {
      ...head,
      InternalType: "HL7v2_6",
      Description: "HL7 version 2.6",
      Messages: [
        message("ADT", "ADT_A01", "Incoming", 0, [patient]),
        message("DFT", "DFT_P03", "Outgoing", 1, [patient, charge]),
      ],
    },
    {
      ...head,
      InternalType: "eCWTight",
      Description: "eCW Tight",
      ShowDemographics: "Hide",
      ShowAppts: false,
      Messages: [message("ADT", "ADT_A01", "Incoming", 0, [patient])],
    },
    {
      ...head,
      InternalType: "MedLabv2_3",
      Description: "MedLab HL7 v2.3",
      ModeTx: "Sftp",
      Messages: [message("ORU", "ORU_R01", "Incoming", 0, [segment("PID", 1, [field(2, "patientIds", "CX")])])],
    },
  ],
  Fields: [
    { Name: "messageControlId", DataType: "ST", TableId: "" },
    { Name: "messageType", DataType: "MSG", TableId: "" },
    { Name: "pat.birthdateTime", DataType: "DTM", TableId: "" },
    { Name: "pat.Gender", DataType: "IS", TableId: "0001" },
    { Name: "pat.nameLFM", DataType: "XPN", TableId: "" },
    { Name: "pat.PatNum", DataType: "CX", TableId: "" },
    { Name: "patientIds", DataType: "CX", TableId: "" },
    { Name: "proc.ProcFee", DataType: "CP", TableId: "" },
    { Name: "separators^~\\&", DataType: "ST", TableId: "" },
  ],
};

const text = (...lines) => lines.join("\r");

export function makeHl7({ lists, refuse, check, touch }) {
  let next = 9950;
  const numbered = (rows, key, below, deeper) =>
    (rows ?? []).map((row) => {
      if (!row[key]) next += 1;
      return { ...row, [key]: row[key] || next, ...(below && { [below]: deeper(row[below]) }) };
    });
  const fields = (rows) => numbered(rows, "HL7DefFieldNum");
  const segments = (rows) => numbered(rows, "HL7DefSegmentNum", "Fields", fields);
  const messages = (rows) => numbered(rows, "HL7DefMessageNum", "Segments", segments);
  lists.HL7Defs = [
    {
      ...head,
      HL7DefNum: 9901,
      Description: "Clinic system",
      IsInternal: false,
      InternalType: "HL7v2_6",
      // Patients can be added here too, or Family would hold that back on every page.
      ShowDemographics: "ChangeAndAdd",
      IsEnabled: true,
      ModeTx: "TcpIp",
      IncomingFolder: "",
      OutgoingFolder: "",
      IncomingPort: "5845",
      OutgoingIpPort: "192.0.2.23:5846",
      AllowedAddresses: ["192.0.2.23"],
      SftpInSocket: "",
      SftpUsername: "",
      LabResultImageCat: null,
      Note: "",
      Messages: messages(builtIn.Definitions[0].Messages),
      Exchange: { IsRunning: true, DateTLastContact: "2027-01-12T11:40:00-08:00", Problem: null, ProblemText: null },
    },
  ];
  lists.HL7Msgs = [
    {
      HL7MsgNum: 9931,
      HL7Status: "InProcessed",
      MsgText: text("MSH|^~\\&|CLINIC||Open PMS|||||ADT^A04|71", "PID|||901||Demo^Ines||20190113|F"),
      AptNum: null,
      DateTStamp: "2027-01-12T09:12:00-08:00",
      PatNum: 901,
      Note: "",
    },
    {
      HL7MsgNum: 9932,
      HL7Status: "OutFailed",
      MsgText: text("MSH|^~\\&|Open PMS||CLINIC|||||DFT^P03|72", "PID|||902||Model^Carla"),
      AptNum: 7001,
      DateTStamp: "2027-01-12T10:30:00-08:00",
      PatNum: 902,
      Note: "The other side was away.",
    },
  ];
  const find = (name, key, number) => {
    const row = lists[name].find((one) => one[key] === number);
    if (!row) throw refuse(404, "not_found", "There is no such row");
    return row;
  };
  const answered = ({ SftpPassword, ...row }) => ({ ...row, SftpPasswordIsSet: Boolean(SftpPassword) });
  const isLab = ({ InternalType }) => InternalType === "MedLabv2_3";
  const save = (_user, given, _number, ifMatch) => {
    const other = lists.HL7Defs.find(
      (one) => one.IsEnabled && one.HL7DefNum !== given.HL7DefNum && isLab(one) === isLab(given),
    );
    if (given.IsEnabled && other)
      throw refuse(409, "other_enabled", "Another definition is enabled", { detail: `HL7DefNum ${other.HL7DefNum}` });
    let row = given.HL7DefNum ? find("HL7Defs", "HL7DefNum", given.HL7DefNum) : undefined;
    if (row) check(`hl7defs ${row.HL7DefNum}`, ifMatch);
    if (given.IsInternal && !given.IsEnabled) {
      lists.HL7Defs.splice(lists.HL7Defs.indexOf(row), 1);
      return { ...answered(given), HL7DefNum: 0 };
    }
    if (!row) {
      next += 1;
      row = { HL7DefNum: next };
      lists.HL7Defs.push(row);
    }
    const { Messages, ...fieldsOfIt } = given;
    Object.assign(row, fieldsOfIt, { HL7DefNum: row.HL7DefNum }, !given.IsInternal && { Messages: messages(Messages) });
    touch(`hl7defs ${row.HL7DefNum}`);
    lists.lastHl7Saved = `hl7defs ${row.HL7DefNum}`;
    return answered(row);
  };
  return {
    "GET /app/hl7/definitions": () => builtIn,
    "GET /api/v1/hl7defs": () => ({
      Items: lists.HL7Defs.map(({ Messages: _, Exchange: _exchange, SftpPassword: _password, ...row }) => row),
      Next: null,
    }),
    "GET /api/v1/hl7defs/{}/Whole": (_user, _given, number) => answered(find("HL7Defs", "HL7DefNum", number)),
    "POST /api/v1/hl7defs/Save": save,
    "DELETE /api/v1/hl7defs/{}": (_user, _given, number, ifMatch) => {
      const row = find("HL7Defs", "HL7DefNum", number);
      check(`hl7defs ${number}`, ifMatch);
      lists.HL7Defs.splice(lists.HL7Defs.indexOf(row), 1);
    },
    "POST /api/v1/preferences/UpdateProgramSettings": (_user, { Items }) => {
      for (const { SettingKey, SettingValue, ValueOld } of Items) {
        const row = lists.ForkSettings.find((one) => one.SettingKey === SettingKey);
        if ((row?.SettingValue ?? null) !== (ValueOld ?? null))
          throw refuse(409, "changed_elsewhere", "It was changed");
        if (row) row.SettingValue = SettingValue;
        else lists.ForkSettings.push({ ForkSettingNum: 9990, SettingKey, SettingValue });
      }
      return { Changed: Items.map((one) => one.SettingKey) };
    },
    "GET /api/v1/hl7msgs": (_user, given, _number, _ifMatch, query = given) => ({
      Items: lists.HL7Msgs.filter(
        (one) =>
          (!query.HL7Status || one.HL7Status === query.HL7Status) &&
          (!query.PatNum || one.PatNum === Number(query.PatNum)) &&
          (!query.DateStart || one.DateTStamp.slice(0, 10) >= query.DateStart) &&
          (!query.DateEnd || one.DateTStamp.slice(0, 10) <= query.DateEnd),
      ),
      Next: null,
    }),
    "GET /api/v1/hl7msgs/{}": (_user, _given, number) => ({ ...find("HL7Msgs", "HL7MsgNum", number) }),
    "PUT /api/v1/hl7msgs/{}/Note": (_user, { Note }, number, ifMatch) => {
      check(`hl7msgs ${number}`, ifMatch);
      const row = find("HL7Msgs", "HL7MsgNum", number);
      row.Note = Note;
      touch(`hl7msgs ${number}`);
      return { ...row };
    },
  };
}
