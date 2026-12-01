import { convert } from "html-to-text";
import { describe, expect, it } from "vitest";
import { toPlainText } from "./text";

describe("HTML text helpers", () => {
  it.each([undefined, null, 42, {}, []])("rejects non-text provider content: %s", (value) => {
    expect(toPlainText(value)).toBeNull();
  });

  it("limits the default display text to 3000 characters", () => {
    expect(toPlainText("x".repeat(3001))).toBe("x".repeat(3000));
  });

  it("keeps converter output across repeated inputs, whitespace, entities and truncation", () => {
    const inputs = [
      "<p>one &amp; two</p><p>next</p>",
      "a\n  b\t c",
      "",
      "<ul><li>item</li></ul>",
      "&nbsp; &lt;b&gt;",
      "<table><tr><td>a</td><td>b</td></tr></table>",
    ];
    for (let pass = 0; pass < 3; pass++) {
      for (const input of inputs) {
        const expected = convert(input, { preserveNewlines: true, wordwrap: false })
          .replace(/[\t ]*\n[\t ]*/g, "\n")
          .trim();
        expect(toPlainText(input, 8)).toBe(expected ? expected.slice(0, 8) : null);
      }
    }
  });

  it.each([
    {
      label: "converts markup and decodes nested entities once",
      input: "<p>one &amp;lt; two</p><p>three</p>",
      expected: "one &lt; two\n\nthree",
    },
    {
      label: "keeps markup revealed by decoding a text entity as text",
      input: "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>",
      expected: "<script>alert(1)</script>",
    },
    {
      label: "handles incomplete HTML tags",
      input: "<b>unfinished",
      expected: "unfinished",
    },
  ])("$label", ({ input, expected }) => {
    expect(toPlainText(input)).toBe(expected);
  });
});
