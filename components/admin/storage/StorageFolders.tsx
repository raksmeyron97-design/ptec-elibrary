"use client";

import { useLocale, useTranslations } from "next-intl";
import { ChevronRight, Folder } from "lucide-react";
import type { StorageCategorySummary, StorageFolderEntry } from "@/lib/types/storage";
import { formatBytes } from "@/lib/admin/storage-shared";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { folderLabel, spaceUnder } from "./folders";

export default function StorageFolders({
  folders,
  categories,
  onOpen,
}: {
  folders: StorageFolderEntry[];
  categories: StorageCategorySummary[];
  onOpen: (path: string) => void;
}) {
  const t = useTranslations("adminStorage.overview");
  const tCat = useTranslations("adminStorage.categories");
  const nf = numberFormat(useLocale());
  return (
    <ul className="asys-folders">
      {folders.map((folder) => {
        const space = spaceUnder(folder.path, categories);
        return (
          <li key={folder.path}>
            <button type="button" onClick={() => onOpen(folder.path)}>
              <Folder aria-hidden="true" />
              <span>
                <b>{folder.path.includes("/") ? folder.name : folderLabel(folder.path, tCat)}</b>
                {space.files > 0 && (
                  <small>
                    {t("filesCount", { count: nf.format(space.files), n: space.files })}, {formatBytes(space.bytes)}
                  </small>
                )}
              </span>
              <ChevronRight aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
