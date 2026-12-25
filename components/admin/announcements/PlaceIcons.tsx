import { useTranslations } from "next-intl";
import { PLACES, PLACE_ICON, type PlacesOn } from "./words";

/** Where an announcement shows, each place always in the same spot. */
export default function PlaceIcons({ on }: { on: PlacesOn }) {
  const t = useTranslations("adminAnnouncements.place");
  return (
    <span className="ct-places">
      {PLACES.filter((place) => on[place]).map((place) => {
        const Icon = PLACE_ICON[place];
        return <Icon key={place} role="img" aria-label={t(place)} />;
      })}
    </span>
  );
}
