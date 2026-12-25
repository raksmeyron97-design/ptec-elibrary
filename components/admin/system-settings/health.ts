import type { SettingsWorkspaceData } from "@/lib/system-settings/types";
import type { HealthItem } from "./texts";

/** What is missing from the PUBLISHED documents, the ones visitors see. */
export function healthOf({ sections }: SettingsWorkspaceData): HealthItem[] {
  const { organization, contact, hours, links, seo } = sections;
  const found: HealthItem[] = [];
  if (!organization.published.name.km) found.push({ section: "organization", key: "nameKm" });
  if (!contact.published.address.km) found.push({ section: "contact", key: "addressKm" });
  if (!Object.values(hours.published.weekly).some((day) => day.length > 0)) found.push({ section: "hours", key: "hours" });
  if (!links.published.mapEmbed) found.push({ section: "links", key: "map" });
  if (!links.published.youtube) found.push({ section: "links", key: "youtube" });
  if (!seo.published.siteDescription.km) found.push({ section: "seo", key: "descriptionKm" });
  if (!seo.published.indexingEnabled) found.push({ section: "seo", key: "indexing" });
  return found;
}
