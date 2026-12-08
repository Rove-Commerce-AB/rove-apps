import "server-only";

import { generateVertexGeminiText } from "@/lib/vertexGemini";
import { normalizeHostname } from "@/lib/radar/orgNumber";
import { RADAR_PRIORITY_TECHNOLOGIES } from "@/lib/radar/types";

export type GeminiTechHit = {
  technology_key: string;
  technology_name: string;
  category: string;
  outcome: "identified";
  confidence: number;
  source: "gemini";
};

function geminiEnabled(): boolean {
  const flag = process.env.RADAR_GEMINI_ENRICHMENT?.trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  return true;
}

function stripHtmlForPrompt(html: string, maxChars: number): string {
  const plain = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.slice(0, maxChars);
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced?.[1]?.trim() ?? trimmed;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Confirm whether fetched HTML belongs to the company (Fas 1). */
export async function geminiConfirmCompanyPage(input: {
  name: string;
  organizationNumber: string;
  hostname: string;
  html: string;
}): Promise<boolean> {
  if (!geminiEnabled()) return false;
  try {
    const text = await generateVertexGeminiText({
      systemInstruction:
        "You verify whether a web page belongs to a specific Swedish company. Reply with JSON only.",
      userPrompt: `Company name: ${input.name}
Organization number: ${input.organizationNumber}
Hostname: ${input.hostname}

Page text:
${stripHtmlForPrompt(input.html, 6000)}

Return JSON: {"match": true|false, "confidence": 0-1, "reason": "short"}
match=true only if this is clearly the company's own site (not a directory, news article, or unrelated business).`,
      maxOutputTokens: 256,
    });
    const json = parseJsonObject(text);
    return json?.match === true && Number(json.confidence ?? 0) >= 0.6;
  } catch {
    return false;
  }
}

/** Pick best hostname from search snippets when heuristics fail (Fas 1 + 2). */
export async function geminiPickDomainCandidate(input: {
  name: string;
  organizationNumber: string;
  candidates: { hostname: string; title?: string; snippet?: string }[];
}): Promise<string | null> {
  if (!geminiEnabled() || input.candidates.length === 0) return null;
  try {
    const text = await generateVertexGeminiText({
      systemInstruction:
        "You pick the official company website hostname. Reply with JSON only.",
      userPrompt: `Company: ${input.name}
Org number: ${input.organizationNumber}

Candidates:
${input.candidates
  .map(
    (c, i) =>
      `${i + 1}. ${c.hostname} — ${c.title ?? ""} | ${c.snippet ?? ""}`
  )
  .join("\n")}

Return JSON: {"hostname": "example.se"|null, "confidence": 0-1}
Prefer the company's own site. Reject directories, social media, and marketplaces. hostname must be one of the candidates or null.`,
      maxOutputTokens: 256,
    });
    const json = parseJsonObject(text);
    const host = normalizeHostname(String(json?.hostname ?? ""));
    if (!host || Number(json?.confidence ?? 0) < 0.55) return null;
    const allowed = new Set(
      input.candidates
        .map((c) => normalizeHostname(c.hostname))
        .filter(Boolean) as string[]
    );
    return allowed.has(host) ? host : null;
  } catch {
    return null;
  }
}

const TECH_HINT_KEYS = RADAR_PRIORITY_TECHNOLOGIES.map((t) => t.key);

/** Detect ecommerce/CMS tech from HTML when fingerprints miss (Fas 1). */
export async function geminiDetectTechnologies(
  html: string
): Promise<GeminiTechHit[]> {
  if (!geminiEnabled()) return [];
  try {
    const text = await generateVertexGeminiText({
      systemInstruction:
        "You detect ecommerce/CMS platforms from HTML. Reply with JSON only.",
      userPrompt: `Known keys to consider: ${TECH_HINT_KEYS.join(", ")} (and wordpress, woocommerce, shopify if clear).

HTML excerpt:
${html.slice(0, 12000)}

Return JSON: {"technologies":[{"key":"litium","name":"Litium","confidence":0.0}]}
Only include platforms you are reasonably sure about. Empty array if unknown.`,
      maxOutputTokens: 512,
    });
    const json = parseJsonObject(text);
    const list = Array.isArray(json?.technologies) ? json.technologies : [];
    const out: GeminiTechHit[] = [];
    const seen = new Set<string>();
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const key = String(row.key ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_");
      if (!key || seen.has(key)) continue;
      const confidence = Number(row.confidence ?? 0);
      if (confidence < 0.55) continue;
      seen.add(key);
      const priority = RADAR_PRIORITY_TECHNOLOGIES.find((t) => t.key === key);
      out.push({
        technology_key: priority?.key ?? key,
        technology_name:
          priority?.name ?? String(row.name ?? key).slice(0, 80),
        category: priority?.category ?? "other",
        outcome: "identified",
        confidence: Math.min(0.85, confidence),
        source: "gemini",
      });
    }
    return out;
  } catch {
    return [];
  }
}

export type GeminiContact = {
  name: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
};

/** Extract people/contact details from contact/about HTML (Fas 1). */
export async function geminiExtractContacts(
  html: string
): Promise<GeminiContact[]> {
  if (!geminiEnabled()) return [];
  try {
    const text = await generateVertexGeminiText({
      systemInstruction:
        "You extract business contact people from a company page. Reply with JSON only.",
      userPrompt: `Page text:
${stripHtmlForPrompt(html, 8000)}

Return JSON: {"contacts":[{"name":"...","title":"...","email":"...","phone":"..."}]}
Only real people with at least name or email. Max 8. Use null for missing fields.`,
      maxOutputTokens: 1024,
    });
    const json = parseJsonObject(text);
    const list = Array.isArray(json?.contacts) ? json.contacts : [];
    const out: GeminiContact[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const name = row.name == null ? null : String(row.name).trim() || null;
      const title = row.title == null ? null : String(row.title).trim() || null;
      const email =
        row.email == null
          ? null
          : String(row.email).trim().toLowerCase() || null;
      const phone =
        row.phone == null ? null : String(row.phone).trim() || null;
      if (!name && !email) continue;
      out.push({ name, title, email, phone });
      if (out.length >= 8) break;
    }
    return out;
  } catch {
    return [];
  }
}
