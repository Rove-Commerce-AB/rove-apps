import {
  Briefcase,
  CalendarCheck,
  Clock,
  ListChecks,
  MessageCircle,
  Radar,
  Receipt,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { APP_BRAND_BY_KEY } from "@/lib/appTheme";
import type { AppKey } from "@/lib/peopleTypes";

/** Shared Lucide icons for Rove Apps products. */
export const APP_ICONS: Record<AppKey, LucideIcon> = {
  planner: CalendarCheck,
  time_report: Clock,
  work: Briefcase,
  support: MessageCircle,
  insights: Sparkles,
  radar: Radar,
  invoice: Receipt,
  scope: ListChecks,
};

/** Display name + icon + brand tile for access lists / create flows. */
export const APP_ACCESS_ITEMS: Record<
  AppKey,
  { name: string; icon: LucideIcon; tileClass: string }
> = {
  planner: {
    name: "Rove Planner",
    icon: APP_ICONS.planner,
    tileClass: APP_BRAND_BY_KEY.planner.tile,
  },
  time_report: {
    name: "Rove Time report",
    icon: APP_ICONS.time_report,
    tileClass: APP_BRAND_BY_KEY.time_report.tile,
  },
  work: {
    name: "Rove Work",
    icon: APP_ICONS.work,
    tileClass: APP_BRAND_BY_KEY.work.tile,
  },
  support: {
    name: "Rove Support",
    icon: APP_ICONS.support,
    tileClass: APP_BRAND_BY_KEY.support.tile,
  },
  insights: {
    name: "Rove Insights",
    icon: APP_ICONS.insights,
    tileClass: APP_BRAND_BY_KEY.insights.tile,
  },
  radar: {
    name: "Rove Radar",
    icon: APP_ICONS.radar,
    tileClass: APP_BRAND_BY_KEY.radar.tile,
  },
  invoice: {
    name: "Rove Invoice",
    icon: APP_ICONS.invoice,
    tileClass: APP_BRAND_BY_KEY.invoice.tile,
  },
  scope: {
    name: "Rove Scope",
    icon: APP_ICONS.scope,
    tileClass: APP_BRAND_BY_KEY.scope.tile,
  },
};
