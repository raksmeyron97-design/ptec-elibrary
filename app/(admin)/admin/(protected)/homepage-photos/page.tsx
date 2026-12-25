import { getAllPhotos } from "@/app/actions/homepage-photos";
import HomepagePhotosClient from "./_components/HomepagePhotosClient";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export const metadata = { title: "Homepage Photos - PTEC Library" };

/** The photos of the homepage. getAllPhotos() checks the permission too. */
export default async function HomepagePhotosPage() {
  await requireRouteAccess("homepagePhotos.manage");
  return <HomepagePhotosClient photos={await getAllPhotos()} />;
}
