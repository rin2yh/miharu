import { compile } from "html-to-text";

const convert = compile({ preserveNewlines: true, wordwrap: false });

/** Converts upstream markup to display text. This is not an HTML sanitizer. */
export function toPlainText(value: unknown, maxLength = 3_000): string | null {
  if (typeof value !== "string") return null;
  const text = convert(value)
    .replace(/[\t ]*\n[\t ]*/g, "\n")
    .trim();
  return text ? text.slice(0, maxLength) : null;
}
