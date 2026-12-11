import { notFound } from "next/navigation";
import { ScopeCatalogEditorClient } from "@/components/scope/ScopeCatalogEditorClient";
import { getScopeCatalogTree } from "@/lib/scope/catalogs";
import { requireScopeActor } from "@/lib/scopeActor";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function ScopeCatalogEditPage({ params }: Props) {
  await requireScopeActor();
  const { id } = await params;
  const catalog = await getScopeCatalogTree(id);
  if (!catalog) notFound();
  return (
    <ScopeCatalogEditorClient
      catalog={{
        id: catalog.id,
        key: catalog.key,
        name: catalog.name,
        description: catalog.description,
        source_locale: catalog.source_locale,
        available_locales: catalog.available_locales,
      }}
      initialComponents={catalog.components}
    />
  );
}
