// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClient } from "@tanstack/react-query";
import { expect, test } from "vitest";
import { deleteQuestion, forgetImages, type Whole } from "./whole";

const answer = (data: unknown) => ({ data, etag: '"1"', notModified: false, asOf: null });
const document = (DocNum: number) => ({ Document: { DocNum, PatNum: 912 }, ETag: `"${DocNum}"`, Pair: null });
const list = (patNum: number) => ["getImagesModule", { Path: { PatNum: patNum }, Query: { Parts: ["List"] } }];

test("nothing of a moved image stays in memory: not what was read, no picture, no row, and no mount that held it", () => {
  const memory = new QueryClient();
  const put = (key: unknown[], data: unknown) => memory.setQueryData(key, data);
  const view = (docNum: number) => ["getDocumentView", { Path: { DocNum: docNum } }];
  const mount = (mountNum: number) => ["getMountView", { Path: { MountNum: mountNum } }];
  for (const docNum of [1, 2]) {
    put(view(docNum), answer(document(docNum)));
    put(["full picture", docNum, '"1" null'], { is: "gray" });
  }
  put(mount(7), answer({ Documents: [document(1)] }));
  put(mount(8), answer({ Documents: [document(2)] }));
  put(list(912), answer({ PatNum: 912, Images: [{ DocNum: 1 }, { DocNum: 2 }, { MountNum: 7 }], Chosen: {} }));
  forgetImages(memory, 912, [1], null);
  const kept = memory
    .getQueryCache()
    .getAll()
    .map(({ queryKey }) => queryKey.slice(0, 2));
  expect(kept).toEqual([view(2), ["full picture", 2], mount(8), list(912)]);
  expect(memory.getQueryData(list(912))).toMatchObject({
    etag: null,
    data: { PatNum: 912, Images: [{ DocNum: 2 }, { MountNum: 7 }] },
  });
  expect(JSON.stringify(memory.getQueryData(list(912)))).not.toContain("Chosen");
  forgetImages(memory, 912, [2], 8);
  expect(memory.getQueryCache().getAll()).toHaveLength(1);
});

test("the question names what goes, and what goes along unseen", () => {
  const row = { MountNum: 7, DocCategory: 1, Description: "Series", DateCreated: "2026-05-14T09:10:00-07:00" };
  const pair = { DocNum: 9, Is: "Original", IsGone: false };
  const view = { Mount: {}, Documents: [document(1), { ...document(2), Pair: pair }] };
  expect(deleteQuestion({ is: "mount", row, view } as unknown as Whole)).toEqual({
    title: "Delete the entire mount and all images?",
    text: '"Series" of 05/14/2026 with its 2 images and 1 other image of their pairs will be gone for good.',
  });
  const one = {
    DocNum: 2,
    DocCategory: 1,
    Description: "",
    DateCreated: null,
    FileName: "a.dcm",
    ImgType: "Radiograph",
  };
  const signed = { ...document(2), Pair: pair, Document: { DocNum: 2, Signature: "x" } };
  expect(deleteQuestion({ is: "image", row: one, view: signed } as unknown as Whole)).toEqual({
    title: "Permanently delete this image?",
    text: "X-ray with its 16-bit original will be gone for good. It is signed.",
  });
});
