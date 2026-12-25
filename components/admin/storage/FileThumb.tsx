import { File as FileIcon, FileImage, FileSpreadsheet, FileText } from "lucide-react";
import type { StorageFile } from "@/lib/types/storage";
import { fileKind } from "@/lib/admin/storage-shared";

/** A picture shows itself; anything else shows what kind of file it is. */
export default function FileThumb({ file }: { file: StorageFile }) {
  const kind = fileKind(file.extension);
  if (kind === "image" && file.url) {
    // eslint-disable-next-line @next/next/no-img-element -- admin-only thumbnail for arbitrary storage URLs
    return <img src={file.url} alt="" loading="lazy" className="asys-thumb" />;
  }
  const Icon =
    kind === "image" ? FileImage : ["xlsx", "csv"].includes(file.extension) ? FileSpreadsheet : kind === "pdf" ? FileText : FileIcon;
  return (
    <span className="asys-thumb" aria-hidden="true">
      <Icon />
    </span>
  );
}
