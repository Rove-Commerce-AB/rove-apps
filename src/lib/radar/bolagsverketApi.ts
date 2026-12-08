import "server-only";

type TokenCache = {
  accessToken: string;
  expiresAtMs: number;
};

let tokenCache: TokenCache | null = null;

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export function isBolagsverketApiConfigured(): boolean {
  return Boolean(
    process.env.RADAR_BOLAGSVERKET_CLIENT_ID?.trim() &&
      process.env.RADAR_BOLAGSVERKET_CLIENT_SECRET?.trim()
  );
}

function tokenUrl(): string {
  return (
    process.env.RADAR_BOLAGSVERKET_TOKEN_URL?.trim() ||
    "https://portal.api.bolagsverket.se/oauth2/token"
  );
}

function apiBase(): string {
  return (
    process.env.RADAR_BOLAGSVERKET_API_BASE_URL?.trim().replace(/\/$/, "") ||
    "https://gw.api.bolagsverket.se/vardefulla-datamangder/v1"
  );
}

function scope(): string {
  return (
    process.env.RADAR_BOLAGSVERKET_SCOPE?.trim() ||
    "vardefulla-datamangder:read"
  );
}

async function fetchAccessToken(): Promise<string> {
  const now = Date.now();
  if (tokenCache && tokenCache.expiresAtMs > now + 60_000) {
    return tokenCache.accessToken;
  }

  const clientId = requiredEnv("RADAR_BOLAGSVERKET_CLIENT_ID");
  const clientSecret = requiredEnv("RADAR_BOLAGSVERKET_CLIENT_SECRET");
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

  const res = await fetch(tokenUrl(), {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: `grant_type=client_credentials&scope=${encodeURIComponent(scope())}`,
  });
  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      `Bolagsverket token failed (${res.status}): ${
        json.error_description || json.error || "unknown"
      }`
    );
  }

  tokenCache = {
    accessToken: json.access_token,
    expiresAtMs: now + Math.max(60, Number(json.expires_in ?? 3600)) * 1000,
  };
  return tokenCache.accessToken;
}

export type BolagsverketOrganisation = {
  organizationNumber: string;
  name: string | null;
  legalForm: string | null;
  organisationFormCode: string | null;
  sniCode: string | null;
  sniDescription: string | null;
  registrationDate: string | null;
  municipality: string | null;
  postalCode: string | null;
  streetAddress: string | null;
  activityDescription: string | null;
  isOperating: boolean | null;
  deregistered: boolean;
  raw: Record<string, unknown>;
};

function firstName(
  org: Record<string, unknown>
): string | null {
  const block = org.organisationsnamn as
    | { organisationsnamnLista?: { namn?: string }[] }
    | undefined;
  const list = block?.organisationsnamnLista ?? [];
  const preferred =
    list.find((n) => n.namn?.trim()) ??
    list[0];
  return preferred?.namn?.trim() || null;
}

function firstSni(org: Record<string, unknown>): {
  code: string | null;
  description: string | null;
} {
  const block = org.naringsgrenOrganisation as
    | { sni?: { kod?: string; klartext?: string }[] }
    | undefined;
  const sni = (block?.sni ?? []).find((row) => row.kod?.trim());
  return {
    code: sni?.kod?.trim() || null,
    description: sni?.klartext?.trim() || null,
  };
}

function mapOrganisation(
  org: Record<string, unknown>
): BolagsverketOrganisation {
  const identity = org.organisationsidentitet as
    | { identitetsbeteckning?: string }
    | undefined;
  const form = org.organisationsform as
    | { kod?: string; klartext?: string }
    | undefined;
  const juridisk = org.juridiskForm as { klartext?: string } | undefined;
  const dates = org.organisationsdatum as
    | { registreringsdatum?: string }
    | undefined;
  const addressBlock = org.postadressOrganisation as
    | {
        postadress?: {
          postnummer?: string;
          postort?: string;
          utdelningsadress?: string;
        };
      }
    | undefined;
  const verksam = org.verksamOrganisation as { kod?: string } | undefined;
  const activity = org.verksamhetsbeskrivning as
    | { beskrivning?: string }
    | undefined;
  const sni = firstSni(org);

  return {
    organizationNumber: identity?.identitetsbeteckning?.trim() || "",
    name: firstName(org),
    legalForm: form?.klartext?.trim() || juridisk?.klartext?.trim() || null,
    organisationFormCode: form?.kod?.trim() || null,
    sniCode: sni.code,
    sniDescription: sni.description,
    registrationDate: dates?.registreringsdatum?.trim() || null,
    municipality: addressBlock?.postadress?.postort?.trim() || null,
    postalCode: addressBlock?.postadress?.postnummer?.trim() || null,
    streetAddress: addressBlock?.postadress?.utdelningsadress?.trim() || null,
    activityDescription: activity?.beskrivning?.trim() || null,
    isOperating:
      verksam?.kod == null
        ? null
        : verksam.kod.toUpperCase() === "JA" ||
          verksam.kod.toUpperCase() === "YES",
    deregistered: org.avregistreradOrganisation != null,
    raw: org,
  };
}

export async function fetchBolagsverketOrganisation(
  organizationNumber: string
): Promise<BolagsverketOrganisation | null> {
  const orgnr = organizationNumber.replace(/\D/g, "");
  if (!/^\d{10}$/.test(orgnr)) {
    throw new Error(`Invalid organization number: ${organizationNumber}`);
  }

  const token = await fetchAccessToken();
  const res = await fetch(`${apiBase()}/organisationer`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ identitetsbeteckning: orgnr }),
  });

  if (res.status === 404) return null;
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Bolagsverket organisationer ${res.status}: ${text.slice(0, 240)}`);
  }

  const json = JSON.parse(text) as {
    organisationer?: Record<string, unknown>[];
  };
  const first = json.organisationer?.[0];
  if (!first) return null;
  return mapOrganisation(first);
}

export type BolagsverketDocumentMeta = {
  documentId: string;
  periodEnd: string | null;
  registeredAt: string | null;
  mimeType: string | null;
};

function normalizePeriodDate(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw === "number") {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  const text = String(raw).trim();
  if (/^\d{13}$/.test(text)) {
    const d = new Date(Number(text));
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  return null;
}

export async function listBolagsverketDocuments(
  organizationNumber: string
): Promise<BolagsverketDocumentMeta[]> {
  const orgnr = organizationNumber.replace(/\D/g, "");
  if (!/^\d{10}$/.test(orgnr)) {
    throw new Error(`Invalid organization number: ${organizationNumber}`);
  }

  const token = await fetchAccessToken();
  const res = await fetch(`${apiBase()}/dokumentlista`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ identitetsbeteckning: orgnr }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      `Bolagsverket dokumentlista ${res.status}: ${text.slice(0, 240)}`
    );
  }

  const json = JSON.parse(text) as {
    dokument?: Array<Record<string, unknown>>;
  };
  const docs = (json.dokument ?? [])
    .map((row) => {
      const documentId = String(row.dokumentId ?? "").trim();
      if (!documentId) return null;
      return {
        documentId,
        periodEnd: normalizePeriodDate(row.rapporteringsperiodTom),
        registeredAt: normalizePeriodDate(row.registreringstidpunkt),
        mimeType:
          typeof row.filformat === "string" ? row.filformat : null,
      } satisfies BolagsverketDocumentMeta;
    })
    .filter((row): row is BolagsverketDocumentMeta => row != null);

  docs.sort((a, b) =>
    String(b.periodEnd ?? "").localeCompare(String(a.periodEnd ?? ""))
  );
  return docs;
}

export async function downloadBolagsverketDocument(
  documentId: string
): Promise<Buffer> {
  const id = documentId.trim();
  if (!id) throw new Error("documentId is required");

  const token = await fetchAccessToken();
  const res = await fetch(
    `${apiBase()}/dokument/${encodeURIComponent(id)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/zip, application/octet-stream, */*",
      },
    }
  );
  const buf = Buffer.from(await res.arrayBuffer());
  if (!res.ok) {
    throw new Error(
      `Bolagsverket dokument ${res.status}: ${buf.toString("utf8").slice(0, 240)}`
    );
  }
  return buf;
}

