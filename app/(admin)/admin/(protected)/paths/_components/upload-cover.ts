/** Sends one picture to the public storage and gives back its address. Throws
 *  with the server's own reason, or with nothing when it did not answer. */
export async function uploadCover(file: File): Promise<string> {
  const body = new FormData();
  body.set("file", file);
  body.set("key", `paths/${Date.now()}-${file.name.replace(/[^a-z0-9.]/gi, "-")}`);
  body.set("target", "public");
  const res = await fetch("/api/admin/upload", { method: "POST", body });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "");
  return data.url;
}
