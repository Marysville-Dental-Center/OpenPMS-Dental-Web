// SPDX-License-Identifier: AGPL-3.0-or-later
//! The formatted texts of an electronic form. They are stored as a `FlowDocument`, the XML in which Windows programs keep such text.

use paper::{Align, Color, Look, Paragraph, Words};
use quick_xml::{
    Reader,
    events::{BytesRef, BytesStart, Event},
};

/// The size that counts as normal. A form's letters are all in proportion to it.
pub const NORMAL: f64 = 11.5;
/// More than any text has.
const DEEPEST: usize = 60;
const MOST: usize = 50_000;

/// The paragraphs of a text. None: it can't be read, or it has something that isn't text, such as a picture.
pub fn paragraphs(text: &str) -> Option<Vec<Paragraph>> {
    if !text.trim_start().starts_with('<') {
        // Words without any format, as a form from elsewhere can have them.
        let words = Words { text: text.to_owned(), look: Look::plain(NORMAL) };
        return Some(if text.is_empty() { Vec::new() } else { vec![Paragraph { words: vec![words], ..Paragraph::default() }] });
    }
    let mut reader = Reader::from_str(text);
    reader.config_mut().expand_empty_elements = true;
    let mut made = Made::default();
    let mut count = 0;
    loop {
        match reader.read_event().ok()? {
            Event::Start(start) => {
                count += 1;
                if count > MOST || made.open.len() > DEEPEST {
                    return None;
                }
                made.write();
                made.begin(&start)?;
            }
            Event::End(_) => {
                made.write();
                made.end()?;
            }
            Event::Text(text) => made.text.push_str(&text),
            Event::CData(text) => made.text.push_str(&text),
            Event::GeneralRef(reference) => made.text.push(character(&reference)?),
            Event::DocType(_) => return None,
            Event::Decl(_) | Event::PI(_) | Event::Comment(_) | Event::Empty(_) => {}
            Event::Eof => break,
        }
    }
    made.open.is_empty().then_some(made.paragraphs)
}

fn character(reference: &BytesRef<'_>) -> Option<char> {
    match &**reference {
        "amp" => Some('&'),
        "lt" => Some('<'),
        "gt" => Some('>'),
        "quot" => Some('"'),
        "apos" => Some('\''),
        _ => reference.resolve_char_ref().ok().flatten(),
    }
}

/// An element that is open.
#[derive(Clone)]
struct Open {
    name: String,
    look: Look,
    keeps_spaces: bool,
    /// Of a list: its marks.
    marks: Option<Marks>,
}

#[derive(Clone, Copy)]
enum Marks {
    None,
    Dots,
    /// The next number.
    Numbers(u32),
}

#[derive(Default)]
struct Made {
    open: Vec<Open>,
    /// Text that stands between two tags.
    text: String,
    paragraphs: Vec<Paragraph>,
    is_in_paragraph: bool,
    /// What the next paragraph has at its left, as the first of its entry in a list.
    mark: Option<String>,
}

impl Made {
    fn look(&self) -> Look {
        self.open.last().map_or(Look::plain(NORMAL), |open| open.look)
    }

    /// Ends the text that was read.
    fn write(&mut self) {
        let text = std::mem::take(&mut self.text);
        let (look, keeps) = (self.look(), self.open.last().is_some_and(|open| open.keeps_spaces));
        if !self.is_in_paragraph || text.is_empty() {
            return;
        }
        let Some(paragraph) = self.paragraphs.last_mut() else { return };
        let text = if keeps { text.replace("\r\n", "\n").replace('\n', " ") } else { joined(&text, paragraph) };
        if !text.is_empty() {
            paragraph.words.push(Words { text, look });
        }
    }

    fn begin(&mut self, start: &BytesStart<'_>) -> Option<()> {
        let name = start.local_name().as_ref().to_owned();
        let mut open = Open { name, look: self.look(), keeps_spaces: self.open.last().is_some_and(|open| open.keeps_spaces), marks: None };
        let (mut align, mut indent, mut margin, mut marks) = (Align::Left, 0.0, [0.0; 4], Marks::Dots);
        for attribute in start.attributes().with_checks(false).flatten() {
            let value: &str = &attribute.value;
            let number = || value.parse::<f64>().ok().filter(|number| number.is_finite());
            match attribute.key.local_name().as_ref() {
                "FontWeight" => open.look.bold = matches!(value, "Bold" | "SemiBold" | "DemiBold" | "ExtraBold" | "UltraBold" | "Black" | "Heavy"),
                "FontStyle" => open.look.italic = matches!(value, "Italic" | "Oblique"),
                "FontSize" => open.look.size = number().unwrap_or(open.look.size).clamp(2.0, 400.0),
                "TextDecorations" => open.look.underline = value.contains("Underline"),
                "Foreground" => open.look.color = color(value).unwrap_or(open.look.color),
                "Background" => open.look.ground = color(value),
                "TextAlignment" => {
                    align = match value {
                        "Center" => Align::Center,
                        "Right" => Align::Right,
                        _ => Align::Left,
                    };
                }
                "TextIndent" => indent = number().unwrap_or(0.0).clamp(-500.0, 500.0),
                "Margin" => margin = sides(value).unwrap_or(margin),
                "MarkerStyle" => {
                    marks = match value {
                        "None" => Marks::None,
                        "Decimal" => Marks::Numbers(1),
                        _ => Marks::Dots,
                    };
                }
                "space" => open.keeps_spaces = value == "preserve",
                _ => {}
            }
        }
        match open.name.as_str() {
            "Paragraph" => {
                let lists = self.open.iter().filter(|open| open.name == "List").count();
                margin[0] += 20.0 * lists as f64;
                self.paragraphs.push(Paragraph { words: Vec::new(), align, indent, margin, mark: self.mark.take() });
                self.is_in_paragraph = true;
            }
            "LineBreak" => {
                let look = open.look;
                self.paragraphs.last_mut().filter(|_| self.is_in_paragraph)?.words.push(Words { text: "\n".into(), look });
            }
            "List" => open.marks = Some(marks),
            "ListItem" => {
                self.mark = match self.open.iter_mut().rev().find_map(|open| open.marks.as_mut()) {
                    Some(Marks::Numbers(next)) => {
                        *next += 1;
                        Some(format!("{}.", *next - 1))
                    }
                    Some(Marks::Dots) => Some("\u{2022}".into()),
                    Some(Marks::None) | None => None,
                };
            }
            "Bold" => open.look.bold = true,
            "Italic" => open.look.italic = true,
            "Underline" => open.look.underline = true,
            "FlowDocument" | "Section" | "Run" | "Span" | "Hyperlink" => {}
            // `Paragraph.Margin` and the like are another way to write an attribute.
            name if name.contains('.') => {}
            // A table, a picture. Left out, nobody would know that it is missing.
            _ => return None,
        }
        self.open.push(open);
        Some(())
    }

    fn end(&mut self) -> Option<()> {
        let open = self.open.pop()?;
        if open.name == "Paragraph" {
            self.is_in_paragraph = false;
            if !open.keeps_spaces
                && let Some(last) = self.paragraphs.last_mut().and_then(|one| one.words.last_mut())
            {
                last.text.truncate(last.text.trim_end_matches(' ').len());
            }
        }
        Some(())
    }
}

/// Spaces and line ends in the XML count as one space, and as none where a line begins.
fn joined(text: &str, paragraph: &Paragraph) -> String {
    let mut made = String::with_capacity(text.len());
    let mut is_after_space = paragraph.words.last().is_none_or(|words| words.text.ends_with(['\n', ' ']));
    for c in text.chars() {
        let is_space = matches!(c, ' ' | '\t' | '\r' | '\n');
        if !is_space {
            made.push(c);
        } else if !is_after_space {
            made.push(' ');
        }
        is_after_space = is_space;
    }
    made
}

/// `5`, `5,10` or `5,10,5,10`: left, top, right, bottom.
fn sides(text: &str) -> Option<[f64; 4]> {
    let numbers: Option<Vec<f64>> = text.split(',').map(|one| one.trim().parse().ok().filter(|one: &f64| one.is_finite())).collect();
    let all = match numbers?[..] {
        [all] => [all; 4],
        [beside, above] => [beside, above, beside, above],
        [left, top, right, bottom] => [left, top, right, bottom],
        _ => return None,
    };
    Some(all.map(|one| one.clamp(0.0, 500.0)))
}

/// `#FF1E90FF`, `#1E90FF`, or one of the usual names. None: none, or one that can't be seen.
fn color(text: &str) -> Option<Color> {
    if let Some(digits) = text.strip_prefix('#') {
        let number = u32::from_str_radix(digits, 16).ok()?;
        let [clear, red, green, blue] = number.to_be_bytes();
        return match digits.len() {
            6 => Some(Color(red, green, blue)),
            8 if clear > 0 => Some(Color(red, green, blue)),
            _ => None,
        };
    }
    Some(match text {
        "Black" => Color::BLACK,
        "White" => Color::WHITE,
        "Red" => Color(255, 0, 0),
        "Green" => Color(0, 128, 0),
        "Blue" => Color(0, 0, 255),
        "Yellow" => Color(255, 255, 0),
        "Gray" => Color(128, 128, 128),
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(xml: &str) -> Vec<String> {
        let all = paragraphs(xml).expect("it can be read");
        all.iter().map(|one| one.words.iter().map(|words| words.text.as_str()).collect()).collect()
    }

    #[test]
    fn a_text_keeps_its_words_and_looks() {
        let made = paragraphs(
            "<FlowDocument><Paragraph TextAlignment=\"Center\" Margin=\"0,5,0,10\" TextIndent=\"25\"><Run FontWeight=\"Bold\" FontSize=\"16.33\" \
             Foreground=\"#FF1E90FF\">Invented &amp; bold</Run> <Italic>slanted</Italic><LineBreak/><Underline>below</Underline></Paragraph></FlowDocument>",
        );
        let [one] = &made.expect("it can be read")[..] else { panic!("one paragraph") };
        assert_eq!((one.align, one.indent, one.margin), (Align::Center, 25.0, [0.0, 5.0, 0.0, 10.0]));
        let words: Vec<_> = one.words.iter().map(|words| words.text.as_str()).collect();
        assert_eq!(words, ["Invented & bold", " ", "slanted", "\n", "below"]);
        let bold = one.words[0].look;
        assert!(bold.bold && (bold.size - 16.33).abs() < 1e-9 && bold.color == Color(30, 144, 255));
        assert!(one.words[2].look.italic && one.words[4].look.underline && !one.words[1].look.bold);
    }

    #[test]
    fn spaces_count_as_windows_counts_them() {
        assert_eq!(text("<FlowDocument>\n <Paragraph>\n  One\n  two <Bold>three</Bold> \n</Paragraph>\n</FlowDocument>"), ["One two three"]);
        assert_eq!(text("<FlowDocument><Paragraph><Run xml:space=\"preserve\">a  b </Run><Run>c</Run></Paragraph></FlowDocument>"), ["a  b c"]);
        assert_eq!(text("No format at all"), ["No format at all"]);
        assert!(text("<FlowDocument/>").is_empty() && text("").is_empty());
    }

    #[test]
    fn lists_have_their_marks() {
        let item = "<ListItem><Paragraph>one</Paragraph><Paragraph>more of it</Paragraph></ListItem><ListItem><Paragraph>two</Paragraph></ListItem>";
        let marks = |style: &str| {
            let made = paragraphs(&format!("<FlowDocument><List{style}>{item}</List></FlowDocument>")).expect("it can be read");
            made.into_iter().map(|one| one.mark).collect::<Vec<_>>()
        };
        assert_eq!(marks(" MarkerStyle=\"Decimal\""), [Some("1.".into()), None, Some("2.".into())]);
        assert_eq!(marks(""), [Some("\u{2022}".into()), None, Some("\u{2022}".into())]);
        assert_eq!(marks(" MarkerStyle=\"None\""), [None, None, None]);
    }

    #[test]
    fn what_is_no_text_is_not_left_out_silently() {
        for xml in [
            "<FlowDocument><Table/></FlowDocument>",
            "<FlowDocument><Paragraph><InlineUIContainer/></Paragraph></FlowDocument>",
            "<FlowDocument><Paragraph>",
            "<!DOCTYPE a [<!ENTITY x \"y\">]><FlowDocument><Paragraph>&x;</Paragraph></FlowDocument>",
        ] {
            assert!(paragraphs(xml).is_none(), "{xml}");
        }
    }
}
