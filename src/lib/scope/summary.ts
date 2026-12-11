import type { ScopePriceList } from "@/lib/scope/catalogs";
import type { ScopeDecisionRow } from "@/lib/scope/sessions";
import {
  sumRoleHours,
  type ScopeEstimateMode,
  type ScopePrio,
  type ScopeTshirtSize,
} from "@/lib/scopeTypes";

const COUNTED: ScopePrio[] = ["must", "should", "could"];

export type ScopeComponentSummary = {
  id: string;
  name: string;
  sort: number;
  count: number;
  hours: number;
  price: number;
};

export type ScopeSummary = {
  mode: ScopeEstimateMode;
  riskPercent: number;
  byPrio: Record<
    ScopePrio,
    { count: number; hours: number; price: number }
  >;
  /** Must/Should/Could totals per component (excludes Won't). */
  byComponent: ScopeComponentSummary[];
  countedHours: number;
  countedHoursWithRisk: number;
  countedPrice: number;
  countedPriceWithRisk: number;
  openQuestions: number;
  componentsDone: number;
  componentsTotal: number;
};

function priceForSize(
  size: ScopeTshirtSize | null,
  priceList: ScopePriceList | null
): number {
  if (!size || !priceList) return 0;
  return priceList.sizes.find((s) => s.size === size)?.price ?? 0;
}

export function buildScopeSummary(input: {
  mode: ScopeEstimateMode;
  riskPercent: number;
  decisions: ScopeDecisionRow[];
  priceList: ScopePriceList | null;
}): ScopeSummary {
  const byPrio: ScopeSummary["byPrio"] = {
    must: { count: 0, hours: 0, price: 0 },
    should: { count: 0, hours: 0, price: 0 },
    could: { count: 0, hours: 0, price: 0 },
    wont: { count: 0, hours: 0, price: 0 },
  };

  const componentIds = new Set(input.decisions.map((d) => d.component_id));
  const decidedComponents = new Set<string>();
  const byComponent = new Map<string, ScopeComponentSummary>();

  for (const d of input.decisions) {
    const hours = sumRoleHours({
      pm: d.hours_pm,
      spec: d.hours_spec,
      ux: d.hours_ux,
      be: d.hours_be,
      fe: d.hours_fe,
    });
    const price = priceForSize(d.tshirt_size, input.priceList);
    byPrio[d.prio].count += 1;
    byPrio[d.prio].hours += hours;
    byPrio[d.prio].price += price;

    const comp =
      byComponent.get(d.component_id) ??
      ({
        id: d.component_id,
        name: d.component_name,
        sort: d.component_sort,
        count: 0,
        hours: 0,
        price: 0,
      } satisfies ScopeComponentSummary);
    if (d.prio !== "wont") {
      comp.count += 1;
      comp.hours += hours;
      comp.price += price;
    }
    byComponent.set(d.component_id, comp);

    // Component "visited" if any non-default engagement: note, open Q, or prio != wont with size/hours
    if (
      d.note.trim() ||
      d.open_question.trim() ||
      d.prio !== "wont" ||
      d.tshirt_size
    ) {
      decidedComponents.add(d.component_id);
    }
  }

  let countedHours = 0;
  let countedPrice = 0;
  for (const prio of COUNTED) {
    countedHours += byPrio[prio].hours;
    countedPrice += byPrio[prio].price;
  }
  const risk = input.riskPercent / 100;
  const countedHoursWithRisk = countedHours * (1 + risk);
  const countedPriceWithRisk = countedPrice * (1 + risk);

  const byComponentList = [...byComponent.values()].sort(
    (a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "sv")
  );

  return {
    mode: input.mode,
    riskPercent: input.riskPercent,
    byPrio,
    byComponent: byComponentList,
    countedHours,
    countedHoursWithRisk,
    countedPrice,
    countedPriceWithRisk,
    openQuestions: input.decisions.filter((d) => d.open_question.trim()).length,
    componentsDone: decidedComponents.size,
    componentsTotal: componentIds.size,
  };
}
