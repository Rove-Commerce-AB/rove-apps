import { Suspense } from "react";
import { RadarProspectsClient } from "@/components/radar/RadarProspectsClient";
import {
  countRadarCompanies,
  listRadarCompanies,
} from "@/lib/radar/companies";
import { isHubSpotConfigured } from "@/lib/radar/hubspot";
import { countHubSpotReviewSuggestions } from "@/lib/radar/hubspotCrmSync";
import {
  listRadarOwnerPeople,
  listRadarProspectLists,
} from "@/lib/radar/prospects";
import { requireRadarActor } from "@/lib/radarActor";

export const dynamic = "force-dynamic";

export default async function RadarProspectsPage() {
  await requireRadarActor();
  const [interesting, lists, people, inTargetCount, hubspotReviewCount] =
    await Promise.all([
      listRadarCompanies({ prospectStatus: "interesting" }),
      listRadarProspectLists(),
      listRadarOwnerPeople(),
      countRadarCompanies(),
      countHubSpotReviewSuggestions(),
    ]);

  const listMembersEntries = await Promise.all(
    lists.map(async (list) => {
      const members = await listRadarCompanies({ prospectListId: list.id });
      return [list.id, members] as const;
    })
  );

  return (
    <Suspense fallback={null}>
      <RadarProspectsClient
        interesting={interesting}
        lists={lists}
        listMembers={Object.fromEntries(listMembersEntries)}
        people={people}
        hubspotConfigured={isHubSpotConfigured()}
        inTargetCount={inTargetCount}
        hubspotReviewCount={hubspotReviewCount}
      />
    </Suspense>
  );
}
