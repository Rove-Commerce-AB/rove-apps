import type { ScopePriceList } from "@/lib/scope/catalogs";
import type { ScopeDecisionRow } from "@/lib/scope/sessions";
import {
  sumRoleHours,
  type ScopeEstimateMode,
  type ScopePrio,
  type ScopeTshirtSize,
} from "@/lib/scopeTypes";

/** Default priorities included in the headline total. */
export const DEFAULT_SUMMARY_PRIOS: ScopePrio[] = ["must", "should", "could"];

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
  pmPercent: number;
  includedPrios: ScopePrio[];
  byPrio: Record<
    ScopePrio,
    { count: number; hours: number; price: number }
  >;
  /** Totals per component for included priorities only. */
  byComponent: ScopeComponentSummary[];
  countedHours: number;
  countedHoursWithPm: number;
  countedHoursWithRisk: number;
  countedPrice: number;
  countedPriceWithPm: number;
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
  pmPercent?: number;
  /** Which priorities feed the headline total / PM / risk stack. */
  includedPrios?: ScopePrio[];
  decisions: ScopeDecisionRow[];
  priceList: ScopePriceList | null;
}): ScopeSummary {
  const includedPrios =
    input.includedPrios && input.includedPrios.length > 0
      ? input.includedPrios
      : DEFAULT_SUMMARY_PRIOS;
  const included = new Set<ScopePrio>(includedPrios);
  const pmPercent = Math.max(0, Math.min(100, input.pmPercent ?? 0));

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
    if (included.has(d.prio)) {
      comp.count += 1;
      comp.hours += hours;
      comp.price += price;
    }
    byComponent.set(d.component_id, comp);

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
  for (const prio of includedPrios) {
    countedHours += byPrio[prio].hours;
    countedPrice += byPrio[prio].price;
  }

  const pm = pmPercent / 100;
  const risk = input.riskPercent / 100;
  const countedHoursWithPm = countedHours * (1 + pm);
  const countedPriceWithPm = countedPrice * (1 + pm);
  const countedHoursWithRisk = countedHoursWithPm * (1 + risk);
  const countedPriceWithRisk = countedPriceWithPm * (1 + risk);

  const byComponentList = [...byComponent.values()].sort(
    (a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "sv")
  );

  return {
    mode: input.mode,
    riskPercent: input.riskPercent,
    pmPercent,
    includedPrios,
    byPrio,
    byComponent: byComponentList,
    countedHours,
    countedHoursWithPm,
    countedHoursWithRisk,
    countedPrice,
    countedPriceWithPm,
    countedPriceWithRisk,
    openQuestions: input.decisions.filter((d) => d.open_question.trim()).length,
    componentsDone: decidedComponents.size,
    componentsTotal: componentIds.size,
  };
}
