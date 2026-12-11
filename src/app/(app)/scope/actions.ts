"use server";

import { revalidatePath } from "next/cache";
import { requireScopeActor } from "@/lib/scopeActor";
import {
  createScopeCatalog,
  createScopeComponent,
  createScopeFeature,
  deleteScopeComponent,
  deleteScopeFeature,
  updateScopeCatalogMeta,
  updateScopeComponent,
  updateScopeFeature,
} from "@/lib/scope/catalogs";
import { translateScopeCatalog } from "@/lib/scope/catalogTranslate";
import {
  createScopeSession,
  createScopeSessionComponent,
  createScopeSessionFeature,
  deleteScopeSessionComponent,
  deleteScopeSessionFeature,
  renameScopeSessionComponent,
  renameScopeSessionFeature,
  updateScopeDecision,
  updateScopeSessionMeta,
} from "@/lib/scope/sessions";
import { createWorkProjectFromScopeSession } from "@/lib/scope/workHandoff";
import type {
  ScopeEstimateMode,
  ScopeFeatureKind,
  ScopePrio,
  ScopeSessionStatus,
  ScopeTshirtSize,
} from "@/lib/scopeTypes";
import {
  isTranslationLang,
  type TranslationLang,
} from "@/lib/translationLang";
import {
  ROUTES,
  scopeCatalogHref,
  scopeSessionHref,
} from "@/lib/routes";

function revalidateScope(sessionId?: string, catalogId?: string) {
  revalidatePath(ROUTES.scope);
  revalidatePath(ROUTES.scopeCatalogs);
  if (sessionId) revalidatePath(scopeSessionHref(sessionId));
  if (catalogId) revalidatePath(scopeCatalogHref(catalogId));
}

export async function createScopeSessionAction(input: {
  catalogId: string;
  title: string;
  prospectName: string;
  estimateMode: ScopeEstimateMode;
  locale?: TranslationLang;
  hubspotDealUrl?: string;
}) {
  const actor = await requireScopeActor();
  const id = await createScopeSession({
    ...input,
    createdByAppUserId: actor.id,
  });
  revalidateScope(id);
  return { id };
}

export async function updateScopeDecisionAction(input: {
  sessionId: string;
  featureId: string;
  prio?: ScopePrio;
  hoursPm?: number;
  hoursSpec?: number;
  hoursUx?: number;
  hoursBe?: number;
  hoursFe?: number;
  tshirtSize?: ScopeTshirtSize | null;
  note?: string;
  openQuestion?: string;
  displayName?: string;
}) {
  await requireScopeActor();
  await updateScopeDecision(input);
  revalidateScope(input.sessionId);
}

export async function createScopeSessionComponentAction(input: {
  sessionId: string;
  name: string;
}) {
  await requireScopeActor();
  const result = await createScopeSessionComponent(input);
  revalidateScope(input.sessionId);
  return result;
}

export async function renameScopeSessionComponentAction(input: {
  sessionId: string;
  componentId: string;
  name: string;
}) {
  await requireScopeActor();
  await renameScopeSessionComponent(input);
  revalidateScope(input.sessionId);
}

export async function deleteScopeSessionComponentAction(input: {
  sessionId: string;
  componentId: string;
}) {
  await requireScopeActor();
  await deleteScopeSessionComponent(input);
  revalidateScope(input.sessionId);
}

export async function createScopeSessionFeatureAction(input: {
  sessionId: string;
  componentId: string;
  name: string;
  kind?: ScopeFeatureKind;
}) {
  await requireScopeActor();
  const result = await createScopeSessionFeature(input);
  revalidateScope(input.sessionId);
  return result;
}

export async function renameScopeSessionFeatureAction(input: {
  sessionId: string;
  featureId: string;
  name: string;
}) {
  await requireScopeActor();
  await renameScopeSessionFeature(input);
  revalidateScope(input.sessionId);
}

export async function deleteScopeSessionFeatureAction(input: {
  sessionId: string;
  featureId: string;
}) {
  await requireScopeActor();
  await deleteScopeSessionFeature(input);
  revalidateScope(input.sessionId);
}

export async function updateScopeSessionMetaAction(input: {
  sessionId: string;
  title?: string;
  prospectName?: string;
  estimateMode?: ScopeEstimateMode;
  riskPercent?: number;
  pmPercent?: number;
  hubspotDealUrl?: string;
  status?: ScopeSessionStatus;
  customerId?: string | null;
}) {
  await requireScopeActor();
  await updateScopeSessionMeta(input);
  revalidateScope(input.sessionId);
}

export async function createWorkFromScopeAction(input: {
  sessionId: string;
  customerId: string;
  projectTitle?: string;
}) {
  const actor = await requireScopeActor();
  const result = await createWorkProjectFromScopeSession({
    ...input,
    createdByAppUserId: actor.id,
  });
  revalidateScope(input.sessionId);
  revalidatePath(ROUTES.work);
  return result;
}

export async function createScopeCatalogAction(input: {
  name: string;
  description?: string;
  sourceLocale?: TranslationLang;
}) {
  await requireScopeActor();
  const id = await createScopeCatalog(input);
  revalidateScope(undefined, id);
  return { id };
}

export async function translateScopeCatalogAction(input: {
  catalogId: string;
  targetLang: string;
}) {
  await requireScopeActor();
  if (!isTranslationLang(input.targetLang)) {
    throw new Error("Invalid target language");
  }
  const result = await translateScopeCatalog({
    catalogId: input.catalogId,
    targetLang: input.targetLang,
  });
  revalidateScope(undefined, input.catalogId);
  return result;
}

export async function updateScopeCatalogMetaAction(input: {
  catalogId: string;
  name?: string;
  description?: string;
  isActive?: boolean;
}) {
  await requireScopeActor();
  await updateScopeCatalogMeta(input);
  revalidateScope(undefined, input.catalogId);
}

export async function createScopeComponentAction(input: {
  catalogId: string;
  name: string;
}) {
  await requireScopeActor();
  const id = await createScopeComponent(input);
  revalidateScope(undefined, input.catalogId);
  return { id };
}

export async function updateScopeComponentAction(input: {
  catalogId: string;
  componentId: string;
  name?: string;
  sortOrder?: number;
  locale?: TranslationLang;
}) {
  await requireScopeActor();
  await updateScopeComponent(input);
  revalidateScope(undefined, input.catalogId);
}

export async function deleteScopeComponentAction(input: {
  catalogId: string;
  componentId: string;
}) {
  await requireScopeActor();
  await deleteScopeComponent(input.componentId);
  revalidateScope(undefined, input.catalogId);
}

export async function createScopeFeatureAction(input: {
  catalogId: string;
  componentId: string;
  name: string;
  kind?: ScopeFeatureKind;
}) {
  await requireScopeActor();
  const id = await createScopeFeature(input);
  revalidateScope(undefined, input.catalogId);
  return { id };
}

export async function updateScopeFeatureAction(input: {
  catalogId: string;
  featureId: string;
  locale?: TranslationLang;
  kind?: ScopeFeatureKind;
  name?: string;
  description?: string;
  coachPrompt?: string;
  defaultPrio?: ScopePrio;
  defaultHoursPm?: number;
  defaultHoursSpec?: number;
  defaultHoursUx?: number;
  defaultHoursBe?: number;
  defaultHoursFe?: number;
  defaultTshirt?: ScopeTshirtSize | null;
  sortOrder?: number;
}) {
  await requireScopeActor();
  await updateScopeFeature(input);
  revalidateScope(undefined, input.catalogId);
}

export async function deleteScopeFeatureAction(input: {
  catalogId: string;
  featureId: string;
}) {
  await requireScopeActor();
  await deleteScopeFeature(input.featureId);
  revalidateScope(undefined, input.catalogId);
}
