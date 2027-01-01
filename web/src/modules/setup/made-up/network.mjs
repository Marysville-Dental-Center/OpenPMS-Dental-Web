// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up scanners and printers in the network, and what the web server says of them.
const mark = (pair) => Array(32).fill(pair).join(":");

export const devices = {
  Scanners: [
    {
      Id: "front",
      Name: "Front desk",
      Address: "https://scanner.example.com",
      CertificateMark: mark("0A"),
      FirstFor: ["FRONT-1"],
      // As a later version may add it.
      Tray: 2,
    },
    { Id: "back", Name: "Back office", Address: "http://192.168.1.21", CertificateMark: null },
  ],
  Printers: [{ Id: "labels", Name: "Labels, front desk", Queue: "Labels" }],
};

export const makeNetwork = ({ refuse }) => ({
  "POST /app/scanners/test": (_user, { Address }) => {
    if (Address.includes("nobody")) throw refuse(502, "scanner_unreachable", "The scanner doesn't answer.");
    const all = ["BlackAndWhite", "Gray", "Color"].map((Color) => ({ Color, Resolutions: [200, 300, 600] }));
    return {
      CertificateMark: /^https/i.test(Address) ? mark("0B") : null,
      Sources: [
        { Source: "Glass", IsBothSides: false, Colors: all },
        { Source: "Feeder", IsBothSides: true, Colors: all.slice(0, 2) },
      ],
    };
  },
  "GET /app/printers/queues": () => ({
    Queues: [
      { Queue: "Labels", About: "Label printer", Place: "Front desk", Is: "Ready", Reason: null },
      { Queue: "Letter.2", About: "", Place: "Back office", Is: "Stopped", Reason: "PaperEmpty" },
    ],
  }),
});
