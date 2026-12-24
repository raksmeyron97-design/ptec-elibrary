// The photo header of /journals. Its search always searches the articles.
import { useTranslations } from "next-intl";
import ListingHero from "@/components/ui/listing/ListingHero";

export default function JournalsHero({
  action,
  query,
  kept,
}: {
  /** Locale-prefixed listing path. */
  action: string;
  query: string;
  /** The other filters, sent with the search. */
  kept: [string, string][];
}) {
  const t = useTranslations("journals.hub");
  const tJ = useTranslations("journals");
  const tNav = useTranslations("nav");
  return (
    <ListingHero
      id="journals-title"
      photo="/home/teaching-resources.webp"
      photoClassName="object-[50%_40%]"
      labels={{
        home: tNav("home"),
        section: tNav("digitalLibraryTitle"),
        title: t("title"),
        titleLead: t("titleLead"),
        titleKey: t("titleKey"),
        intro: t("intro"),
        search: t("searchLabel"),
        searchPlaceholder: t("searchPlaceholder"),
        submit: tJ("searchSubmit"),
      }}
      action={action}
      query={query}
      kept={kept}
    />
  );
}
