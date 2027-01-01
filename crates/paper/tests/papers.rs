// SPDX-License-Identifier: AGPL-3.0-or-later
//! Makes papers, reads the PDFs back and measures where things are.
//!
//! The expected places are worked out by hand from the numbers in the Windows app's layouts and the rules of its source, as written beside them, in
//! hundredths of an inch. So these tests show that the PDF is what we think Windows prints. Whether Windows does print that only a
//! comparison with its own output can show.
//!
//! They need the Liberation fonts: in `/usr/share/fonts/truetype/liberation` (the package `fonts-liberation`), or in the folder that
//! `OPENPMS_WEB_FONTS` names.

mod reader;

use paper::{
    Align, Area, ClaimField, ClaimForm, Color, Content, Drawer, Field, Font, Fonts, Grid, Growth, Is, Layout, MICROSOFT_SANS_SERIF, Mark, Page,
    PaperError, Picture, Prescribed, Row, StandIn, TypstDrawer, Whole, claim_pages, pages, samples,
};
use reader::Text;
use std::{env, path::PathBuf};

/// The most that a place may be off, in millimeters.
const LIMIT: f64 = 0.5;
const MM: f64 = 0.254;
/// The ascents of Arial and Microsoft Sans Serif.
const ARIAL: f64 = 1854.0 / 2048.0;
const SANS: f64 = 1888.0 / 2048.0;

fn bare_fonts() -> Fonts {
    let folder = env::var_os("OPENPMS_WEB_FONTS").map_or_else(|| PathBuf::from("/usr/share/fonts/truetype/liberation"), PathBuf::from);
    let fonts = Fonts::read(&[&folder]).expect("the folder with the Liberation fonts");
    assert!(fonts.missing(&[Font::new("Arial", 9.0), Font::bold("Arial", 9.0)]).is_empty(), "no Liberation Sans in {}", folder.display());
    fonts
}

fn fonts() -> Fonts {
    bare_fonts().with_stand_in(StandIn {
        named: "Microsoft Sans Serif".to_owned(),
        drawn: "Liberation Sans".to_owned(),
        heights: Some(MICROSOFT_SANS_SERIF),
    })
}

fn read(pages: &[Page], fonts: &Fonts) -> Vec<reader::Page> {
    let pdf = TypstDrawer::new(fonts).and_then(|drawer| drawer.pdf("Test", pages)).expect("a PDF");
    reader::read(&pdf)
}

fn print(layout: &Layout) -> Vec<reader::Page> {
    let fonts = fonts();
    read(&pages(layout, &fonts).expect("pages"), &fonts)
}

fn find<'a>(page: &'a reader::Page, text: &str) -> &'a Text {
    let found: Vec<&Text> = page.texts.iter().filter(|t| t.text == text).collect();
    assert_eq!(found.len(), 1, "\"{text}\" once among {:?}", page.texts.iter().map(|t| &t.text).collect::<Vec<_>>());
    found[0]
}

#[track_caller]
fn near(what: &str, measured: f64, expected: f64) {
    let expected = expected * MM;
    assert!((measured - expected).abs() <= LIMIT, "{what}: {measured:.2} mm instead of {expected:.2} mm");
}

/// Left end and baseline, in hundredths of an inch.
#[track_caller]
fn starts(text: &Text, x: f64, baseline: f64) {
    near(&format!("left of \"{}\"", text.text), text.x, x);
    near(&format!("baseline of \"{}\"", text.text), text.baseline, baseline);
}

/// Right end and baseline, in hundredths of an inch.
#[track_caller]
fn ends(text: &Text, x: f64, baseline: f64) {
    near(&format!("right of \"{}\"", text.text), text.x + text.width, x);
    near(&format!("baseline of \"{}\"", text.text), text.baseline, baseline);
}

#[track_caller]
fn has_line(page: &reader::Page, from: (f64, f64), to: (f64, f64)) {
    let close = |a: (f64, f64), b: (f64, f64)| (a.0 - b.0 * MM).abs() <= LIMIT && (a.1 - b.1 * MM).abs() <= LIMIT;
    let found = page.lines.iter().find(|l| (close(l.from, from) && close(l.to, to)) || (close(l.from, to) && close(l.to, from)));
    let line = found.unwrap_or_else(|| panic!("no line from {from:?} to {to:?}"));
    assert!((line.thickness - MM).abs() < 0.01, "a line is a hundredth of an inch thick, not {} mm", line.thickness);
}

fn field(place: [i32; 4], font: Font, align: Align, text: &str) -> Field {
    let [x, y, width, height] = place;
    let content = Content::Text { text: text.to_owned(), font, align, color: Color::BLACK, whole: None };
    Field { x, y, width, height, growth: Growth::None, content }
}

fn sheet(fields: Vec<Field>) -> Layout {
    Layout { width: 850, height: 1100, one_page: false, landscape: false, may_cut: false, prescribed: Prescribed::No, fields }
}

fn print_claim(offset: (f64, f64), place: [f64; 4], text: &str) -> reader::Page {
    let [x, y, width, height] = place;
    let fields = vec![ClaimField { name: "Remarks".to_owned(), x, y, width, height }];
    let form = ClaimForm {
        font: Font::new("Arial", 9.0),
        offset_x: offset.0,
        offset_y: offset.1,
        width: 850.0,
        height: 1100.0,
        pictures: Vec::new(),
        fields,
    };
    let fonts = fonts();
    read(&claim_pages(&form, &[vec![text.to_owned()]], &fonts).expect("pages"), &fonts).remove(0)
}

fn words(page: &reader::Page) -> Vec<&str> {
    page.texts.iter().map(|t| t.text.as_str()).collect()
}

#[test]
fn a_label_has_its_size_and_its_address_moves_the_city_down() {
    // 12 points are 16.667 units, a sixth of that is 2.778. A line is 2318 / 2048 of the size: 18.864.
    let (left, ascent) = (25.0 + 2.778, SANS * 16.667);
    let page = print(&samples::sample_label()).remove(0);
    near("width", page.width, 346.0);
    near("height", page.height, 108.0);
    starts(find(&page, "José Åke Muster"), left, 10.0 + ascent);
    starts(find(&page, "12 Invented Lane"), left, 29.0 + ascent);
    starts(find(&page, "Apt 3"), left, 29.0 + 18.864 + ascent);
    // Measured on the screen: 2 * 18.109 + 2 = 38. In print 38 * 1.04, rounded up: 40, which is 21 more than the field's 19.
    starts(find(&page, "Exampleton, XX 00000"), left, 48.0 + 21.0 + ascent);

    // With one line: 18.109 + 2 = 20, in print 21, which is 2 more than 19.
    let page = print(&samples::label("Maria Muster", "12 Invented Lane", "Exampleton, XX 00000")).remove(0);
    starts(find(&page, "Exampleton, XX 00000"), left, 48.0 + 2.0 + ascent);
}

#[test]
fn claim_fields_stand_in_their_boxes() {
    let fonts = fonts();
    let (form, filled) = samples::claim();
    let pages = read(&claim_pages(&form, &filled, &fonts).expect("pages"), &fonts);
    assert_eq!(pages.len(), 1);
    let page = &pages[0];
    near("width", page.width, 850.0);
    near("height", page.height, 1100.0);
    // 9 points are 12.5 units, a sixth of that is 2.083.
    let ascent = ARIAL * 12.5;
    starts(find(page, "X0001"), 381.0 + 2.083, 484.0 + ascent);
    starts(find(page, "Muster, José Åke"), 445.0 + 2.083, 337.0 + ascent);
    starts(find(page, "Dana Example, DDS"), 429.0 + 2.083, 926.0 + ascent);
    // Amounts end where their field begins.
    ends(find(page, "85.00"), 829.0 - 2.083, 484.0 + ascent);
    ends(find(page, "1234.50"), 829.0 - 2.083, 685.0 + ascent);
    // A box without width and height.
    let boxes: Vec<&Text> = page.texts.iter().filter(|t| t.text == "X").collect();
    starts(boxes[0], 34.0 + 2.083, 74.0 + ascent);
    near("size", boxes[0].size, 12.5);
}

#[test]
fn a_claim_form_can_be_moved_for_a_printer() {
    let page = print_claim((10.0, -5.0), [100.0, 200.0, 50.0, 14.0], "Moved");
    starts(find(&page, "Moved"), 110.0 + 2.083, 195.0 + ARIAL * 12.5);
}

#[test]
fn claim_remarks_break_where_the_width_ends() {
    // 743 less a third of 12.5 is 738.8. With the widths of Arial the first line has 705.3, which counts as 726.4. With " line" it would have 728.2 and count as 750.0.
    let fonts = fonts();
    let (form, filled) = samples::claim();
    let page = read(&claim_pages(&form, &filled, &fonts).expect("pages"), &fonts).remove(0);
    let first =
        "Invented remark for the claim form. It is long enough to need a second line in its field, and everything in it is made up so that the";
    near("width of the first line", find(&page, first).width, 705.26);
    starts(find(&page, first), 86.0 + 2.083, 702.0 + ARIAL * 12.5);
    // Line to line: 2355 / 2048 of the size.
    starts(find(&page, "line break can be looked at."), 86.0 + 2.083, 702.0 + 14.374 + ARIAL * 12.5);
}

#[test]
fn a_text_too_long_is_cut_at_the_last_letter_that_fits() {
    let text = "Abc defghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz";
    let page = print_claim((0.0, 0.0), [100.0, 200.0, 100.0, 14.0], text);
    assert_eq!(page.texts.len(), 1, "one line");
    let shown = &page.texts[0];
    assert!(text.starts_with(&shown.text) && shown.text.len() > "Abc".len(), "{}", shown.text);
    // The free room at both ends stays free, and one more letter wouldn't have fitted: none is wider than 10.
    let room = (100.0 - 12.5 / 3.0) * MM;
    assert!(shown.width <= room + 0.01 && shown.width > room - 10.0 * MM, "{} of {room}", shown.width);
}

#[test]
fn what_reaches_past_the_foot_of_a_field_is_cut_off() {
    // 19 * 1.04 = 19.76 high, and the second line begins at 18.864. So it is the last one, and nearly all of it is cut off.
    let page = print(&samples::label("Maximiliana Alexandrina Mustermannskaya of Exampleton", "12 Invented Lane", "Exampleton")).remove(0);
    starts(find(&page, "Maximiliana Alexandrina"), 25.0 + 2.778, 10.0 + SANS * 16.667);
    let second = page.texts.iter().find(|t| t.text.starts_with("Muster")).expect("the second line");
    let [_, _, _, foot] = second.clip.expect("it is cut");
    near("where it is cut", foot, 10.0 + 19.76);
    assert!(second.baseline - 0.75 * second.size > foot, "none of the letters is seen");
}

#[test]
fn the_statement_has_the_places_of_the_windows_app() {
    let pages = print(&samples::statement());
    assert_eq!(pages.len(), 2);
    for page in &pages {
        near("width", page.width, 850.0);
        near("height", page.height, 1100.0);
    }
    let page = &pages[0];
    // Text, in a field that is 1.04 times as wide.
    let title = find(page, "STATEMENT");
    near("center of the title", title.x + title.width / 2.0, 310.0 + 230.0 * 1.04 / 2.0);
    near("baseline of the title", title.baseline, 65.0 + ARIAL * 20.833);
    starts(find(page, "Example Dental"), 40.0 + 2.315, 75.0 + ARIAL * 13.889);
    starts(find(page, "1 Example Avenue"), 40.0 + 2.315, 75.0 + 15.971 + ARIAL * 13.889);
    ends(find(page, "Total:"), 554.0 + 150.0 * 1.04 - 2.083, 390.0 + ARIAL * 12.5);
    ends(find(page, "Balance:"), 554.0 + 150.0 * 1.04 - 2.083, 420.0 + ARIAL * 12.5);
    // Lines.
    has_line(page, (521.0, 251.0), (766.0, 251.0));
    has_line(page, (0.0, 359.0), (850.0, 359.0));

    // The bold note is 16 high, in print 17, and moves everything below by 3. The two payment plans without rows vanish: the first takes 47
    // away, as the note reaches 2 into it, the second 49. So the account begins at 646 + 3 - 47 - 49 = 553, its title stands out by 10.
    starts(find(page, "Jordan Muster"), 85.0 + 2.315, 244.0 + ARIAL * 13.889);
    starts(find(page, "Maria Muster"), 55.0 + 2.315, 553.0 + ARIAL * 13.889);
    // Below the first title (18) and header (15) are 12 rows of 14 and two of 28, then a gap of 20.
    starts(find(page, "José Åke Muster"), 55.0 + 2.315, 553.0 + 33.0 + 224.0 + 20.0 + ARIAL * 13.889);
    // The first row: cells are 2 lower than the row, 1 to the right, and 8.5 * 0.96 points = 11.333 units large.
    let row = 553.0 + 33.0;
    let dates: Vec<&Text> = page.texts.iter().filter(|t| t.text == "12/01/2026").collect();
    starts(dates[0], 65.0 + 1.0 + 1.889, row + 2.0 + SANS * 11.333);
    let balances: Vec<&Text> = page.texts.iter().filter(|t| t.text == "10.00").collect();
    ends(balances[0], 65.0 + 720.0 + 1.0 - 1.889, row + 2.0 + SANS * 11.333);
    // The frame of the first row and the line between the first two columns.
    has_line(page, (65.0, row), (65.0, row + 15.0));
    has_line(page, (785.0, row), (785.0, row + 15.0));
    has_line(page, (140.0, row + 1.0), (140.0, row + 15.0));
}

#[test]
fn a_long_description_breaks_in_its_column() {
    let page = print(&samples::statement()).remove(0);
    // Both patients have such a service. The first one's comes first.
    let first = |text: &str| page.texts.iter().find(|t| t.text == text).expect("the description").clone();
    // The fifth row is 4 * 14 below the first. Line to line: 2318 / 2048 of 11.333.
    let baseline = 586.0 + 56.0 + 2.0 + SANS * 11.333;
    starts(&first("Invented service number 5 with a description that is"), 65.0 + 265.0 + 1.0 + 1.889, baseline);
    starts(&first("longer than its column and goes on below"), 65.0 + 265.0 + 1.0 + 1.889, baseline + 12.827);
}

#[test]
fn the_account_goes_on_on_the_second_page() {
    let pages = print(&samples::statement());
    // The second patient's rows begin at 863. Ten of them, two with two lines, end at 1031. One more would reach 1045, and the page ends at
    // 1040. It goes to 1041, which is 41 on the next page, below a new header.
    let eleventh = |page: &reader::Page| page.texts.iter().filter(|t| t.text == "X0011").count();
    assert_eq!((eleventh(&pages[0]), eleventh(&pages[1])), (1, 1));
    starts(find(&pages[1], "12/11/2026"), 65.0 + 1.0 + 1.889, 41.0 + 15.0 + 2.0 + SANS * 11.333);
    assert_eq!(pages[1].texts.iter().filter(|t| t.text == "Description").count(), 1);
    // The grid is 1154 - 553 = 601 high, in print 626, which is 595 more than 31. The appointments stood at 688 - 93 and get 2 more themselves.
    starts(find(&pages[1], "Maria: Monday, January 11, 2027, 9:00 AM"), 50.0 + 2.083, 190.0 + ARIAL * 12.5);
    let note = "Thank you for your visit. This note is invented and long enough to need more than one line, so that the lines of the statement can";
    starts(find(&pages[1], note), 50.0 + 2.083, 207.0 + ARIAL * 12.5);
    let rest = "be compared with those of the Windows app, word by word, and so that what stands below has to make room for it.";
    starts(find(&pages[1], rest), 50.0 + 2.083, 207.0 + 14.374 + ARIAL * 12.5);
}

#[test]
fn a_text_is_cut_between_two_lines_at_the_end_of_a_page() {
    let lines: Vec<String> = (1..=10).map(|n| format!("Line {n}")).collect();
    let long = Field { growth: Growth::DownLocal, ..field([50, 1000, 300, 14], Font::new("Arial", 9.0), Align::Left, &lines.join("\r\n")) };
    let pages = print(&sheet(vec![long]));
    // The page ends at 1040. 0.96 of the 40 that are left is room for two lines of 13.8. The others go to 1041.
    assert_eq!(words(&pages[0]), lines[..2]);
    assert_eq!(words(&pages[1]), lines[2..]);
    starts(&pages[0].texts[1], 50.0 + 2.083, 1000.0 + 14.374 + ARIAL * 12.5);
    starts(&pages[1].texts[0], 50.0 + 2.083, 41.0 + ARIAL * 12.5);
}

#[test]
fn tabs_and_empty_lines_keep_their_place() {
    let page = print(&sheet(vec![field([100, 100, 400, 80], Font::new("Arial", 9.0), Align::Left, "a\tb\r\n\r\nc")])).remove(0);
    let ascent = ARIAL * 12.5;
    starts(find(&page, "a"), 102.083, 100.0 + ascent);
    starts(find(&page, "b"), 152.083, 100.0 + ascent);
    starts(find(&page, "c"), 102.083, 100.0 + 2.0 * 14.374 + ascent);
}

#[test]
fn a_word_longer_than_the_line_is_broken() {
    let word = "Wwwwwwwwwwwwwwwwwwwwwwwwwwwwww";
    let page = print(&sheet(vec![field([100, 100, 100, 80], Font::new("Arial", 9.0), Align::Left, word)])).remove(0);
    assert!(page.texts.len() > 1);
    assert_eq!(words(&page).concat(), word);
}

#[test]
fn letters_outside_ascii_are_drawn_and_can_be_read_back() {
    let text = "Zoë Ñandú Łukasz Đặng Ωμέγα Иван – “½” €";
    let page = print(&sheet(vec![field([100, 100, 600, 14], Font::new("Arial", 9.0), Align::Left, text)])).remove(0);
    // Each script is a piece of its own in the PDF.
    assert_eq!(words(&page).concat(), text);
    starts(&page.texts[0], 102.083, 100.0 + ARIAL * 12.5);
}

#[test]
fn nothing_in_a_text_is_a_command() {
    let text = "#set page(width: 1pt) \"quoted\" \\ $x$ *b* _i_ // no */ @a <b> [c]";
    let page = print(&sheet(vec![field([100, 100, 600, 14], Font::new("Arial", 9.0), Align::Left, text)])).remove(0);
    find(&page, text);
}

#[test]
fn a_font_that_nobody_has_is_drawn_with_the_nearest_and_named() {
    let fonts = bare_fonts();
    let text = |y: i32, font: Font| field([0, y, 300, 14], font, Align::Left, "Words of a letter");
    let layout = sheet(vec![
        text(0, Font::new("Nobody Sans", 9.0)),
        text(20, Font::bold("Tahoma", 9.0)),
        text(40, Font::new("georgia", 9.0)),
        text(60, Font::new("Consolas", 9.0)),
        text(80, Font::new("Arial", 9.0)),
    ]);
    assert_eq!(fonts.replaced(&layout.fonts()), ["Consolas", "Nobody Sans", "Tahoma", "georgia"]);
    let like = ["Arial", "Arial", "Times New Roman", "Courier New", "Arial"];
    let drawn = |layout: &Layout| -> Vec<(usize, String)> {
        let marks = pages(layout, &fonts).expect("a page").remove(0).marks;
        marks.into_iter().filter_map(|mark| if let Mark::Text { face, text, .. } = mark { Some((face, text)) } else { None }).collect()
    };
    let known = like.iter().enumerate().map(|(at, name)| text(at as i32 * 20, Font { bold: at == 1, ..Font::new(name, 9.0) }));
    assert_eq!(drawn(&layout), drawn(&sheet(known.collect())));
    // Of Tahoma the heights are known: its first line stands 2049 / 2048 of the size lower, in points 9 / 72 of an inch.
    let marks = pages(&layout, &fonts).expect("a page").remove(0).marks;
    let baselines: Vec<f64> = marks.iter().filter_map(|mark| if let Mark::Text { baseline, .. } = mark { Some(*baseline) } else { None }).collect();
    assert!((baselines[0] - ARIAL * 12.5).abs() < 0.01 && (baselines[1] - 20.0 - 2049.0 / 2048.0 * 12.5).abs() < 0.01, "{baselines:?}");
    // A letter that the nearest one lacks is still named and never left out.
    let other = sheet(vec![field([0, 0, 100, 14], Font::new("Nobody Sans", 9.0), Align::Left, "字")]);
    assert!(matches!(pages(&other, &fonts), Err(PaperError::CharactersMissing { .. })));
    // Without any font there is no paper.
    assert!(matches!(pages(&layout, &Fonts::default()), Err(PaperError::FontsMissing(_))));

    // All fonts of the layouts that come with the Windows app.
    let built_in = ["Arial", "Courier New", "Microsoft Sans Serif", "Tahoma", "Times New Roman"].map(|name| Font::new(name, 9.0));
    assert!(fonts.missing(&built_in).is_empty());
    assert_eq!(self::fonts().replaced(&built_in), ["Tahoma"]);
    let label = samples::sample_label();
    assert_eq!(fonts.replaced(&label.fonts()), ["Microsoft Sans Serif"], "nobody has said here what stands in for it");
    let fonts = self::fonts();
    assert!(pages(&label, &fonts).is_ok());
    assert_eq!(fonts.standing_in(&label.fonts()), [("Microsoft Sans Serif".to_owned(), "Liberation Sans".to_owned())]);
}

#[test]
fn letters_that_the_font_lacks_are_named() {
    let fonts = fonts();
    let print = |text| pages(&sheet(vec![field([0, 0, 100, 14], Font::new("Arial", 9.0), Align::Left, text)]), &fonts);
    match print("a 漢 b 字 漢") {
        Err(PaperError::CharactersMissing { font, characters }) => {
            assert_eq!(font, "Arial");
            assert_eq!(characters, ['字', '漢']);
        }
        other => panic!("{other:?}"),
    }
    assert!(matches!(print("שלום"), Err(PaperError::RightToLeft)));
}

#[test]
fn a_paper_without_content_is_an_empty_page() {
    let empty = Grid { columns: samples::statement().fields.iter().find_map(columns).expect("a table"), ..Grid::default() };
    let table =
        Field { growth: Growth::DownGlobal, content: Content::Grid(empty), ..field([50, 50, 300, 31], Font::new("Arial", 9.0), Align::Left, "") };
    for fields in [vec![], vec![field([50, 50, 300, 14], Font::new("Arial", 9.0), Align::Left, " \r\n")], vec![table]] {
        let pages = print(&sheet(fields));
        assert_eq!(pages.len(), 1);
        assert!(pages[0].texts.is_empty() && pages[0].lines.is_empty());
    }
    let fonts = fonts();
    let drawer = TypstDrawer::new(&fonts).expect("a drawer");
    assert!(matches!(drawer.pdf("Test", &[]), Err(PaperError::NoPages)));
}

fn columns(field: &Field) -> Option<Vec<paper::Column>> {
    if let Content::Grid(grid) = &field.content { Some(grid.columns.clone()).filter(|columns| !columns.is_empty()) } else { None }
}

#[test]
fn a_text_over_many_pages_loses_no_line() {
    let lines: Vec<String> = (1..=3000).map(|n| format!("Line {n}")).collect();
    let long = Field { growth: Growth::DownLocal, ..field([50, 100, 300, 14], Font::new("Arial", 9.0), Align::Left, &lines.join("\r\n")) };
    let after = field([50, 120, 300, 14], Font::new("Arial", 9.0), Align::Left, "After it");
    let pages = print(&sheet(vec![long, after]));
    assert!((40..60).contains(&pages.len()), "{} pages", pages.len());
    let mut all: Vec<&str> = pages.iter().flat_map(words).collect();
    assert_eq!(all.pop(), Some("After it"));
    assert_eq!(all, lines);
}

#[test]
fn a_table_over_many_pages_loses_no_row_and_has_its_header_on_each() {
    let mut layout = samples::statement();
    for field in &mut layout.fields {
        if let Content::Grid(grid) = &mut field.content
            && grid.rows.len() > 1
        {
            let row = Row { title: None, ..grid.rows[0].clone() };
            grid.rows = (1..=2000).map(|n| Row { cells: [&[format!("N{n}")], &row.cells[1..]].concat(), ..row.clone() }).collect();
        }
    }
    let pages = print(&layout);
    assert!((25..40).contains(&pages.len()), "{} pages", pages.len());
    let numbers: Vec<&str> = pages.iter().flat_map(words).filter(|word| word.strip_prefix('N').is_some_and(|n| n.parse::<u32>().is_ok())).collect();
    assert_eq!(numbers, (1..=2000).map(|n| format!("N{n}")).collect::<Vec<_>>());
    for page in &pages[..pages.len() - 1] {
        assert_eq!(words(page).iter().filter(|word| **word == "Description").count(), 1);
    }
}

#[test]
fn what_no_paper_has_is_refused() {
    let fonts = fonts();
    let arial = || Font::new("Arial", 9.0);
    let usual = || field([50, 50, 300, 14], arial(), Align::Left, "a");
    let refused = |layout: &Layout| assert!(matches!(pages(layout, &fonts), Err(PaperError::Layout(_))), "{:?}", layout.fields.first());
    for place in [[i32::MAX, 0, 10, 10], [0, i32::MIN, 10, 10], [0, 0, i32::MAX, 10], [0, 0, 10, i32::MAX]] {
        refused(&sheet(vec![field(place, arial(), Align::Left, "a")]));
    }
    for size in [0.0, -9.0, 1e9, f64::NAN, f64::INFINITY] {
        refused(&sheet(vec![field([50, 50, 300, 14], Font::new("Arial", size), Align::Left, "a")]));
    }
    for (width, height) in [(0, 1100), (850, 0), (850, i32::MAX), (-850, 1100)] {
        refused(&Layout { width, height, ..sheet(vec![usual()]) });
    }
    // Too many pages: by the place of a field, and by a text.
    refused(&sheet(vec![field([50, 900_000, 300, 14], arial(), Align::Left, "a")]));
    refused(&sheet(vec![Field { growth: Growth::DownGlobal, ..field([50, 50, 300, 14], arial(), Align::Left, &"a\n".repeat(100_000)) }]));
    // A page that is hardly higher than its margins, and a font larger than the page, end all the same.
    for (height, size) in [(1, 9.0), (100, 9.0), (101, 9.0), (110, 9.0), (1100, 300.0)] {
        let text = Field { growth: Growth::DownLocal, ..field([50, 50, 300, 14], Font::new("Arial", size), Align::Left, "a b c d") };
        let _ = pages(&Layout { height, ..sheet(vec![text]) }, &fonts);
    }
}

#[test]
fn a_claim_whose_values_do_not_match_its_form_is_refused() {
    let fonts = fonts();
    let (form, filled) = samples::claim();
    let refused = |form: &ClaimForm, filled: &[Vec<String>]| assert!(matches!(claim_pages(form, filled, &fonts), Err(PaperError::Layout(_))));
    refused(&form, &[filled[0][1..].to_vec()]);
    refused(&form, &[[&filled[0][..], &["more".to_owned()]].concat()]);
    refused(&ClaimForm { offset_x: f64::NAN, ..form.clone() }, &filled);
    refused(&ClaimForm { width: 0.0, ..form.clone() }, &filled);
    let picture = Picture::new(1, 1, vec![9; 4].into()).expect("a point");
    let area = |x: f64, width: f64| Area { x, y: 100.0, width, height: 300.0 };
    refused(&ClaimForm { pictures: vec![(area(f64::NAN, 850.0), picture.clone())], ..form.clone() }, &filled);
    // A picture lies below all texts and is moved with them. One without a width is none.
    let own = ClaimForm {
        offset_x: 5.0,
        offset_y: -2.0,
        pictures: vec![(area(10.0, 850.0), picture.clone()), (area(10.0, 0.0), picture.clone())],
        ..form.clone()
    };
    let marks = claim_pages(&own, &filled, &fonts).expect("pages").remove(0).marks;
    let pictures: Vec<_> = marks.iter().enumerate().filter_map(|(at, mark)| matches!(mark, Mark::Picture(..)).then_some(at)).collect();
    assert_eq!((pictures, &marks[0]), (vec![0], &Mark::Picture(Area { x: 15.0, y: 98.0, width: 850.0, height: 300.0 }, picture)));
    // Several pages are one PDF.
    let pages = claim_pages(&form, &[filled[0].clone(), filled[0].clone()], &fonts).expect("pages");
    assert_eq!(read(&pages, &fonts).len(), 2);
}

/// A table with a title of its own, as the benefits of a treatment plan, a ticked box and a drawing.
#[test]
fn sums_titles_boxes_and_drawings_stand_where_the_app_prints_them() {
    let column = |heading: &str, width, align| paper::Column { heading: heading.to_owned(), width, align };
    let row = |text: &str, is_sum: bool| Row {
        cells: vec![text.to_owned(), "85.00".to_owned()],
        bold: is_sum,
        black_below: is_sum,
        color: Some(Color(255, 0, 0)),
        ..Row::default()
    };
    let grid = Grid {
        title: Some("Invented Benefits".to_owned()),
        may_vanish: true,
        columns: vec![column("Service", 200, Align::Left), column("Fee", 80, Align::Right)],
        rows: vec![row("One", false), row("Subtotal", true), row("Two", false)],
        ..Grid::default()
    };
    let field = |[x, y, width, height]: [i32; 4], growth, content| Field { x, y, width, height, growth, content };
    let text = Content::Text { text: "Below".to_owned(), font: Font::new("Arial", 9.0), align: Align::Left, color: Color::BLACK, whole: None };
    let layout = Layout {
        width: 850,
        height: 1100,
        one_page: false,
        landscape: false,
        may_cut: false,
        prescribed: Prescribed::No,
        fields: vec![
            field([100, 100, 400, 20], Growth::DownGlobal, Content::Grid(grid.clone())),
            field([100, 200, 300, 20], Growth::None, text),
            field([50, 20, 10, 12], Growth::None, Content::Cross),
            field(
                [300, 20, 100, 50],
                Growth::None,
                Content::Strokes { strokes: vec![vec![(1.0, 2.0), (30.0, 40.0), (50.0, 5.0)], vec![(9.0, 9.0)]], thickness: 2.0 },
            ),
        ],
    };
    let fonts = fonts();
    let made = paper::pages(&layout, &fonts).expect("a page");
    let [page] = &made[..] else { panic!("{} pages", made.len()) };
    let said = |wanted: &str| {
        let found = page.marks.iter().find_map(|mark| match mark {
            Mark::Text { text, x, baseline, color, .. } if text == wanted => Some((*x, *baseline, *color)),
            _ => None,
        });
        found.unwrap_or_else(|| panic!("no {wanted}"))
    };
    let (title, heading, first) = (said("Invented Benefits"), said("Service"), said("One"));
    assert!(title.0 > 200.0 && title.0 < 300.0, "in the middle of the field, which is wider than the table: {}", title.0);
    assert!(title.1 < 118.0 && heading.1 > 118.0 && heading.1 < 133.0 && first.1 > 133.0);
    assert_eq!((title.2, first.2), (Color::BLACK, Color(255, 0, 0)));
    let lines = |thick: f64| {
        let line = |mark: &Mark| match mark {
            Mark::Line { from, to, thickness, .. } if (thickness - thick).abs() < 1e-9 => Some((*from, *to)),
            _ => None,
        };
        page.marks.iter().filter_map(line).collect::<Vec<_>>()
    };
    assert_eq!(lines(1.6), [((50.0, 20.0), (60.0, 32.0)), ((60.0, 20.0), (50.0, 32.0))]);
    assert_eq!(lines(2.0), [((301.0, 22.0), (330.0, 60.0)), ((330.0, 60.0), (350.0, 25.0))]);

    let nothing = Layout { fields: vec![field([100, 100, 400, 20], Growth::DownGlobal, Content::Grid(Grid { rows: vec![], ..grid }))], ..layout };
    assert!(paper::pages(&nothing, &fonts).expect("a page")[0].marks.is_empty(), "without rows there is no title either");
}

/// A prescription, 425 by 550: a text of its own in the field for the directions, a name below it, and a line to sign at the foot.
/// A paper of one page with directions in a field of 300 by 20 and a line below it.
fn prescription(directions: &str, size: f64, growth: Growth, sig: &Whole) -> Result<Vec<Page>, PaperError> {
    let arial = |size: f64| Font::new("Arial", size);
    let mut text = Field { growth, ..field([50, 200, 300, 20], arial(size), Align::Left, directions) };
    if let Content::Text { whole, .. } = &mut text.content {
        *whole = Some(sig.clone());
    }
    let fields = vec![text, field([50, 225, 300, 16], arial(10.0), Align::Left, "Refills: 2")];
    pages(&Layout { width: 425, height: 550, one_page: true, landscape: false, may_cut: false, prescribed: Prescribed::No, fields }, &fonts())
}

fn said(pages: &[Page]) -> String {
    let text = |mark: &Mark| if let Mark::Text { text, .. } = mark { Some(text.clone()) } else { None };
    pages.iter().flat_map(|page| &page.marks).filter_map(text).collect::<Vec<_>>().join(" ")
}

/// The size of the letters of these words, in tenths of a point.
fn size_of(pages: &[Page], words: &str) -> i32 {
    let size =
        |mark: &Mark| if let Mark::Text { text, size, .. } = mark { text.starts_with(words).then_some((size * 7.2).round() as i32) } else { None };
    pages.iter().flat_map(|page| &page.marks).find_map(size).expect("it is there")
}

#[test]
fn directions_are_never_cut_off_without_a_word() {
    let words = |count: usize| (1..=count).map(|at| format!("word{at}")).collect::<Vec<_>>().join(" ");
    let sig = Whole {
        name: "Directions (Sig)".into(),
        smallest: Some(8.0),
        refuses: true,
        is: Is::Filled,
        part: None,
        tails: true,
        shorter: Vec::new(),
        needs_shortest: false,
    };
    // Every length, so that one that just fills a line is among them.
    let (mut sizes, mut refused) = (Vec::new(), 0);
    for count in 1..30 {
        match prescription(&words(count), 12.0, Growth::None, &sig) {
            Ok(made) => {
                assert!(said(&made).contains(&words(count)) && refused == 0, "{count} words: {}", said(&made));
                assert_eq!(size_of(&made, "Refills: 2"), 100, "nothing else changes");
                sizes.push(size_of(&made, "word1"));
            }
            Err(PaperError::NoRoom(what)) => {
                assert_eq!(what, ["Directions (Sig)"]);
                refused += 1;
            }
            Err(other) => panic!("{other}"),
        }
    }
    assert!(refused > 0 && sizes.first() == Some(&120), "{sizes:?}");
    assert!(sizes.is_sorted_by(|one, next| one >= next) && sizes.iter().all(|size| (80..=120).contains(size) && size % 5 == 0), "{sizes:?}");
    assert!(sizes.last().is_some_and(|size| *size < 120), "some fit only when they are smaller: {sizes:?}");
    // A font that is smaller already stays.
    assert_eq!(size_of(&prescription("Once a day", 7.0, Growth::None, &sig).expect("it fits"), "Once"), 70);

    // One that grows has room, until it comes to the end of the only page.
    let made = prescription(&words(60), 12.0, Growth::DownLocal, &sig).expect("there is room");
    assert!(said(&made).contains(&words(60)) && size_of(&made, "word1") == 120);
    assert!(matches!(prescription(&words(900), 12.0, Growth::DownLocal, &sig), Err(PaperError::NoRoom(_))));

    // A name is asked about, and is then as large as the layout has it.
    let name = Whole {
        name: "pat.nameFL".into(),
        smallest: Some(6.0),
        refuses: false,
        is: Is::Address,
        part: None,
        tails: true,
        shorter: Vec::new(),
        needs_shortest: false,
    };
    let long = words(60);
    assert!(matches!(prescription(&long, 12.0, Growth::None, &name), Err(PaperError::Cut(what)) if what == ["pat.nameFL"]));
    let text = Content::Text { text: long, font: Font::new("Arial", 12.0), align: Align::Left, color: Color::BLACK, whole: Some(name) };
    let cut = Field { content: text, ..field([50, 200, 300, 20], Font::new("Arial", 12.0), Align::Left, "") };
    let layout = Layout { width: 425, height: 550, one_page: true, landscape: false, may_cut: true, prescribed: Prescribed::No, fields: vec![cut] };
    let made = pages(&layout, &fonts()).expect("somebody has agreed");
    assert!(size_of(&made, "word1") == 120 && !said(&made).contains("word60"));
}

/// Of a box for a signature at this height, with a text above it that grows and one below it: on which page its line stands and how far down, and the same of the
/// text below it.
fn signed_at(y: i32, high: i32, landscape: bool) -> [(usize, f64); 2] {
    let (width, height) = if landscape { (1100, 850) } else { (850, 1100) };
    let part = Field { x: 1, y: 2, width: 300, height: 0, growth: Growth::None, content: Content::Line(Color(0, 0, 255)) };
    let arial = || Font::new("Arial", 9.0);
    let fields = vec![
        field([50, y - 100, 300, 14], arial(), Align::Left, "Above"),
        Field { x: 50, y, width: 362, height: high, growth: Growth::None, content: Content::Signature(vec![part]) },
        field([50, y + 140, 300, 14], arial(), Align::Left, "Below"),
    ];
    let made =
        pages(&Layout { width, height, one_page: false, landscape, may_cut: false, prescribed: Prescribed::No, fields }, &fonts()).expect("pages");
    // A box over two pages is drawn on both, on the second above its edge.
    let place = |wanted: &dyn Fn(&Mark) -> Option<f64>| {
        let all = made.iter().enumerate().flat_map(|(at, page)| page.marks.iter().filter_map(wanted).map(move |down| (at + 1, down)));
        let all: Vec<_> = all.filter(|(_, down)| *down >= 0.0).collect();
        let [once] = all[..] else { panic!("drawn {} times", all.len()) };
        once
    };
    let line = |mark: &Mark| match mark {
        Mark::Line { from, color: Color(0, 0, 255), .. } => Some(from.1),
        _ => None,
    };
    let below = |mark: &Mark| match mark {
        Mark::Text { text, baseline, .. } if text == "Below" => Some((baseline - ARIAL * 12.5).round()),
        _ => None,
    };
    [place(&line), place(&below)]
}

#[test]
fn the_end_of_a_page_never_cuts_a_signature() {
    // The first page ends at 1040, as what is below makes a second one. The box goes to 1041, and that is 41 on the second page.
    assert_eq!(signed_at(980, 80, false), [(2, 43.0), (2, 181.0)]);
    // It ends just there.
    assert_eq!(signed_at(960, 80, false), [(1, 962.0), (2, 100.0)]);
    // Everything ends above 1100. Then there is one page, which ends at its edge.
    assert_eq!(signed_at(940, 120, false), [(1, 942.0), (1, 1080.0)]);
    // No page is high enough for it.
    assert_eq!(signed_at(200, 1001, false), [(1, 202.0), (1, 340.0)]);
    // On its side: the first page ends at 790, and the second shows what begins at 750. The Windows app sets the box at 1041 here too.
    assert_eq!(signed_at(730, 80, true), [(2, 293.0), (2, 431.0)]);
}

fn chart(rows: Vec<paper::ChartRow>, signature: Option<&str>) -> paper::ChartPaper {
    let column = |heading: &str, width, align| paper::ChartColumn { heading: heading.to_owned(), width, align };
    paper::ChartPaper {
        title: "Chart Progress Notes".to_owned(),
        head: paper::ChartHead::EveryPage {
            day: "1/5/2026".to_owned(),
            patient: "Maria Muster - 912".to_owned(),
            shorter: "M. Muster - 912".to_owned(),
        },
        about: vec!["All dates".to_owned(), "All 3 entries".to_owned()],
        columns: vec![
            column("Date", 72.0, Align::Left),
            column("Th", 27.0, Align::Left),
            column("Description", 300.0, Align::Left),
            column("Amount", 54.0, Align::Right),
        ],
        rows,
        signature: signature.map(str::to_owned),
        foot: "Printed as shown on the screen".to_owned(),
    }
}

fn entry(text: &str, note: &str) -> paper::ChartRow {
    paper::ChartRow {
        cells: vec!["1/5/2026".to_owned(), "14".to_owned(), text.to_owned(), "85.00".to_owned()],
        note: note.to_owned(),
        color: Color::BLACK,
        ground: None,
    }
}

/// All texts of a page, from top to bottom.
fn lines_of(page: &Page) -> Vec<(f64, String)> {
    let text = |mark: &Mark| if let Mark::Text { text, baseline, .. } = mark { Some((*baseline, text.clone())) } else { None };
    page.marks.iter().filter_map(text).collect()
}

/// A note of several pages is there word for word, in its order, and every page has its head, its headings and its foot.
#[test]
fn a_long_note_goes_on_and_nothing_of_it_is_lost() {
    let note: Vec<String> = (1..=1500).map(|number| format!("word{number}")).collect();
    let fonts = fonts();
    let pages = paper::chart_pages(&chart(vec![entry("first", ""), entry("long", &note.join(" ")), entry("last", "two\r\nlines")], None), &fonts)
        .expect("pages");
    assert!(pages.len() > 1, "{} pages", pages.len());
    let mut found = Vec::new();
    for (at, page) in pages.iter().enumerate() {
        let words = lines_of(page);
        let has = |text: &str| words.iter().any(|(_, one)| one == text);
        assert!(has("Chart Progress Notes") && has("Maria Muster - 912") && has("Description") && has("Printed as shown on the screen"));
        assert!(has(&format!("Page {} / {}", at + 1, pages.len())));
        assert!(words.iter().all(|(baseline, _)| *baseline < 1070.0), "nothing runs off the page");
        found.extend(words.iter().flat_map(|(_, text)| text.split(' ')).filter(|word| word.starts_with("word")).map(str::to_owned));
    }
    assert_eq!(found, note);
}

#[test]
fn entries_go_to_the_next_page_whole_and_the_signature_is_never_alone() {
    let fonts = fonts();
    for count in 40..75 {
        let rows = (1..=count).map(|number| entry(&format!("entry {number}"), "")).collect();
        let pages = paper::chart_pages(&chart(rows, Some("Signature____")), &fonts).expect("pages");
        let last = lines_of(&pages[pages.len() - 1]);
        assert!(
            last.iter().any(|(_, text)| text == "Signature____") && last.iter().any(|(_, text)| *text == format!("entry {count}")),
            "{count} entries"
        );
        let all: Vec<String> = pages.iter().flat_map(lines_of).map(|(_, text)| text).filter(|text| text.starts_with("entry ")).collect();
        assert_eq!(all.len(), count);
    }
}

#[test]
fn a_chart_that_cannot_be_drawn_whole_is_no_paper() {
    let fonts = fonts();
    let endless = "very long ".repeat(4000);
    assert!(
        matches!(paper::chart_pages(&chart(vec![entry(&endless, "")], None), &fonts), Err(PaperError::Layout(_))),
        "a cell doesn't go over pages"
    );
    let strange = paper::chart_pages(&chart(vec![entry("x", "two tablets \u{1F48A}")], None), &fonts);
    assert!(matches!(strange, Err(PaperError::CharactersMissing { .. })), "a letter that no font has isn't left out");
    let mut wrong = chart(vec![entry("x", "")], None);
    wrong.columns.pop();
    assert!(matches!(paper::chart_pages(&wrong, &fonts), Err(PaperError::Layout(_))));
}
