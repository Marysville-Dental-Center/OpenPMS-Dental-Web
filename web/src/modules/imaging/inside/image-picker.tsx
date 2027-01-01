// SPDX-License-Identifier: AGPL-3.0-or-later
// For a form of another module in which somebody chooses one image or mount of a patient. It stands within that form, so nothing typed there is lost:
//
//     <Inside id="image-picker" PatNum={912} chosenFor={{ For: "Task", TaskNum: 502 }}
//       whyNot={(row) => (row.MountNum ? "A mount can't be attached to a task." : undefined)}
//       onPick={({ DocNum }, row) => ...} onCancel={() => ...} />
import { ImagePicker, type ImagePickerProps } from "../ImagePicker";

declare module "../../../app/Inside" {
  interface InsideInputs {
    "image-picker": ImagePickerProps;
  }
}

export default ImagePicker;
