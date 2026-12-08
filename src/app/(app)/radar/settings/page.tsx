import { redirect } from "next/navigation";
import { ROUTES } from "@/lib/routes";
import { requireRadarActor } from "@/lib/radarActor";

export const dynamic = "force-dynamic";

/** Deep link → Companies with settings drawer on Target groups. */
export default async function RadarSettingsPage() {
  await requireRadarActor();
  redirect(`${ROUTES.radarCompanies}?settings=audiences`);
}
