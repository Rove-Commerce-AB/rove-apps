import { describe, expect, it } from "vitest";
import { extractReleaseNotesInstructions } from "@/lib/workReleaseNotesParse";

describe("extractReleaseNotesInstructions", () => {
  it("returns empty when section missing", () => {
    expect(extractReleaseNotesInstructions("# Hello\n\nNo section")).toBe("");
  });

  it("extracts the Release notes section body", () => {
    const md = `# Project

## Coding
Use TypeScript.

## Release notes
Skriv på svenska.
Kort och kundvänligt.

## Other
Ignore me.
`;
    expect(extractReleaseNotesInstructions(md)).toBe(
      "Skriv på svenska.\nKort och kundvänligt."
    );
  });

  it("takes the rest of the file when Release notes is last", () => {
    const md = `## Setup
x

## Release notes
Only this.
`;
    expect(extractReleaseNotesInstructions(md)).toBe("Only this.");
  });
});
