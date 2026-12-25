import { notFound } from "next/navigation";
import { adminGetPathDetail } from "@/app/actions/learning-paths";
import PathBuilderForm from "../../_components/PathBuilderForm";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export default async function EditPathPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRouteAccess("paths.edit");

  const { id } = await params;
  const path = await adminGetPathDetail(id);
  if (!path) notFound();

  return (
    <PathBuilderForm
      initial={path}
      pathId={id}
    />
  );
}
