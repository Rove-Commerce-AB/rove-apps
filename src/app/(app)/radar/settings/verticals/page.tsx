import { redirect } from "next/navigation";
import { ROUTES } from "@/lib/routes";
import { requireRadarActor } from "@/lib/radarActor";

export const dynamic = "force-dynamic";

/** Deep link → Companies with settings drawer on Verticals. */
export default async function RadarSettingsVerticalsPage() {
  await requireRadarActor();
  redirect(`${ROUTES.radarCompanies}?settings=verticals`);
}
