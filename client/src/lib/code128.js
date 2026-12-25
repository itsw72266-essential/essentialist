// Code128 (Subset B) encoder — produces a real, scannable barcode instead
// of decorative random-width bars. Pure JS, no DOM/canvas, so it runs the
// same way in the browser (ReceiptPrinter) and on the server (order emails).
//
// Table source: JsBarcode's CODE128 constants (MIT licensed),
// https://github.com/lindell/JsBarcode/blob/master/src/barcodes/CODE128/constants.js
// Each entry is the 11-module bar(1)/space(0) pattern for symbol values
// 0-102, plus Start B (104) and Stop (106); the last entry (Stop) has 13
// modules. Set B covers ASCII 32-126, which comfortably covers order IDs,
// UUIDs and transaction references.
const BARS = {
  0: "11011001100",
  1: "11001101100",
  2: "11001100110",
  3: "10010011000",
  4: "10010001100",
  5: "10001001100",
  6: "10011001000",
  7: "10011000100",
  8: "10001100100",
  9: "11001001000",
  10: "11001000100",
  11: "11000100100",
  12: "10110011100",
  13: "10011011100",
  14: "10011001110",
  15: "10111001100",
  16: "10011101100",
  17: "10011100110",
  18: "11001110010",
  19: "11001011100",
  20: "11001001110",
  21: "11011100100",
  22: "11001110100",
  23: "11101101110",
  24: "11101001100",
  25: "11100101100",
  26: "11100100110",
  27: "11101100100",
  28: "11100110100",
  29: "11100110010",
  30: "11011011000",
  31: "11011000110",
  32: "11000110110",
  33: "10100011000",
  34: "10001011000",
  35: "10001000110",
  36: "10110001000",
  37: "10001101000",
  38: "10001100010",
  39: "11010001000",
  40: "11000101000",
  41: "11000100010",
  42: "10110111000",
  43: "10110001110",
  44: "10001101110",
  45: "10111011000",
  46: "10111000110",
  47: "10001110110",
  48: "11101110110",
  49: "11010001110",
  50: "11000101110",
  51: "11011101000",
  52: "11011100010",
  53: "11011101110",
  54: "11101011000",
  55: "11101000110",
  56: "11100010110",
  57: "11101101000",
  58: "11101100010",
  59: "11100011010",
  60: "11101111010",
  61: "11001000010",
  62: "11110001010",
  63: "10100110000",
  64: "10100001100",
  65: "10010110000",
  66: "10010000110",
  67: "10000101100",
  68: "10000100110",
  69: "10110010000",
  70: "10110000100",
  71: "10011010000",
  72: "10011000010",
  73: "10000110100",
  74: "10000110010",
  75: "11000010010",
  76: "11001010000",
  77: "11110111010",
  78: "11000010100",
  79: "10001111010",
  80: "10100111100",
  81: "10010111100",
  82: "10010011110",
  83: "10111100100",
  84: "10011110100",
  85: "10011110010",
  86: "11110100100",
  87: "11110010100",
  88: "11110010010",
  89: "11011011110",
  90: "11011110110",
  91: "11110110110",
  92: "10101111000",
  93: "10100011110",
  94: "10001011110",
  95: "10111101000",
  96: "10111100010",
  97: "11110101000",
  98: "11110100010",
  99: "10111011110",
  100: "10111101110",
  101: "11101011110",
  102: "11110101110",
  104: "11010010000", // Start B
  106: "1100011101011", // Stop
};

const START_B = 104;
const STOP = 106;

/**
 * Encodes `text` as Code128 Set B and returns the full module pattern: a
 * string of "1"s (bar) and "0"s (space), start/data/checksum/stop symbols
 * concatenated with no gaps — exactly how the physical barcode's modules
 * read left to right.
 *
 * Set B only covers ASCII 32-126; any other character (e.g. from a UUID's
 * surrounding text) is replaced with "-" so this never throws on an
 * arbitrary order ID or transaction reference.
 */
export function encodeCode128B(text) {
  const safe = String(text ?? "").replace(/[^\x20-\x7E]/g, "-");
  const chars = safe.length ? [...safe] : ["-"];
  const values = chars.map((ch) => {
    const code = ch.charCodeAt(0) - 32;
    return code >= 0 && code <= 94 ? code : "-".charCodeAt(0) - 32;
  });

  let checksum = START_B;
  values.forEach((value, index) => {
    checksum += value * (index + 1);
  });
  checksum %= 103;

  const symbols = [START_B, ...values, checksum, STOP];
  return symbols.map((symbol) => BARS[symbol]).join("");
}

/**
 * Converts the module pattern into merged bar rectangles (consecutive "1"
 * modules combined into one rect) scaled by `moduleWidth`, ready to drop
 * straight into an <svg> as <rect> elements.
 */
export function code128ToRects(text, moduleWidth = 2) {
  const pattern = encodeCode128B(text);
  const rects = [];
  let i = 0;
  while (i < pattern.length) {
    const bit = pattern[i];
    let j = i;
    while (j < pattern.length && pattern[j] === bit) j += 1;
    if (bit === "1") {
      rects.push({ x: i * moduleWidth, width: (j - i) * moduleWidth });
    }
    i = j;
  }
  return { rects, totalWidth: pattern.length * moduleWidth };
}
