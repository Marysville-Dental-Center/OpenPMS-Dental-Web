// SPDX-License-Identifier: AGPL-3.0-or-later
//! Reads a PDF back and says what stands where, in millimeters from the upper left corner. It knows nothing of how the PDF was made: it follows
//! the drawing commands in the file.

use lopdf::{Dictionary, Document, Encoding, Object, content::Content};
use std::collections::{BTreeMap, HashMap};

const MM_PER_POINT: f64 = 25.4 / 72.0;

/// A piece of text that one command draws.
#[derive(Clone, Debug)]
pub struct Text {
    pub text: String,
    pub x: f64,
    pub baseline: f64,
    pub width: f64,
    /// Height of the letters' size.
    pub size: f64,
    /// Left, top, right, bottom of what is seen, if something is cut off.
    pub clip: Option<[f64; 4]>,
}

/// A straight line.
#[derive(Clone, Copy, Debug)]
pub struct Line {
    pub from: (f64, f64),
    pub to: (f64, f64),
    pub thickness: f64,
}

#[derive(Debug, Default)]
pub struct Page {
    pub width: f64,
    pub height: f64,
    pub texts: Vec<Text>,
    pub lines: Vec<Line>,
}

#[derive(Clone, Copy)]
struct Matrix([f64; 6]);

impl Matrix {
    const ONE: Self = Self([1.0, 0.0, 0.0, 1.0, 0.0, 0.0]);

    fn read(operands: &[Object]) -> Self {
        let n = numbers(operands);
        Self([n[0], n[1], n[2], n[3], n[4], n[5]])
    }

    /// First this one, then the other.
    fn then(self, other: Self) -> Self {
        let ([a, b, c, d, e, f], o) = (self.0, other.0);
        Self([
            a * o[0] + b * o[2],
            a * o[1] + b * o[3],
            c * o[0] + d * o[2],
            c * o[1] + d * o[3],
            e * o[0] + f * o[2] + o[4],
            e * o[1] + f * o[3] + o[5],
        ])
    }

    fn place(self, x: f64, y: f64) -> (f64, f64) {
        let [a, b, c, d, e, f] = self.0;
        (a * x + c * y + e, b * x + d * y + f)
    }
}

struct Font<'a> {
    encoding: Encoding<'a>,
    widths: HashMap<u16, f64>,
    usual: f64,
}

#[derive(Clone)]
struct State {
    matrix: Matrix,
    thickness: f64,
    font: Vec<u8>,
    size: f64,
    clip: Option<[f64; 4]>,
}

pub fn read(pdf: &[u8]) -> Vec<Page> {
    let document = Document::load_mem(pdf).expect("a PDF");
    document.get_pages().values().map(|id| page(&document, *id)).collect()
}

fn numbers(operands: &[Object]) -> Vec<f64> {
    operands.iter().filter_map(|o| o.as_float_f64().ok()).collect()
}

/// The page's own entry or that of the folder it is in.
fn inherited<'a>(document: &'a Document, page: &'a Dictionary, key: &[u8]) -> &'a Object {
    let mut dictionary = page;
    loop {
        if let Ok(found) = dictionary.get_deref(key, document) {
            return found;
        }
        dictionary = dictionary.get_deref(b"Parent", document).and_then(Object::as_dict).expect("a page has a size");
    }
}

fn page(document: &Document, id: lopdf::ObjectId) -> Page {
    let dictionary = document.get_dictionary(id).expect("a page");
    let sheet = numbers(inherited(document, dictionary, b"MediaBox").as_array().expect("four numbers"));
    let height = sheet[3] - sheet[1];
    let mut out = Page { width: (sheet[2] - sheet[0]) * MM_PER_POINT, height: height * MM_PER_POINT, ..Page::default() };
    let fonts: BTreeMap<Vec<u8>, Font<'_>> =
        document.get_page_fonts(id).expect("the page's fonts").into_iter().map(|(name, dictionary)| (name, font(document, dictionary))).collect();
    let content = Content::decode(&document.get_page_content(id)).expect("drawing commands");

    let mm = |(x, y): (f64, f64)| (x * MM_PER_POINT, (height - y) * MM_PER_POINT);
    let mut state = State { matrix: Matrix::ONE, thickness: 1.0, font: Vec::new(), size: 0.0, clip: None };
    let mut kept = Vec::new();
    let mut text = Matrix::ONE;
    let mut path: Vec<(f64, f64)> = Vec::new();
    let mut clips = false;
    for operation in &content.operations {
        let operands = &operation.operands;
        match operation.operator.as_str() {
            "q" => kept.push(state.clone()),
            "Q" => state = kept.pop().expect("as many Q as q"),
            "cm" => state.matrix = Matrix::read(operands).then(state.matrix),
            "w" => state.thickness = numbers(operands)[0],
            "BT" => text = Matrix::ONE,
            "Tf" => {
                state.font = operands[0].as_name().expect("a font's name").to_vec();
                state.size = numbers(operands)[0];
            }
            "Tm" => text = Matrix::read(operands),
            "Tj" | "TJ" => {
                let parts = if operation.operator == "Tj" { operands.as_slice() } else { operands[0].as_array().expect("parts") };
                let (shown, width) = show(&fonts[&state.font], parts, state.size);
                let all = text.then(state.matrix);
                let (x, baseline) = mm(all.place(0.0, 0.0));
                let (end, _) = mm(all.place(width, 0.0));
                let (_, top) = mm(all.place(0.0, state.size));
                out.texts.push(Text { text: shown, x, baseline, width: end - x, size: baseline - top, clip: state.clip });
                text = Matrix([1.0, 0.0, 0.0, 1.0, width, 0.0]).then(text);
            }
            "m" | "l" => {
                let n = numbers(operands);
                path.push(mm(state.matrix.place(n[0], n[1])));
            }
            "re" => {
                let n = numbers(operands);
                path.push(mm(state.matrix.place(n[0], n[1])));
                path.push(mm(state.matrix.place(n[0] + n[2], n[1] + n[3])));
            }
            "c" | "v" | "y" => panic!("no paper has curves"),
            "W" | "W*" => clips = true,
            "S" | "s" | "f" | "F" | "f*" | "B" | "B*" | "b" | "b*" | "n" => {
                if matches!(operation.operator.as_str(), "S" | "s") {
                    for ends in path.windows(2) {
                        out.lines.push(Line { from: ends[0], to: ends[1], thickness: state.thickness * MM_PER_POINT });
                    }
                }
                if clips {
                    let area = around(&path);
                    state.clip =
                        Some(state.clip.map_or(area, |old| [old[0].max(area[0]), old[1].max(area[1]), old[2].min(area[2]), old[3].min(area[3])]));
                    clips = false;
                }
                path.clear();
            }
            "Td" | "TD" | "T*" | "'" | "\"" | "Tz" | "Tc" | "Tw" | "Ts" | "Do" => {
                panic!("{} isn't read, so places could be wrong", operation.operator)
            }
            _ => {}
        }
    }
    out
}

fn around(path: &[(f64, f64)]) -> [f64; 4] {
    path.iter().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |a, (x, y)| [a[0].min(*x), a[1].min(*y), a[2].max(*x), a[3].max(*y)])
}

fn show(font: &Font<'_>, parts: &[Object], size: f64) -> (String, f64) {
    let (mut shown, mut width) = (String::new(), 0.0);
    for part in parts {
        if let Ok(moved) = part.as_float_f64() {
            width -= moved / 1000.0 * size;
            continue;
        }
        let codes = part.as_str().expect("text");
        shown.push_str(&Document::decode_text(&font.encoding, codes).expect("letters"));
        for code in codes.chunks_exact(2) {
            let code = u16::from_be_bytes([code[0], code[1]]);
            width += font.widths.get(&code).unwrap_or(&font.usual) / 1000.0 * size;
        }
    }
    (shown, width)
}

fn font<'a>(document: &'a Document, dictionary: &'a Dictionary) -> Font<'a> {
    assert_eq!(
        dictionary.get(b"Subtype").and_then(Object::as_name).ok(),
        Some(b"Type0".as_slice()),
        "only fonts with two bytes for a letter are read"
    );
    let inner = dictionary.get_deref(b"DescendantFonts", document).and_then(Object::as_array).expect("an inner font");
    let inner = document.dereference(&inner[0]).and_then(|(_, o)| o.as_dict()).expect("an inner font");
    let mut widths = HashMap::new();
    if let Ok(list) = inner.get_deref(b"W", document).and_then(Object::as_array) {
        let mut at = 0;
        while at + 1 < list.len() {
            let first = list[at].as_i64().expect("a letter's number") as u16;
            if let Ok(each) = list[at + 1].as_array() {
                widths.extend(numbers(each).into_iter().zip(first..).map(|(width, code)| (code, width)));
                at += 2;
            } else {
                let last = list[at + 1].as_i64().expect("a letter's number") as u16;
                let width = numbers(&list[at + 2..at + 3])[0];
                widths.extend((first..=last).map(|code| (code, width)));
                at += 3;
            }
        }
    }
    let usual = inner.get(b"DW").and_then(Object::as_float_f64).unwrap_or(1000.0);
    Font { encoding: dictionary.get_font_encoding(document).expect("what the letters mean"), widths, usual }
}
