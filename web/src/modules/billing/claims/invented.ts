// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only: claims, deliveries and messages with invented names and numbers.
import type { Schemas } from "../../../api/types";
import type { Delivery, Hold, Mailing, Part } from "./held";
import type { Sent } from "./history";
import type { Check, Claim } from "./waiting";

export const claim = (ClaimNum: number, more: Partial<Claim> = {}): Claim => ({
  ClaimNum,
  PatNum: 912,
  PatName: "Demo, Ines",
  ClaimStatus: "W",
  DateService: "2026-12-28",
  CarrierName: "Sample Insurance",
  CarrierNum: 41,
  ClinicNum: null,
  ProvTreat: 7,
  MedType: "Dental",
  ClearinghouseNum: 1,
  NoSendElect: "SendElect",
  Ordinal: 1,
  CanSendElect: true,
  ProcCodes: ["EX001"],
  CustomTracking: null,
  HasIcd9: false,
  UnconfirmedSend: null,
  LegacySend: null,
  SecDateTEdit: "2026-12-28T09:00:00-08:00",
  ...more,
});

export const check = (ClaimNum: number, more: Partial<Check> = {}): Check => ({
  ClaimNum,
  CanSend: true,
  MissingData: [],
  Warnings: [],
  Findings: [],
  ...more,
});

export const openSend = (State: Schemas["LegacySendState"]): Schemas["ClaimLegacySend"] => ({
  LegacySendNum: 3,
  State,
  DateTimeBegun: "2027-01-04T09:05:00-08:00",
  DateTimeExpected: "2027-01-04T09:15:00-08:00",
  UserNum: 5,
  UserName: "K. Pattern",
  ComputerName: "DESK-EXAMPLE",
  IsResend: false,
});

export const part = (more: Partial<Part> = {}): Part => ({
  PartNum: 1,
  Channel: "Electronic",
  Contents: ["Claim"],
  State: "Failed",
  MayBeWithPayer: false,
  ...more,
});

export const delivery = (DeliveryNum: number, more: Partial<Delivery> = {}): Delivery => ({
  DeliveryNum,
  BatchNum: 1,
  ClaimIdentifier: `912/${DeliveryNum}`,
  ClaimNum: DeliveryNum,
  PatNum: 912,
  State: "Held",
  Parts: [part({ State: "Held" })],
  DateTimeCreated: "2027-01-04T08:00:00-08:00",
  ...more,
});

export const mailing = (MailingNum: number, more: Partial<Mailing> = {}): Mailing => ({
  MailingNum,
  DeliveryNum: MailingNum,
  ClaimNum: MailingNum,
  Address: { Name: "Paper Plan Ltd.", Address: "1 Example St", City: "Sampleton", State: "WA", Zip: "00000" },
  Contents: ["ClaimForm", "Images", "Label"],
  Pages: 4,
  State: "Waiting",
  DateTimeCreated: "2027-01-03T08:00:00-08:00",
  ...more,
});

export const hold = (ClaimNum: number, more: Partial<Hold> = {}): Hold => ({
  ClaimNum,
  PatNum: 912,
  Hold: {
    HoldNum: ClaimNum,
    State: "Waiting",
    Group: "Crown",
    PrepDate: "2026-12-21",
    ProcNums: [1],
    SeatCodes: ["EX002"],
    DateTimeCreated: "2026-12-21T08:00:00-08:00",
  },
  ...more,
});

export const sent = (EtransNum: number, more: Partial<Sent> = {}): Sent => ({
  EtransNum,
  DateTimeTrans: "2027-01-04T08:00:00-08:00",
  Etype: "ClaimSent",
  PatNum: 912,
  PatName: "Demo, Ines",
  CarrierName: "Sample Insurance",
  Clearinghouse: "Sample Clearinghouse",
  ClaimNum: EtransNum,
  AckCode: "",
  Note: "",
  UserNum: 5,
  OfficeSequenceNumber: 0,
  CarrierTransCounter: 0,
  TranSetId835: "",
  EtransMessageTextNum: null,
  ...more,
});
