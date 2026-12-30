import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import AssistantPage from "@/components/ui/assistant/AssistantPage";
import { NOINDEX_ROBOTS } from "@/lib/seo/indexing";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "ask" });
  // The reader's own questions: nothing here is a page for a search engine.
  return { title: t("title"), description: t("pageDescription"), robots: NOINDEX_ROBOTS };
}

// Static. What it is about (?c=, ?type=&slug=) and who is asking are read in
// the browser, so every reader is served the same shell.
export default async function Page({ params }: Props) {
  setRequestLocale((await params).locale);
  return <AssistantPage />;
}
