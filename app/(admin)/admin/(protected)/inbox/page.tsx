import { adminListContactMessages } from "@/app/actions/contact-messages";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import InboxClient from "./_components/InboxClient";
import { FIRST_VIEW, PAGE_SIZE } from "./_components/inbox-data";

export const dynamic = "force-dynamic";

export default async function AdminInboxPage() {
  await requireRouteAccess("inbox.manage");

  const initial = await adminListContactMessages({ status: FIRST_VIEW, page: 1, pageSize: PAGE_SIZE });

  // The clock comes from the server, so "Today" is the same on both sides of
  // hydration.
  return <InboxClient initial={initial} openedAt={new Date().toISOString()} />;
}
