import { adminGetBookRequests } from "@/app/actions/book-requests";
import BookRequestsClient from "./_components/BookRequestsClient";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export const dynamic = "force-dynamic";

export default async function BookRequestsPage() {
  await requireRouteAccess("books.requests");
  const requests = await adminGetBookRequests();

  // The band is drawn by the client part: its "3 pending" follows each change.
  return <BookRequestsClient requests={requests} />;
}
