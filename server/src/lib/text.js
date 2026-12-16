// Text utilities: cleaning, sentence splitting, chunking and tokenising for BM25.

const STOP = new Set(
  "a an and are as at be been but by can could did do does for from had has have how i if in into is it its may might more most must no not of on or our out over shall should so such than that the their them then there these they this those to too under up was we were what when where which while who whom why will with would you your".split(
    " ",
  ),
);

export function clean(text) {
  return String(text ?? "")
    .replace(/\u0000/g, "")
    .replace(/-\n(?=[a-z])/g, "") // re-join words hyphenated across lines
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

export function sentences(text) {
  return clean(text)
    .replace(/\n+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9("'])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
}

/**
 * Splits each page into overlapping windows of roughly `size` words, keeping
 * sentence boundaries where possible and remembering the page number for citations.
 */
export function chunkPages(pages, size = 110, overlap = 25) {
  const chunks = [];
  for (const { page, text } of pages) {
    const sents = sentences(text);
    let current = [];
    let words = 0;
    const flush = () => {
      if (current.length) chunks.push({ page, text: current.join(" ") });
    };
    for (const s of sents) {
      const w = s.split(/\s+/).length;
      if (words + w > size && current.length) {
        flush();
        // carry the tail of the previous chunk forward as overlap
        const tail = [];
        let tw = 0;
        for (let i = current.length - 1; i >= 0 && tw < overlap; i--) {
          tail.unshift(current[i]);
          tw += current[i].split(/\s+/).length;
        }
        current = tail;
        words = tw;
      }
      current.push(s);
      words += w;
    }
    flush();
    // pages with no sentence punctuation (slides, lists) still get indexed
    if (!sents.length && clean(text).length > 30) chunks.push({ page, text: clean(text).slice(0, 1200) });
  }
  return chunks;
}

export function tokens(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => (t.length > 5 ? t.replace(/(ing|ed)$/, "") : t).replace(/([^s])s$/, "$1")); // tiny stemmer
}
