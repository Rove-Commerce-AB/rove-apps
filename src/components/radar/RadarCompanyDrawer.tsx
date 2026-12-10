"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { getRadarCompanyDetailAction } from "@/app/(app)/radar/actions";
import { AllabolagLink } from "@/components/radar/AllabolagLink";
import { RadarCompanyDetailClient } from "@/components/radar/RadarCompanyDetailClient";
import { SideDrawer } from "@/components/ui";
import { formatOrganizationNumber } from "@/lib/radar/orgNumber";
import type {
  RadarCompanyDetail,
  RadarProspectList,
} from "@/lib/radar/types";

type Props = {
  companyId: string | null;
  lists: RadarProspectList[];
  onClose: () => void;
  onDeleted?: () => void;
};

export function RadarCompanyDrawer({
  companyId,
  lists,
  onClose,
  onDeleted,
}: Props) {
  const [company, setCompany] = useState<RadarCompanyDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const load = useCallback(
    (id: string) => {
      startTransition(async () => {
        setError(null);
        try {
          const detail = await getRadarCompanyDetailAction(id);
          setCompany(detail);
          if (!detail) setError("Company not found.");
        } catch (cause) {
          setCompany(null);
          setError(
            cause instanceof Error ? cause.message : "Could not load company"
          );
        }
      });
    },
    []
  );

  useEffect(() => {
    if (!companyId) {
      setCompany(null);
      setError(null);
      return;
    }
    load(companyId);
  }, [companyId, load]);

  const open = Boolean(companyId);

  return (
    <SideDrawer
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={company?.name ?? "Company"}
      subtitle={
        company ? (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1">
              {formatOrganizationNumber(company.organization_number)}
              <AllabolagLink
                organizationNumber={company.organization_number}
              />
            </span>
            {company.county ? (
              <span className="text-text-tertiary">· {company.county}</span>
            ) : null}
          </span>
        ) : undefined
      }
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
    >
      {pending && !company ? (
        <div className="flex items-center gap-2 px-6 py-8 text-sm text-text-secondary">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Loading…
        </div>
      ) : error ? (
        <p className="px-6 py-8 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : company ? (
        <RadarCompanyDetailClient
          key={company.id}
          company={company}
          lists={lists}
          variant="drawer"
          onDeleted={() => {
            onDeleted?.();
            onClose();
          }}
          onUpdated={() => {
            if (companyId) load(companyId);
          }}
        />
      ) : null}
    </SideDrawer>
  );
}
