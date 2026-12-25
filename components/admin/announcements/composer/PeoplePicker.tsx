"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { getAudienceUsersByIds, searchUsersForAudience } from "@/app/(admin)/admin/(protected)/announcements/actions";
import { SearchField } from "@/components/admin/kit";

type Person = { id: string; name: string; email: string | null };

/** Chooses readers one by one, by name or email. */
export default function PeoplePicker({ ids, onChange, error }: { ids: string[]; onChange: (ids: string[]) => void; error?: string }) {
  const t = useTranslations("adminAnnouncements.composer.audience");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; people: Person[] } | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const asked = useRef("");
  const initialIds = useRef(ids);
  const words = query.trim();

  // A saved choice holds ids only: their names are looked up once.
  useEffect(() => {
    if (initialIds.current.length === 0) return;
    let gone = false;
    getAudienceUsersByIds(initialIds.current)
      .then((people) => { if (!gone) setNames((prev) => ({ ...Object.fromEntries(people.map((p) => [p.id, p.name])), ...prev })); })
      .catch(() => {});
    return () => { gone = true; };
  }, []);

  useEffect(() => {
    asked.current = words;
    if (!words) return;
    const timer = setTimeout(async () => {
      const people = await searchUsersForAudience(words).catch(() => []);
      // An answer to older words must not replace a newer one.
      if (asked.current === words) setFound({ query: words, people });
    }, 350);
    return () => clearTimeout(timer);
  }, [words]);

  return (
    <div className="ct-inner">
      <p className="af-label">{t("selectUsers")}</p>
      <SearchField value={query} onChange={setQuery} placeholder={t("searchUsersPlaceholder")} />
      <div aria-live="polite">
        {words && found?.query !== words && <p className="adm-meta py-2">{t("searching")}</p>}
        {words && found?.query === words && found.people.length === 0 && <p className="adm-meta py-2">{t("nobody")}</p>}
      </div>
      {words && found && found.people.length > 0 && (
        <ul className="ct-people">
          {found.people.map((person) => (
            <li key={person.id}>
              <label className="af-choice">
                <input
                  type="checkbox"
                  checked={ids.includes(person.id)}
                  onChange={(e) => {
                    setNames((prev) => ({ ...prev, [person.id]: person.name }));
                    onChange(e.target.checked ? [...ids, person.id] : ids.filter((id) => id !== person.id));
                  }}
                />
                <span>{person.name}{person.email && person.email !== person.name && <small>{person.email}</small>}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {ids.length > 0 && (
        <ul className="ct-chosen" aria-label={t("chosen")}>
          {ids.map((id) => (
            <li key={id}>
              {names[id] ?? id}
              <button type="button" aria-label={t("removeUser", { name: names[id] ?? id })} onClick={() => onChange(ids.filter((other) => other !== id))}>
                <X aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="af-error">{error}</p>}
    </div>
  );
}
