//! Evidence pictures (finding O1-24 of milestone E's walkthroughs; the owner's decision of
//! 2026-12-01): a measuring tool keeps what it computed that lets a person confirm or deny
//! its number by eye, and draws it as a picture. This is the one drawing helper those
//! pictures share: a picture of red, green and blue, a few marks on it (a line, a closed
//! outline), an integer enlargement for a small picture, a caption strip with a key, and
//! the picture's PNG.
//!
//! A tool keeps its picture as a diagnostic, written with
//! [`Diagnostics::write_exact`](crate::contract::Diagnostics::write_exact) as `check`
//! keeps the images it showed its judge: never as an output, so no judge and no later
//! step is handed it. Replay compares every diagnostic whole, so everything here is
//! deterministic: whole numbers and IEEE arithmetic on the values a tool gives, one
//! fixed font, and the core's one PNG encoder ([`crate::identity::encode::png_of`]).
//!
//! A picture is drawn from the arrays the tool's number was computed from, at the size
//! they were computed at; an enlargement repeats each pixel, so what was counted stays
//! countable. Nothing here works anything out again.

use crate::identity::encode::{Channels, png_of};

/// A colour: red, green and blue.
pub type Rgb = [u8; 3];

/// The ground of a caption strip, and the colour of its words.
const STRIP: Rgb = [24, 24, 24];
const INK: Rgb = [235, 235, 235];
/// A glyph of the font is 5 by 7 cells; a character takes 6 across and a line 10 down.
const GLYPH_W: u32 = 5;
const GLYPH_H: u32 = 7;
const ADVANCE: u32 = 6;
const LINE: u32 = 10;
/// The space around a caption's text, and the side of a key's swatch.
const PAD: u32 = 6;
const SWATCH: u32 = 7;

/// A picture smaller than this on its longer side is enlarged to at least it, by a whole
/// factor ([`enlargement`]), so its caption fits and its pixels can be seen.
pub const LEGIBLE_SIDE: u32 = 384;
/// The largest enlargement.
const MOST_ENLARGED: u32 = 8;

/// A picture to draw on: `width` by `height` pixels, row by row, three bytes a pixel.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Picture {
    width: u32,
    height: u32,
    rgb: Vec<u8>,
}

/// One line of a caption: its words, and the colour of the swatch before them when it is
/// a line of the key.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Caption {
    pub swatch: Option<Rgb>,
    pub text: String,
}

impl Caption {
    /// A line of the key: the swatch, then what the colour means.
    pub fn key(swatch: Rgb, text: &str) -> Caption {
        Caption {
            swatch: Some(swatch),
            text: text.to_owned(),
        }
    }

    /// A line of words alone.
    pub fn words(text: &str) -> Caption {
        Caption {
            swatch: None,
            text: text.to_owned(),
        }
    }
}

/// A value from 0 to 1 as a channel, rounded.
pub fn channel(value: f64) -> u8 {
    (value.clamp(0.0, 1.0) * 255.0).round() as u8
}

/// A colour scaled by `by`, from 0 (black) to 1 (the colour).
pub fn scaled(colour: Rgb, by: f64) -> Rgb {
    colour.map(|c| channel(f64::from(c) / 255.0 * by))
}

/// The whole factor that brings a picture of these sides to at least [`LEGIBLE_SIDE`] on
/// its longer side, at most [`MOST_ENLARGED`]; 1 for a picture that is large enough.
pub fn enlargement(width: u32, height: u32) -> u32 {
    let longer = width.max(height).max(1);
    LEGIBLE_SIDE.div_ceil(longer).clamp(1, MOST_ENLARGED)
}

impl Picture {
    /// A picture of one colour.
    pub fn new(width: u32, height: u32, ground: Rgb) -> Picture {
        let pixels = width as usize * height as usize;
        Picture {
            width,
            height,
            rgb: ground.repeat(pixels),
        }
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    /// The pixel at `(x, y)`, which must be inside.
    pub fn get(&self, x: u32, y: u32) -> Rgb {
        let at = (y as usize * self.width as usize + x as usize) * 3;
        [self.rgb[at], self.rgb[at + 1], self.rgb[at + 2]]
    }

    /// Paints the pixel at `(x, y)`; a pixel outside is left alone.
    pub fn set(&mut self, x: i64, y: i64, colour: Rgb) {
        if x < 0 || y < 0 || x >= i64::from(self.width) || y >= i64::from(self.height) {
            return;
        }
        let at = (y as usize * self.width as usize + x as usize) * 3;
        self.rgb[at..at + 3].copy_from_slice(&colour);
    }

    /// The line from `from` to `to`, in pixel coordinates whose pixel `(i, j)` covers
    /// `[i, i+1) × [j, j+1)`: clipped to the picture first, so an end far outside costs
    /// nothing, then stepped one pixel at a time.
    pub fn line(&mut self, from: (f64, f64), to: (f64, f64), colour: Rgb) {
        let Some((a, b)) = clipped(from, to, f64::from(self.width), f64::from(self.height)) else {
            return;
        };
        let (x0, y0) = (a.0.floor() as i64, a.1.floor() as i64);
        let (x1, y1) = (b.0.floor() as i64, b.1.floor() as i64);
        let (dx, dy) = ((x1 - x0).abs(), -(y1 - y0).abs());
        let (sx, sy) = (if x0 < x1 { 1 } else { -1 }, if y0 < y1 { 1 } else { -1 });
        let (mut x, mut y, mut error) = (x0, y0, dx + dy);
        loop {
            self.set(x, y, colour);
            if x == x1 && y == y1 {
                break;
            }
            let twice = 2 * error;
            if twice >= dy {
                error += dy;
                x += sx;
            }
            if twice <= dx {
                error += dx;
                y += sy;
            }
        }
    }

    /// The closed outline through `points`, in order.
    pub fn outline(&mut self, points: &[(f64, f64)], colour: Rgb) {
        for (at, from) in points.iter().enumerate() {
            let to = points[(at + 1) % points.len()];
            self.line(*from, to, colour);
        }
    }

    /// The picture with each pixel repeated `factor` times across and down.
    pub fn enlarged(&self, factor: u32) -> Picture {
        let factor = factor.max(1);
        if factor == 1 {
            return self.clone();
        }
        let (width, height) = (self.width * factor, self.height * factor);
        let mut rgb = Vec::with_capacity(width as usize * height as usize * 3);
        for y in 0..height {
            for x in 0..width {
                rgb.extend_from_slice(&self.get(x / factor, y / factor));
            }
        }
        Picture { width, height, rgb }
    }

    /// The picture inside a border `pad` pixels wide of `ground`: room for a mark that
    /// lies on or just past the picture's edge, such as a frame that matches it.
    pub fn bordered(&self, pad: u32, ground: Rgb) -> Picture {
        let mut out = Picture::new(self.width + 2 * pad, self.height + 2 * pad, ground);
        for y in 0..self.height {
            let from = y as usize * self.width as usize * 3;
            let to = ((y + pad) as usize * out.width as usize + pad as usize) * 3;
            let row = self.width as usize * 3;
            out.rgb[to..to + row].copy_from_slice(&self.rgb[from..from + row]);
        }
        out
    }

    /// The picture with a strip under it that holds the caption, each line wrapped at its
    /// spaces to the picture's width. Letters are written in capitals: the font has no
    /// others.
    pub fn captioned(&self, lines: &[Caption]) -> Picture {
        let room = self.width.saturating_sub(2 * PAD);
        let mut rows: Vec<(Option<Rgb>, String)> = Vec::new();
        for line in lines {
            let indent = if line.swatch.is_some() { 2 } else { 0 };
            let fits = ((room / ADVANCE) as usize).saturating_sub(indent).max(8);
            for (at, row) in wrapped(&line.text.to_uppercase(), fits)
                .into_iter()
                .enumerate()
            {
                let swatch = if at == 0 { line.swatch } else { None };
                let shown = if indent > 0 && at > 0 {
                    format!("  {row}")
                } else {
                    row
                };
                rows.push((swatch, shown));
            }
        }
        let strip = if rows.is_empty() {
            0
        } else {
            2 * PAD + LINE * rows.len() as u32 - (LINE - GLYPH_H)
        };
        let mut out = Picture::new(self.width, self.height + strip, STRIP);
        out.rgb[..self.rgb.len()].copy_from_slice(&self.rgb);
        for (at, (swatch, text)) in rows.iter().enumerate() {
            let top = self.height + PAD + LINE * at as u32;
            let mut left = PAD;
            if let Some(colour) = swatch {
                for y in 0..SWATCH {
                    for x in 0..SWATCH {
                        out.set(i64::from(left + x), i64::from(top + y), *colour);
                    }
                }
                left += 2 * ADVANCE;
            } else if text.starts_with("  ") {
                left += 2 * ADVANCE;
            }
            out.write(left, top, text.trim_start(), INK);
        }
        out
    }

    /// Writes `text` with its top left at `(left, top)`, one glyph a character.
    fn write(&mut self, left: u32, top: u32, text: &str, colour: Rgb) {
        for (at, c) in text.chars().enumerate() {
            let glyph = glyph(c);
            let x0 = left + ADVANCE * at as u32;
            for (row, bits) in glyph.iter().enumerate() {
                for column in 0..GLYPH_W {
                    if bits & (1 << (GLYPH_W - 1 - column)) != 0 {
                        self.set(i64::from(x0 + column), i64::from(top) + row as i64, colour);
                    }
                }
            }
        }
    }

    /// The picture as a PNG, by the core's one encoder: four channels, every pixel opaque.
    pub fn png(&self) -> Result<Vec<u8>, String> {
        let rgba: Vec<u8> = (self.rgb.as_chunks::<3>().0.iter())
            .flat_map(|p| [p[0], p[1], p[2], 255])
            .collect();
        png_of(&rgba, self.width, self.height, Channels::Rgba)
    }
}

/// The part of the segment from `a` to `b` inside `[0, width) × [0, height)`, by
/// Liang and Barsky's clipping; none when it misses the picture or an end is not a number.
fn clipped(
    a: (f64, f64),
    b: (f64, f64),
    width: f64,
    height: f64,
) -> Option<((f64, f64), (f64, f64))> {
    if ![a.0, a.1, b.0, b.1].iter().all(|v| v.is_finite()) {
        return None;
    }
    // Just inside the far edges, so the last pixel is the picture's own.
    let (right, bottom) = (width - 1e-6, height - 1e-6);
    let (dx, dy) = (b.0 - a.0, b.1 - a.1);
    let (mut low, mut high) = (0.0f64, 1.0f64);
    for (p, q) in [
        (-dx, a.0),
        (dx, right - a.0),
        (-dy, a.1),
        (dy, bottom - a.1),
    ] {
        if p == 0.0 {
            if q < 0.0 {
                return None;
            }
            continue;
        }
        let t = q / p;
        if p < 0.0 {
            low = low.max(t);
        } else {
            high = high.min(t);
        }
        if low > high {
            return None;
        }
    }
    let at = |t: f64| (a.0 + t * dx, a.1 + t * dy);
    Some((at(low), at(high)))
}

/// `text` broken at its spaces into rows of at most `fits` characters; a word longer than
/// a row is cut.
fn wrapped(text: &str, fits: usize) -> Vec<String> {
    let mut rows: Vec<String> = Vec::new();
    let mut row = String::new();
    for word in text.split(' ').filter(|word| !word.is_empty()) {
        let mut word: String = word.to_owned();
        while word.chars().count() > fits {
            if !row.is_empty() {
                rows.push(std::mem::take(&mut row));
            }
            let head: String = word.chars().take(fits).collect();
            word = word.chars().skip(fits).collect();
            rows.push(head);
        }
        let needed = row.chars().count() + usize::from(!row.is_empty()) + word.chars().count();
        if !row.is_empty() && needed > fits {
            rows.push(std::mem::take(&mut row));
        }
        if !row.is_empty() {
            row.push(' ');
        }
        row.push_str(&word);
    }
    if !row.is_empty() {
        rows.push(row);
    }
    rows
}

/// The 5 by 7 glyph of a character, a row a byte, its leftmost cell the highest of five
/// bits. A character the font does not hold is a question mark.
fn glyph(c: char) -> [u8; 7] {
    match c {
        ' ' => [0; 7],
        'A' => [0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
        'B' => [0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E],
        'C' => [0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E],
        'D' => [0x1E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1E],
        'E' => [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F],
        'F' => [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10],
        'G' => [0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F],
        'H' => [0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
        'I' => [0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E],
        'J' => [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0C],
        'K' => [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
        'L' => [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F],
        'M' => [0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11],
        'N' => [0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11],
        'O' => [0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
        'P' => [0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10],
        'Q' => [0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D],
        'R' => [0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11],
        'S' => [0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E],
        'T' => [0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
        'U' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
        'V' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04],
        'W' => [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0A],
        'X' => [0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11],
        'Y' => [0x11, 0x11, 0x11, 0x0A, 0x04, 0x04, 0x04],
        'Z' => [0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F],
        '0' => [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
        '1' => [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E],
        '2' => [0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F],
        '3' => [0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E],
        '4' => [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
        '5' => [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E],
        '6' => [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E],
        '7' => [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
        '8' => [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
        '9' => [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C],
        '.' => [0x00, 0x00, 0x00, 0x00, 0x00, 0x0C, 0x0C],
        ',' => [0x00, 0x00, 0x00, 0x00, 0x0C, 0x04, 0x08],
        ':' => [0x00, 0x0C, 0x0C, 0x00, 0x0C, 0x0C, 0x00],
        ';' => [0x00, 0x0C, 0x0C, 0x00, 0x0C, 0x04, 0x08],
        '-' => [0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00],
        '_' => [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1F],
        '+' => [0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00],
        '=' => [0x00, 0x00, 0x1F, 0x00, 0x1F, 0x00, 0x00],
        '%' => [0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03],
        '/' => [0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x00],
        '(' => [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
        ')' => [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
        '<' => [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02],
        '>' => [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08],
        '\'' => [0x0C, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00],
        _ => [0x0E, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_line_is_clipped_to_the_picture_and_a_caption_is_wrapped_under_it() {
        let mut picture = Picture::new(10, 10, [0, 0, 0]);
        // An end a billion pixels away costs nothing: it is clipped first.
        picture.line((-1e9, 5.5), (1e9, 5.5), [255, 0, 0]);
        assert!((0..10).all(|x| picture.get(x, 5) == [255, 0, 0]));
        assert!((0..10).all(|x| picture.get(x, 4) == [0, 0, 0]));
        picture.line((20.0, 20.0), (30.0, 30.0), [0, 255, 0]);
        picture.line((f64::NAN, 0.0), (5.0, 5.0), [0, 255, 0]);
        assert!(!picture.rgb.as_chunks::<3>().0.contains(&[0, 255, 0]));
        assert_eq!(
            wrapped("one two three four", 9),
            ["one two", "three", "four"]
        );
        assert_eq!(wrapped("abcdefghij", 4), ["abcd", "efgh", "ij"]);
        assert_eq!(enlargement(128, 96), 3);
        assert_eq!(enlargement(1024, 768), 1);
        let big = picture.enlarged(enlargement(10, 10));
        assert_eq!((big.width(), big.height()), (80, 80));
        let framed = big.bordered(2, [9, 9, 9]);
        assert_eq!((framed.width(), framed.height()), (84, 84));
        assert_eq!(
            (framed.get(0, 0), framed.get(2, 2 + 40)),
            ([9, 9, 9], [255, 0, 0])
        );
        let shown = big.captioned(&[Caption::key([255, 0, 0], "red: the line")]);
        assert!(shown.height() > big.height());
        assert_eq!(shown.get(PAD, big.height() + PAD), [255, 0, 0]);
        // One picture, one file, every time.
        assert_eq!(shown.png().unwrap(), shown.png().unwrap());
    }
}
