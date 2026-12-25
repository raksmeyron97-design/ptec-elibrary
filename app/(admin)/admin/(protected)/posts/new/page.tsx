// app/admin/posts/new/page.tsx
import { createClient } from "@/lib/supabase/server";
import PostForm from "@/components/admin/posts/PostForm";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export default async function NewPostPage() {
  await requireRouteAccess("posts.create");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let authorName = "";
  if (user) {
    const { data: profile } = await supabase.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle();
    authorName = profile?.full_name ?? profile?.email ?? "";
  }

  return (
    <PostForm
      authorName={authorName}
    />
  );
}
