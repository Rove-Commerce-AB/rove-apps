import "server-only";

import { cloudSqlPool } from "@/lib/cloudSqlPool";
import type { GeminiContact } from "@/lib/radar/radarGemini";

export type RadarContact = {
  id: string;
  company_id: string;
  name: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
  source: string;
};

export async function upsertRadarContactsFromGemini(
  companyId: string,
  contacts: GeminiContact[]
): Promise<number> {
  let saved = 0;
  for (const c of contacts) {
    if (!c.name && !c.email) continue;

    if (c.email) {
      const existing = await cloudSqlPool.query<{ id: string }>(
        `SELECT id FROM radar_contacts
         WHERE company_id = $1 AND lower(email) = lower($2)
         LIMIT 1`,
        [companyId, c.email]
      );
      if (existing.rows[0]) {
        await cloudSqlPool.query(
          `UPDATE radar_contacts
           SET name = COALESCE($2, name),
               title = COALESCE($3, title),
               phone = COALESCE($4, phone),
               updated_at = now()
           WHERE id = $1`,
          [existing.rows[0].id, c.name, c.title, c.phone]
        );
      } else {
        await cloudSqlPool.query(
          `INSERT INTO radar_contacts (
             company_id, name, title, email, phone, source, confidence
           ) VALUES ($1, $2, $3, $4, $5, 'gemini_html', 0.7)`,
          [companyId, c.name, c.title, c.email, c.phone]
        );
      }
      saved += 1;
      continue;
    }

    const existing = await cloudSqlPool.query<{ id: string }>(
      `SELECT id FROM radar_contacts
       WHERE company_id = $1 AND email IS NULL
         AND lower(coalesce(name, '')) = lower($2)
       LIMIT 1`,
      [companyId, c.name]
    );
    if (existing.rows[0]) {
      await cloudSqlPool.query(
        `UPDATE radar_contacts
         SET title = COALESCE($2, title),
             phone = COALESCE($3, phone),
             updated_at = now()
         WHERE id = $1`,
        [existing.rows[0].id, c.title, c.phone]
      );
    } else {
      await cloudSqlPool.query(
        `INSERT INTO radar_contacts (
           company_id, name, title, email, phone, source, confidence
         ) VALUES ($1, $2, $3, NULL, $4, 'gemini_html', 0.55)`,
        [companyId, c.name, c.title, c.phone]
      );
    }
    saved += 1;
  }
  return saved;
}

export async function listRadarContacts(
  companyId: string
): Promise<RadarContact[]> {
  const { rows } = await cloudSqlPool.query(
    `SELECT id, company_id, name, title, email, phone, source
     FROM radar_contacts
     WHERE company_id = $1
     ORDER BY
       email NULLS LAST,
       name NULLS LAST
     LIMIT 20`,
    [companyId]
  );
  return rows.map((r) => ({
    id: String(r.id),
    company_id: String(r.company_id),
    name: (r.name as string | null) ?? null,
    title: (r.title as string | null) ?? null,
    email: (r.email as string | null) ?? null,
    phone: (r.phone as string | null) ?? null,
    source: String(r.source),
  }));
}
