// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { earlierPicture } from "./server";

export type Earlier = { is: "none" | "coming" | "failed" } | { is: "there"; picture: HTMLImageElement };

/** The earlier picture, opened. It is given back to the browser as soon as another one comes or the page goes. */
export function useEarlier(docNum: number | null, patNum: number): Earlier {
  const [now, setNow] = useState<{ of: number | null; earlier: Earlier }>({ of: null, earlier: { is: "none" } });
  useEffect(() => {
    if (docNum === null) return;
    const ending = new AbortController();
    let address = "";
    const open = async () => {
      address = URL.createObjectURL(await earlierPicture(docNum, patNum, ending.signal));
      const picture = new Image();
      picture.src = address;
      await picture.decode();
      return picture;
    };
    open().then(
      (picture) => !ending.signal.aborted && setNow({ of: docNum, earlier: { is: "there", picture } }),
      () => !ending.signal.aborted && setNow({ of: docNum, earlier: { is: "failed" } }),
    );
    return () => {
      ending.abort();
      if (address) URL.revokeObjectURL(address);
    };
  }, [docNum, patNum]);
  if (docNum === null) return { is: "none" };
  return now.of === docNum ? now.earlier : { is: "coming" };
}
