import { journalNameOptions } from "@/app/actions/journals";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import PublicationForm from "../_components/PublicationForm";

export default async function NewPublicationPage() {
  await requireRouteAccess("publications.create");
  return <PublicationForm journalOptions={await journalNameOptions()} />;
}
