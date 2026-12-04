import "server-only";

import { GoogleAuth } from "google-auth-library";

const CLOUD_PLATFORM_SCOPE =
  "https://www.googleapis.com/auth/cloud-platform";

let googleAuth: GoogleAuth | null = null;

function gcpProjectId(): string {
  return (
    process.env.GCP_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.GCP_PROJECT?.trim() ||
    "continual-mind-442414-e0"
  );
}

function vertexLocation(): string {
  return (
    process.env.VERTEX_LOCATION?.trim() ||
    process.env.GCP_LOCATION?.trim() ||
    // EU multi-region — required for current Gemini 3.x with EU data residency.
    "eu"
  );
}

function vertexModel(): string {
  // 2.0/2.5 flash are retired; 3.x is served on the eu/us multi-region (or global).
  return process.env.VERTEX_GEMINI_MODEL?.trim() || "gemini-3.5-flash";
}

/** Host for Vertex generateContent (single-region vs multi-region vs global). */
function vertexApiHost(location: string): string {
  if (location === "global") return "aiplatform.googleapis.com";
  if (location === "eu" || location === "us") {
    return `aiplatform.${location}.rep.googleapis.com`;
  }
  return `${location}-aiplatform.googleapis.com`;
}

function getGoogleAuth(): GoogleAuth {
  if (!googleAuth) {
    googleAuth = new GoogleAuth({
      scopes: [CLOUD_PLATFORM_SCOPE],
      projectId: gcpProjectId(),
      clientOptions: { quotaProjectId: gcpProjectId() },
    });
  }
  return googleAuth;
}

async function getAccessToken(): Promise<string> {
  const client = await getGoogleAuth().getClient();
  const result = await client.getAccessToken();
  const token = typeof result === "string" ? result : result?.token;
  if (!token) {
    throw new Error("Missing access token for Vertex AI");
  }
  return token;
}

/**
 * Generate text with Gemini on Vertex AI (ADC / Cloud Run SA).
 */
export async function generateVertexGeminiText(input: {
  systemInstruction: string;
  userPrompt: string;
  maxOutputTokens?: number;
}): Promise<string> {
  const projectId = gcpProjectId();
  const location = vertexLocation();
  const model = vertexModel();
  const token = await getAccessToken();

  const host = vertexApiHost(location);
  const url = `https://${host}/v1/projects/${encodeURIComponent(
    projectId
  )}/locations/${encodeURIComponent(
    location
  )}/publishers/google/models/${encodeURIComponent(model)}:generateContent`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "x-goog-user-project": projectId,
    },
    body: JSON.stringify({
      systemInstruction: {
        role: "system",
        parts: [{ text: input.systemInstruction }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: input.userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: input.maxOutputTokens ?? 4096,
      },
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Vertex Gemini failed (${response.status})${
        detail ? `: ${detail.slice(0, 400)}` : ""
      }`
    );
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("")
    .trim();
  if (!text) {
    throw new Error("Vertex Gemini returned empty content");
  }
  return text;
}
