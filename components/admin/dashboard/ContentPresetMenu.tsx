"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import SearchableSelect from "@/components/ui/search/SearchableSelect";

/** The secondary content lists behind one control. It navigates by URL, so the
 *  choice can be bookmarked like the three beside it. */
export default function ContentPresetMenu({
  current,
  options,
  label,
}: {
  current: string;
  options: { value: string; label: string; href: string }[];
  label: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <div className="dash-pick" aria-busy={isPending}>
      <SearchableSelect
        name="content-preset"
        value={options.some((o) => o.value === current) ? current : ""}
        onChange={(value) => {
          const next = options.find((o) => o.value === value);
          if (next) startTransition(() => router.push(next.href, { scroll: false }));
        }}
        ariaLabel={label}
        placeholder={label}
        chevron="down"
        options={options.map(({ value, label: name }) => ({ value, label: name }))}
      />
    </div>
  );
}
