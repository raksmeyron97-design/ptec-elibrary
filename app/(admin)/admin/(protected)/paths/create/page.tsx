import PathBuilderForm from "../_components/PathBuilderForm";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export default async function CreatePathPage() {
  await requireRouteAccess("paths.create");

  return (
    <PathBuilderForm
      initial={null}
      pathId={null}
    />
  );
}
