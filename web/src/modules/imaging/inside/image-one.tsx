// SPDX-License-Identifier: AGPL-3.0-or-later
// For a page of another module that has the number of an image of the patient: it shows as in Imaging, turned and cropped; a PDF by its pages.
//
//     <Inside id="image-one" PatNum={912} DocNum={4711} chosenFor={{ For: "Task", TaskNum: 502 }} />
//
// `chosenFor` decides who may see it, as in `image-picker`.
import { Empty } from "../../../ui/States";
import { type ImagePickerProps, Preview } from "../ImagePicker";
import { Query } from "../Query";

export interface ImageOneProps extends Pick<ImagePickerProps, "PatNum" | "chosenFor"> {
  DocNum: number;
}
declare module "../../../app/Inside" {
  interface InsideInputs {
    "image-one": ImageOneProps;
  }
}

export default function ImageOne({ PatNum, DocNum, chosenFor }: ImageOneProps) {
  return (
    <Query name="getImagesToChoose" inputs={{ Path: { PatNum }, Query: chosenFor }} patNum={PatNum}>
      {({ Images }) => {
        const row = Images.find((one) => one.DocNum === DocNum);
        return row ? (
          <Preview key={DocNum} row={row} PatNum={PatNum} reason={{ ...chosenFor, PatNum }} />
        ) : (
          <Empty title="Document could not be found." />
        );
      }}
    </Query>
  );
}
