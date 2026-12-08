import { RadarSearchClient } from "@/components/radar/RadarSearchClient";
import { countRadarCompanies } from "@/lib/radar/companies";
import { countScbDirectoryRows } from "@/lib/radar/scb/directorySearch";
import { requireRadarActor } from "@/lib/radarActor";

export const dynamic = "force-dynamic";

export default async function RadarSearchPage() {
  await requireRadarActor();
  const [directoryCount, inTargetCount] = await Promise.all([
    countScbDirectoryRows(),
    countRadarCompanies(),
  ]);
  return (
    <RadarSearchClient
      initialDirectoryCount={directoryCount}
      inTargetCount={inTargetCount}
    />
  );
}
