// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs beside the page in the browser's own sound thread, and hands on what the microphone gives. It keeps nothing.
registerProcessor(
  "take-sound",
  class extends AudioWorkletProcessor {
    process([input]) {
      const [samples] = input;
      if (samples) this.port.postMessage(samples.slice());
      return true;
    }
  },
);
