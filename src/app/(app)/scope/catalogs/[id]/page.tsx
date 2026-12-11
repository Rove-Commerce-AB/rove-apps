import { notFound } from "next/navigation";
import { ScopeCatalogEditorClient } from "@/components/scope/ScopeCatalogEditorClient";
import { getScopeCatalogTree } from "@/lib/scope/catalogs";
import { requireScopeActor } from "@/lib/scopeActor";
import { isTranslationLang } from "@/lib/translationLang";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
};

export default async function ScopeCatalogEditPage({
  params,
  searchParams,
}: Props) {
  await requireScopeActor();
  const { id } = await params;
  const { lang } = await searchParams;
  const editLocale =
    lang && isTranslationLang(lang) ? lang : undefined;
  const catalog = await getScopeCatalogTree(id, editLocale);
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
        edit_locale: catalog.edit_locale,
      }}
      initialComponents={catalog.components}
    />
  );
}
