import type { RadarVerticalRow } from "@/lib/radar/types";

export function RadarVerticalsPanel({
  bySni,
  byModel,
  compact = false,
}: {
  bySni: RadarVerticalRow[];
  byModel: RadarVerticalRow[];
  /** Quieter chrome for settings drawer — list rows, no horizontal scroll. */
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div className="flex flex-col gap-6">
        <VerticalList title="By SNI (2-digit)" rows={bySni} />
        <VerticalList title="By business model" rows={byModel} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <VerticalTable title="By SNI (2-digit)" rows={bySni} />
      <VerticalTable title="By business model" rows={byModel} />
    </div>
  );
}

function VerticalList({
  title,
  rows,
}: {
  title: string;
  rows: RadarVerticalRow[];
}) {
  return (
    <section>
      <h3 className="mb-1.5 text-[12px] font-medium text-text-secondary">
        {title}
      </h3>
      {rows.length === 0 ? (
        <p className="text-sm text-text-tertiary">No data yet.</p>
      ) : (
        <ul className="divide-y divide-border-subtle border-y border-border-subtle">
          {rows.map((r) => (
            <li key={r.key} className="py-2.5">
              <div className="truncate text-sm font-medium text-text-primary">
                {r.label}
              </div>
              <div className="mt-0.5 truncate text-[12px] text-text-tertiary">
                {[
                  `${r.company_count.toLocaleString("en-US")} companies`,
                  r.avg_employees != null
                    ? `avg ${r.avg_employees} employees`
                    : null,
                  r.with_priority_tech > 0
                    ? `${r.with_priority_tech} priority tech`
                    : null,
                  r.tech_breakdown.length > 0
                    ? r.tech_breakdown
                        .slice(0, 3)
                        .map((t) => `${t.name} (${t.count})`)
                        .join(", ")
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function VerticalTable({
  title,
  rows,
}: {
  title: string;
  rows: RadarVerticalRow[];
}) {
  return (
    <div className="overflow-hidden rounded-md border border-border-subtle">
      <div className="overflow-x-auto p-0">
        <div className="border-b border-border-subtle px-4 py-3 text-heading-m text-text-primary">
          {title}
        </div>
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-table-header text-text-secondary">
            <tr>
              <th className="px-4 py-2 font-medium">Vertical</th>
              <th className="px-4 py-2 font-medium">Companies</th>
              <th className="px-4 py-2 font-medium">Avg employees</th>
              <th className="px-4 py-2 font-medium">Priority tech hits</th>
              <th className="px-4 py-2 font-medium">Top platforms</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-border-subtle">
                <td className="px-4 py-3 text-text-primary">{r.label}</td>
                <td className="px-4 py-3 text-text-primary">
                  {r.company_count}
                </td>
                <td className="px-4 py-3 text-text-secondary">
                  {r.avg_employees ?? "—"}
                </td>
                <td className="px-4 py-3 text-text-secondary">
                  {r.with_priority_tech}
                </td>
                <td className="px-4 py-3 text-text-secondary">
                  {r.tech_breakdown.length > 0
                    ? r.tech_breakdown
                        .slice(0, 4)
                        .map((t) => `${t.name} (${t.count})`)
                        .join(", ")
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
