// SPDX-License-Identifier: AGPL-3.0-or-later
// The files of a claim: which can go, how they are called, and that a save sends the whole list or none.
import { expect, test } from "vitest";
import { type Attached, attachedOf, attachmentsBody, kindOf, nameFor, uploadForm } from "./attachments";
import { dataOf } from "./testing";

const Attachments = [
  {
    ClaimAttachNum: 5,
    DisplayedFileName: "x-ray.jpg",
    ActualFileName: "a.jpg",
    ImageReferenceId: 9,
    ImgType: "Radiograph" as const,
  },
];
const data = dataOf({ claim: { Radiographs: 1, Narrative: "Cracked" }, Attachments });
const stored = attachedOf(data);
const added: Attached = {
  key: "n",
  name: "eob.pdf",
  ActualFileName: "b.pdf",
  ImageReferenceId: 0,
  ImgType: "File",
  file: new File(["%PDF-"], "eob.pdf"),
};

test("a file is what it begins with, not what it is called", async () => {
  const of = (...bytes: number[]) => kindOf(new Blob([new Uint8Array(bytes)]));
  expect(await of(0xff, 0xd8, 0xff, 0xe0)).toBe("image/jpeg");
  expect(await kindOf(new Blob(["%PDF-1.7"]))).toBe("pdf");
  expect(await kindOf(new Blob(["<html>"]))).toBe(null);
  expect([nameFor("tooth.jpeg", "image/jpeg"), nameFor("tooth.bmp", "image/png"), nameFor("", "pdf")]).toEqual([
    "tooth.jpeg",
    "tooth.png",
    "image.pdf",
  ]);
});

test("nothing is sent when nothing is different", () => {
  expect(attachmentsBody(data, stored, "Cracked")).toBeUndefined();
  expect(attachmentsBody(data, stored, "Cracked at the back")).toEqual({ Claim: { Narrative: "Cracked at the back" } });
});

test("the list goes whole, with what was there, and what is added counts as enclosed", () => {
  const kept = { DisplayedFileName: "x-ray.jpg", ActualFileName: "a.jpg", ImageReferenceId: 9, ImgType: "Radiograph" };
  expect(attachmentsBody(data, [...stored, added], "Cracked")).toEqual({
    Claim: { Radiographs: 2 },
    Attachments: [
      kept,
      { DisplayedFileName: "eob.pdf", ActualFileName: "b.pdf", ImageReferenceId: 0, ImgType: "File" },
    ],
  });
  expect(attachmentsBody(data, [], "Cracked")).toEqual({ Claim: {}, Attachments: [] });
});

test("a file goes with its claim, its name and what it has to be", async () => {
  const form = await uploadForm(14, added.file as File);
  const attach = JSON.parse(await (form.get("Attach") as Blob).text());
  expect(attach).toMatchObject({
    ClaimNum: 14,
    DisplayedFileName: "eob.pdf",
    Sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
  });
});
