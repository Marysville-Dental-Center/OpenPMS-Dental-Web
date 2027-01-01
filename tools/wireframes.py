#!/usr/bin/env python3
"""Draws the wireframes of docs/ui.md as SVG files into docs/images/.

Run: python3 tools/wireframes.py
All names, numbers and amounts are invented.
"""
from html import escape
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "docs" / "images"
INK, SOFT, LINE, PAPER, BAR, ACCENT = "#1f2937", "#6b7280", "#cbd5e1", "#ffffff", "#f1f5f9", "#1d4ed8"


class Sheet:
    def __init__(self, width, height, title):
        self.w, self.h, self.title, self.parts = width, height, title, []
        self.box(0, 0, width, height, PAPER, LINE)

    def box(self, x, y, w, h, fill=PAPER, line=LINE, r=4, dash=False):
        extra = ' stroke-dasharray="5 4"' if dash else ""
        self.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{line}"{extra}/>')

    def text(self, x, y, words, size=13, color=INK, bold=False, anchor="start"):
        weight = ' font-weight="600"' if bold else ""
        self.parts.append(f'<text x="{x}" y="{y}" xml:space="preserve" font-size="{size}" fill="{color}"{weight} text-anchor="{anchor}">{escape(words)}</text>')

    def line(self, x1, y1, x2, y2, color=LINE):
        self.parts.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}"/>')

    def button(self, x, y, w, words, main=False):
        self.box(x, y, w, 26, ACCENT if main else PAPER, ACCENT if main else "#94a3b8")
        self.text(x + w / 2, y + 17, words, 12, "#ffffff" if main else INK, main, "middle")

    def frame(self, module, patient="Sample, Anna  ·  41  ·  #912", follows="Follows"):
        self.box(0, 0, self.w, 44, BAR, LINE, 0)
        self.box(12, 9, 300, 26)
        self.text(22, 27, patient, 13, INK, True)
        self.text(304, 27, follows, 11, SOFT, anchor="end")
        self.button(320, 9, 104, "Select Patient")
        self.box(440, 9, 250, 26)
        self.text(450, 27, "Patients, pages, settings", 12, SOFT)
        self.text(682, 27, "Ctrl+K", 11, SOFT, anchor="end")
        for i, word in enumerate(["Setup", "Lists", "Reports", "Tools", "Help"]):
            self.text(716 + i * 58, 27, word, 12)
        self.text(self.w - 14, 27, "Tasks 3   Alerts 1   Jordan", 12, INK, anchor="end")
        self.box(0, 44, 104, self.h - 44, BAR, LINE, 0)
        for i, word in enumerate(["Appointments", "Family", "Account", "Treatment Plan", "Chart", "Imaging", "Manage"]):
            y = 56 + i * 40
            if word == module:
                self.box(6, y, 92, 32, "#dbeafe", "#93c5fd")
            self.text(52, y + 20, word, 11, INK, word == module, "middle")

    def save(self, name):
        OUT.mkdir(parents=True, exist_ok=True)
        body = "\n".join(self.parts)
        (OUT / name).write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" width="{self.w}" height="{self.h}" '
            f'font-family="Segoe UI, Arial, sans-serif" role="img">\n<title>{escape(self.title)}</title>\n{body}\n</svg>\n',
            encoding="utf-8")


def book(s, x, y, columns, width, rows, height=30, first=8):
    """The grid of an appointment book: hours at the left, one column for each operatory."""
    for i, name in enumerate(columns):
        s.box(x + 44 + i * width, y, width, 24, BAR, LINE, 0)
        s.text(x + 44 + i * width + width / 2, y + 16, name, 12, INK, True, "middle")
        s.box(x + 44 + i * width, y + 24, width, rows * height, PAPER, LINE, 0)
    for r in range(rows):
        if r % 2 == 0:
            s.text(x + 38, y + 24 + r * height + 13, f"{(first + r // 2 - 1) % 12 + 1}:00", 11, SOFT, anchor="end")
        s.line(x + 44, y + 24 + r * height, x + 44 + len(columns) * width, y + 24 + r * height, "#e2e8f0")


def visit(s, x, y, width, column, start, length, color, lines, height=30, dash=False, line="#64748b"):
    top = y + 24 + start * height
    s.box(x + 47 + column * width, top + 2, width - 6, length * height - 4, color, line, 4, dash)
    for i, words in enumerate(lines):
        s.text(x + 54 + column * width, top + 18 + i * 15, words, 11, INK, i == 0)


def appointments():
    s = Sheet(1280, 640, "Wireframe: the appointment book with the panel of one appointment")
    s.frame("Appointments")
    for x, w, word in [(116, 26, "<"), (146, 56, "Today"), (206, 26, ">"), (250, 44, "Day"), (298, 50, "Week")]:
        s.button(x, 54, w, word)
    s.text(366, 72, "Tuesday, January 12, 2027", 15, INK, True)
    s.button(584, 54, 116, "View: Front (F1)")
    s.button(708, 54, 92, "Find a time")
    s.button(808, 54, 60, "Print")
    book(s, 108, 92, ["Op 1  Dr. Gray", "Op 2  Dr. Gray", "Hyg 1  Riley", "Hyg 2  Sam"], 180, 16)
    visit(s, 108, 92, 180, 0, 0, 3, "#fde68a", ["Sample, Anna", "Crown prep #3", "Here 7:52", "Production 1,240"], line=ACCENT)
    visit(s, 108, 92, 180, 0, 4, 2, "#bbf7d0", ["Example, Ben", "Filling #14 MO"])
    visit(s, 108, 92, 180, 1, 1, 2, "#bfdbfe", ["Test, Carla", "Exam, new patient"])
    visit(s, 108, 92, 180, 1, 5, 4, "#bbf7d0", ["Muster, Dan", "Root canal #30", "Confirmed"])
    visit(s, 108, 92, 180, 2, 0, 2, "#bbf7d0", ["Demo, Eva", "Cleaning"])
    visit(s, 108, 92, 180, 2, 2, 2, "#e9d5ff", ["Trial, Finn", "Perio maintenance"])
    visit(s, 108, 92, 180, 3, 1, 2, "#bbf7d0", ["Model, Gina", "Cleaning, child"])
    visit(s, 108, 92, 180, 3, 8, 2, "#e5e7eb", ["Lunch", "Blockout"], dash=True)
    x = 884
    s.box(x, 44, 396, 596, PAPER, "#94a3b8", 0)
    s.text(x + 16, 72, "Sample, Anna", 16, INK, True)
    s.text(x + 16, 92, "8:00 to 9:30, Op 1, Dr. Gray", 12, SOFT)
    s.text(x + 380, 72, "Open as page    x", 12, ACCENT, anchor="end")
    for i, word in enumerate(["Confirmed", "Arrived", "In chair", "Checked out"]):
        s.button(x + 16 + i * 92, 106, 86, word, word == "Arrived")
    y = 152
    for head, rows in [
        ("Needs attention", ["Medical history is 14 months old     Send form", "Balance 86.00 from November     Payment"]),
        ("Procedures", ["#3  Crown prep     1,240.00", "Add from treatment plan (2 planned)"]),
        ("Insurance", ["Checked today, 1,100.00 left this year"]),
        ("Lab", ["Crown from the laboratory, due January 20"]),
        ("Note", ["Prefers mornings. Bring the shade guide."]),
    ]:
        s.text(x + 16, y, head, 13, INK, True)
        for i, words in enumerate(rows):
            s.text(x + 16, y + 20 + i * 19, words, 12, INK if head != "Needs attention" else "#b45309")
        y += 44 + len(rows) * 19
        s.line(x + 16, y - 20, x + 380, y - 20)
    s.text(x + 16, 560, "Go to:  Chart   Account   Family   Images", 12, ACCENT)
    s.button(x + 16, 594, 80, "Break")
    s.button(x + 104, 594, 92, "Pinboard (P)")
    s.button(x + 306, 594, 74, "Save", True)
    s.save("wire-appointments.svg")


def claim():
    s = Sheet(1280, 620, "Wireframe: a claim as one page with sections")
    s.frame("Account")
    s.text(120, 72, "Account  /  Claim 4471", 12, ACCENT)
    s.text(120, 100, "Claim 4471, primary, January 12, 2027", 18, INK, True)
    s.text(120, 120, "Example Dental Plan   ·   1,240.00   ·   Not sent", 12, SOFT)
    s.button(1016, 76, 76, "Preview")
    s.button(1100, 76, 76, "Print")
    s.button(1184, 76, 80, "Send", True)
    s.box(120, 134, 1144, 34, "#fef3c7", "#f59e0b")
    s.text(132, 156, "1 thing is missing before this can go: the date of the previous crown on #3.   Go to the field", 13, "#92400e")
    for i, (word, mark) in enumerate([("Overview", ""), ("Procedures", "1"), ("Payments", "0"), ("Attachments", "2"), ("Providers", ""),
                                      ("Status history", "3"), ("Forms and notes", "")]):
        y = 184 + i * 34
        if i == 1:
            s.box(120, y, 160, 30, "#dbeafe", "#93c5fd")
        s.text(132, y + 20, word, 13, INK, i == 1)
        s.text(270, y + 20, mark, 12, SOFT, anchor="end")
    s.text(132, 452, "In the Windows app:", 11, SOFT)
    s.text(132, 468, "Edit Claim and the", 11, SOFT)
    s.text(132, 484, "windows behind it", 11, SOFT)
    s.box(296, 184, 968, 190)
    s.text(312, 208, "Procedures", 15, INK, True)
    heads = [("Date", 312), ("Tooth", 400), ("Procedure", 460), ("Fee", 760), ("Estimate", 850), ("Write-off", 940), ("Paid", 1030), ("Patient", 1110)]
    for word, x in heads:
        s.text(x, 234, word, 12, SOFT)
    s.line(312, 242, 1248, 242)
    for word, x in zip(["1/12/2027", "3", "Crown, porcelain", "1,240.00", "620.00", "140.00", "", "480.00"], [h[1] for h in heads]):
        s.text(x, 264, word, 13)
    s.box(312, 276, 936, 84, "#f8fafc", LINE)
    s.text(324, 296, "Opened in place: estimate and overrides", 12, INK, True)
    s.text(324, 318, "Covered 50 %     Deductible 0.00     Override  [          ]     Previous crown  [  date missing  ]", 12)
    s.text(324, 342, "Initial placement  ( )     Replacement  (x)", 12)
    s.box(296, 388, 476, 212)
    s.text(312, 412, "Attachments", 15, INK, True)
    for i, word in enumerate(["X-ray #3, 1/5/2027", "Photo, 1/12/2027"]):
        s.box(312 + i * 150, 426, 138, 96, "#e2e8f0")
        s.text(381 + i * 150, 542, word, 11, INK, False, "middle")
    s.box(612, 426, 138, 96, PAPER, "#94a3b8", 4, True)
    s.text(681, 478, "Drop or paste", 12, SOFT, False, "middle")
    s.box(788, 388, 476, 212)
    s.text(804, 412, "Status history", 15, INK, True)
    for i, word in enumerate(["1/12  2:10 PM   Made from the account", "1/12  2:10 PM   Checked: 1 thing missing", "Waiting to be sent"]):
        s.text(804, 438 + i * 22, word, 12)
    s.text(804, 540, "See also:  Account   Insurance plan   Patient's insurance", 12, ACCENT)
    s.save("wire-claim.svg")


def plan():
    s = Sheet(1280, 560, "Wireframe: scheduling from a treatment plan, with the appointment book beside it")
    s.frame("Treatment Plan")
    s.text(120, 74, "Treatment Plan: Active", 16, INK, True)
    s.button(470, 56, 96, "Schedule (2)", True)
    rows = [("x", "3", "Crown, porcelain", "1,240.00"), ("x", "3", "Core buildup", "290.00"), (" ", "14", "Filling, 2 surfaces", "210.00"),
            (" ", "19", "Filling, 1 surface", "160.00"), (" ", "", "Night guard", "480.00")]
    for i, (mark, tooth, words, fee) in enumerate(rows):
        y = 108 + i * 32
        if mark == "x":
            s.box(116, y - 4, 454, 30, "#dbeafe", "#93c5fd")
        s.box(126, y + 3, 15, 15)
        if mark == "x":
            s.text(133.5, y + 15, "x", 12, ACCENT, True, "middle")
        s.text(156, y + 16, tooth)
        s.text(196, y + 16, words)
        s.text(556, y + 16, fee, anchor="end")
    s.text(120, 300, "1. Select the procedures      2. Schedule      3. Click a time      4. Save", 12, SOFT)
    s.box(584, 44, 696, 516, PAPER, "#94a3b8", 0)
    s.text(600, 74, "Schedule 2 procedures, 90 minutes, Dr. Gray", 15, INK, True)
    s.text(1264, 74, "Open as page    x", 12, ACCENT, anchor="end")
    for i, word in enumerate(["Any day", "Mornings", "In 2 weeks", "Dr. Gray"]):
        s.button(600 + i * 96, 86, 88, word, i in (1, 2))
    book(s, 588, 124, ["Tue, January 26", "Wed, January 27", "Thu, January 28"], 210, 10)
    visit(s, 588, 124, 210, 0, 0, 2, "#e5e7eb", ["Taken"])
    visit(s, 588, 124, 210, 0, 2, 3, "#dcfce7", ["Free, 9:00 to 10:30", "Op 1"], dash=True, line="#16a34a")
    visit(s, 588, 124, 210, 0, 6, 2, "#e5e7eb", ["Taken"])
    visit(s, 588, 124, 210, 1, 0, 3, "#bfdbfe", ["Sample, Anna", "Crown #3, core buildup", "8:00 to 9:30, Op 1"], line=ACCENT)
    visit(s, 588, 124, 210, 1, 4, 3, "#e5e7eb", ["Taken"])
    visit(s, 588, 124, 210, 2, 1, 4, "#e5e7eb", ["Taken"])
    visit(s, 588, 124, 210, 2, 5, 3, "#dcfce7", ["Free, 10:30 to 12:00", "Op 2"], dash=True, line="#16a34a")
    s.text(600, 488, "The lab case is made with it. Reminder by text, as the patient prefers.", 12)
    s.button(600, 514, 120, "Put on pinboard")
    s.button(1184, 514, 80, "Save", True)
    s.save("wire-schedule-from-plan.svg")


if __name__ == "__main__":
    appointments()
    claim()
    plan()
    print("3 wireframes written to", OUT)
