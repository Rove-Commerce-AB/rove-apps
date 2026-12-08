"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { getRadarSettingsDrawerDataAction } from "@/app/(app)/radar/actions";
import { RadarAudiencesClient } from "@/components/radar/RadarAudiencesClient";
import { RadarVerticalsPanel } from "@/components/radar/RadarVerticalsPanel";
import {
  SideDrawer,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import type { RadarAudience, RadarVerticalRow } from "@/lib/radar/types";

export type RadarSettingsTab = "audiences" | "verticals";

type SettingsData = {
  audiences: RadarAudience[];
  bySni: RadarVerticalRow[];
  byModel: RadarVerticalRow[];
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: RadarSettingsTab;
  onTabChange?: (tab: RadarSettingsTab) => void;
};

export function RadarSettingsDrawer({
  open,
  onOpenChange,
  initialTab = "audiences",
  onTabChange,
}: Props) {
  const [tab, setTab] = useState<RadarSettingsTab>(initialTab);
  const [data, setData] = useState<SettingsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const load = useCallback(() => {
    startTransition(async () => {
      setError(null);
      try {
        const next = await getRadarSettingsDrawerDataAction();
        setData(next);
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : "Could not load settings"
        );
      }
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    load();
  }, [open, initialTab, load]);

  return (
    <SideDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Settings"
      subtitle="Target groups and market verticals"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
    >
      <Tabs
        value={tab}
        onValueChange={(value) => {
          const next = value as RadarSettingsTab;
          setTab(next);
          onTabChange?.(next);
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <TabsList className="!gap-0 shrink-0 px-6">
          <TabsTrigger value="audiences" className="px-3 !px-3">
            Target groups
          </TabsTrigger>
          <TabsTrigger value="verticals" className="px-3 !px-3">
            Verticals
          </TabsTrigger>
        </TabsList>

        {pending && !data ? (
          <div className="flex items-center gap-2 px-6 py-8 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Loading…
          </div>
        ) : error ? (
          <p className="px-6 py-8 text-sm text-danger" role="alert">
            {error}
          </p>
        ) : data ? (
          <>
            <TabsContent
              value="audiences"
              className="mt-0 min-h-0 flex-1 overflow-y-auto px-6 py-4"
            >
              <RadarAudiencesClient
                audiences={data.audiences}
                hideHeader
                onChanged={load}
              />
            </TabsContent>
            <TabsContent
              value="verticals"
              className="mt-0 min-h-0 flex-1 overflow-y-auto px-6 py-4"
            >
              <RadarVerticalsPanel
                bySni={data.bySni}
                byModel={data.byModel}
                compact
              />
            </TabsContent>
          </>
        ) : null}
      </Tabs>
    </SideDrawer>
  );
}
