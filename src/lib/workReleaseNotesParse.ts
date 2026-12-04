/**
 * Extract instructions under "## Release notes" from project agents.md.
 * Stops at the next ## heading.
 */
export function extractReleaseNotesInstructions(agentsMd: string): string {
  const text = agentsMd.replace(/\r\n/g, "\n");
  const header = /^##\s+Release notes[ \t]*$/gim;
  const match = header.exec(text);
  if (!match || match.index == null) return "";
  let bodyStart = match.index + match[0].length;
  if (text[bodyStart] === "\n") bodyStart += 1;
  const rest = text.slice(bodyStart);
  const nextHeading = rest.search(/^##[ \t]+\S/m);
  const body = nextHeading === -1 ? rest : rest.slice(0, nextHeading);
  return body.trim();
}
