// SPDX-License-Identifier: AGPL-3.0-or-later
//! Reads the XML of a scanner into a small tree, with limits.
//!
//! Names are compared without their prefix: that makers choose different ones for the same namespaces is not verified. A document type is refused,
//! and with it every entity of its own, so nothing can be loaded from elsewhere or grow on reading. The size is limited before, by whoever fetched
//! the text.

use crate::{Error, Result};
use quick_xml::{
    Reader,
    events::{BytesRef, BytesStart, Event},
};

/// Deeper than any answer of a scanner; what sane-airscan reads has nine levels.
const DEEPEST: usize = 32;
/// More elements than any answer of a scanner. That they have some hundreds is not verified.
const MOST: usize = 20_000;

/// One element with what is in it.
#[derive(Debug, Default)]
pub(crate) struct Element {
    /// Without its prefix.
    pub name: String,
    /// Its attribute `name`. Not verified: scanners use it for settings that are written once.
    pub label: Option<String>,
    /// Its attribute `ref`. Not verified: it points to a `name`.
    pub reference: Option<String>,
    text: String,
    children: Vec<Element>,
}

impl Element {
    /// Reads a whole document, whose outermost element must have this name.
    pub fn read(document: &[u8], name: &str) -> Result<Self> {
        // Not verified: what isn't UTF-8 is only in names of makers and models, and there a replacement character does no harm.
        let text = String::from_utf8_lossy(document);
        let root = tree(text.trim_start_matches('\u{feff}').trim_matches(|c: char| c.is_whitespace() || c == '\0'))?;
        if root.name == name { Ok(root) } else { Err(Error::NotUnderstood) }
    }

    /// All elements of this name directly in this one.
    pub fn all<'a>(&'a self, name: &'a str) -> impl Iterator<Item = &'a Element> {
        self.children.iter().filter(move |child| child.name == name)
    }

    /// The first element of this name directly in this one.
    pub fn first(&self, name: &str) -> Option<&Element> {
        self.children.iter().find(|child| child.name == name)
    }

    /// Its text without spaces around it.
    pub fn text(&self) -> &str {
        self.text.trim()
    }

    /// The text of the first element of this name, if there is some.
    pub fn text_of(&self, name: &str) -> Option<&str> {
        self.first(name).map(Self::text).filter(|text| !text.is_empty())
    }

    /// The number in the first element of this name. What isn't one counts as missing.
    pub fn number_of(&self, name: &str) -> Option<u32> {
        self.text_of(name)?.parse().ok()
    }
}

fn tree(document: &str) -> Result<Element> {
    let mut reader = Reader::from_str(document);
    reader.config_mut().expand_empty_elements = true;
    // The elements that are open. The first is not in the document; it takes up the outermost one.
    let mut open = vec![Element::default()];
    let mut count = 0;
    loop {
        match reader.read_event().map_err(|_| Error::NotUnderstood)? {
            Event::Start(start) => {
                count += 1;
                if count > MOST || open.len() > DEEPEST {
                    return Err(Error::TooLarge);
                }
                open.push(element(&start));
            }
            // The reader has compared the name with the one that was opened.
            Event::End(_) => {
                let done = open.pop().ok_or(Error::NotUnderstood)?;
                open.last_mut().ok_or(Error::NotUnderstood)?.children.push(done);
            }
            Event::Text(text) => add(&mut open, &text)?,
            Event::CData(text) => add(&mut open, &text)?,
            Event::GeneralRef(reference) => add(&mut open, character(&reference)?.encode_utf8(&mut [0; 4]))?,
            Event::DocType(_) => return Err(Error::NotUnderstood),
            Event::Decl(_) | Event::PI(_) | Event::Comment(_) | Event::Empty(_) => {}
            Event::Eof => break,
        }
    }
    match (open.pop(), open.is_empty()) {
        (Some(mut outside), true) if outside.children.len() == 1 && outside.text.trim().is_empty() => {
            outside.children.pop().ok_or(Error::NotUnderstood)
        }
        _ => Err(Error::NotUnderstood),
    }
}

fn add(open: &mut [Element], text: &str) -> Result<()> {
    open.last_mut().ok_or(Error::NotUnderstood)?.text.push_str(text);
    Ok(())
}

fn element(start: &BytesStart<'_>) -> Element {
    let mut made = Element { name: start.local_name().as_ref().to_owned(), ..Element::default() };
    // Broken attributes are passed over; none of them is needed.
    for attribute in start.attributes().with_checks(false).flatten() {
        match attribute.key.local_name().as_ref() {
            "name" => made.label = Some(attribute.value.into_owned()),
            "ref" => made.reference = Some(attribute.value.into_owned()),
            _ => {}
        }
    }
    made
}

/// The character of a reference such as `&amp;` or `&#38;`. Others need a document type, which isn't read.
fn character(reference: &BytesRef<'_>) -> Result<char> {
    match &**reference {
        "amp" => Ok('&'),
        "lt" => Ok('<'),
        "gt" => Ok('>'),
        "quot" => Ok('"'),
        "apos" => Ok('\''),
        _ => reference.resolve_char_ref().ok().flatten().ok_or(Error::NotUnderstood),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(document: &str) -> Result<Element> {
        Element::read(document.as_bytes(), "a")
    }

    #[test]
    fn prefixes_spaces_and_references_do_not_matter() {
        for document in [
            "<a><b>7</b><c/></a>",
            "\u{feff}<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<x:a xmlns:x=\"urn:example\">\n <y:b> 7\n</y:b><!-- - --></x:a>\n\0",
            "<a><b>&#55;</b></a>",
            "<a><b><![CDATA[7]]></b></a>",
        ] {
            assert_eq!(read(document).expect("readable").number_of("b"), Some(7), "{document}");
        }
        assert_eq!(read("<a><b>A &amp; B</b></a>").expect("readable").text_of("b"), Some("A & B"));
        assert_eq!(read("<a><b>-1</b></a>").expect("readable").number_of("b"), None);
    }

    #[test]
    fn what_is_not_xml_is_refused() {
        for document in
            ["", "a", "<a>", "<a><b></a></b>", "<a/><a/>", "<a/>x", "<b/>", "</a>", "<a>&own;</a>", "<a", "<html><body>Not here</body></html>"]
        {
            assert_eq!(read(document).err(), Some(Error::NotUnderstood), "{document}");
        }
    }

    #[test]
    fn entities_of_its_own_are_refused() {
        let bomb = "<!DOCTYPE a [<!ENTITY x \"xxxxxxxxxx\"><!ENTITY y \"&x;&x;&x;&x;&x;&x;&x;&x;\">]><a>&y;</a>";
        let outside = "<!DOCTYPE a SYSTEM \"http://192.0.2.99/a.dtd\"><a/>";
        let file = "<!DOCTYPE a [<!ENTITY x SYSTEM \"file:///etc/hostname\">]><a>&x;</a>";
        for document in [bomb, outside, file] {
            assert_eq!(read(document).err(), Some(Error::NotUnderstood), "{document}");
        }
    }

    #[test]
    fn depth_and_number_are_limited() {
        let deep = |levels: usize| format!("<a>{}{}</a>", "<b>".repeat(levels), "</b>".repeat(levels));
        assert!(read(&deep(DEEPEST - 1)).is_ok());
        assert_eq!(read(&deep(DEEPEST)).err(), Some(Error::TooLarge));
        assert_eq!(read(&"<b>".repeat(100_000)).err(), Some(Error::TooLarge));
        assert_eq!(read(&format!("<a>{}</a>", "<b/>".repeat(MOST))).err(), Some(Error::TooLarge));
    }
}
