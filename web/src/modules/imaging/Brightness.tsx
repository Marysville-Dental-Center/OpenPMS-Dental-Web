// SPDX-License-Identifier: AGPL-3.0-or-later
// Brightness and contrast where one looks at an image beside the list, or in a slot of a mount: the slider in the toolbar of the Windows app
// (ControlImages.cs, windowingSlider_Scroll). All else that changes a look is in Enhance.
import type { Schemas } from "../../api/types";
import { blockedText } from "../../ui/Button";
import { brightnessWords, SLIDERS } from "./changes/look";
import type { useChanges } from "./changes/useChanges";
import { PillPanel } from "./PillPanel";
import styles from "./PillPanel.module.css";
import { Slider } from "./Slider";
import { type Looking, useLook } from "./useEnhance";

export function Brightness({ looking, note }: { looking: Looking; note?: string }) {
  const { levels, chooseLevels, blocked } = looking;
  return (
    <PillPanel name="Brightness" why={blockedText(blocked)}>
      {() => (
        <div className={styles.sliders}>
          <Slider
            name="Brightness"
            {...SLIDERS.brightness}
            isFixed={false}
            value={levels.brightness}
            text={brightnessWords(levels.brightness)}
            onValue={(brightness, isSettled) => chooseLevels({ brightness }, isSettled)}
          />
          <Slider
            name="Contrast"
            {...SLIDERS.contrast}
            isFixed={false}
            value={levels.contrast}
            text={String(levels.contrast)}
            onValue={(contrast, isSettled) => chooseLevels({ contrast }, isSettled)}
          />
          {note && <p>{note}</p>}
        </div>
      )}
    </PillPanel>
  );
}

/** Of the image in the chosen slot. It gets a `key` for each image. */
export function BrightnessOfSlot({
  shown,
  changes,
}: {
  shown: Schemas["DocumentShown"];
  changes: ReturnType<typeof useChanges>;
}) {
  return <Brightness looking={useLook(shown, changes)} note="The slot shows it when the slider is let go." />;
}
