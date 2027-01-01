// SPDX-License-Identifier: AGPL-3.0-or-later
// A picture of the practice's that a layout names: as an address as long as it shows, with its own size.
import { useEffect, useState } from "react";
import { useFile } from "../../../../app/files";

/** It comes with the Windows app, and no store has it. */
const ofProgram = "Patient Info.gif";

export interface Shown {
  address: string;
  width: number;
  height: number;
}

export function usePicture(Name: string): { shown: Shown | null; isMissing: boolean } {
  const isStored = Name !== "" && Name !== ofProgram;
  const { file, error } = useFile("getPracticeFile", isStored ? { Query: { Folder: "SheetImages", Name } } : null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [isOdd, setOdd] = useState(false);
  useEffect(() => {
    setShown(null);
    setOdd(false);
    if (!file) return;
    let isHere = true;
    const address = URL.createObjectURL(file);
    createImageBitmap(file).then(
      ({ width, height }) => isHere && setShown({ address, width, height }),
      () => isHere && setOdd(true),
    );
    return () => {
      isHere = false;
      URL.revokeObjectURL(address);
    };
  }, [file]);
  return { shown, isMissing: !isStored || error !== null || isOdd };
}
