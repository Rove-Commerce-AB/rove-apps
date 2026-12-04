import { describe, expect, it } from "vitest";
import { markdownToHtml, markdownToPlainText } from "./copyMarkdown";

describe("markdownToPlainText", () => {
  it("strips headings and emphasis", () => {
    expect(
      markdownToPlainText("## Nyheter\n\n**Viktigt** och *bra*")
    ).toBe("Nyheter\n\nViktigt och bra");
  });

  it("keeps list content", () => {
    expect(markdownToPlainText("- En sak\n- Två")).toBe("• En sak\n• Två");
  });
});

describe("markdownToHtml", () => {
  it("renders headings and lists", () => {
    const html = markdownToHtml("## Nyheter\n\n- Punkt **ett**");
    expect(html).toContain("<h2>Nyheter</h2>");
    expect(html).toContain("<ul>");
    expect(html).toContain("<li>Punkt <strong>ett</strong></li>");
  });
});
