import { notFound } from "next/navigation";
import { connection } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { draftsDir } from "@/lib/drafts";

const TYPES: Record<string, string> = {
  ".gif": "image/gif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

// Development-only: serves images from the drafts repo's media/ folder so
// /drafts/[slug] can show them before they're uploaded to Sanity.
export async function GET(
  _request: Request,
  ctx: RouteContext<"/drafts/media/[...path]">,
) {
  await connection();
  if (process.env.NODE_ENV !== "development") notFound();

  const mediaDir = path.join(draftsDir, "media");
  const file = path.resolve(mediaDir, ...(await ctx.params).path);
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!file.startsWith(mediaDir + path.sep) || !type) notFound();

  const bytes = await readFile(file).catch(() => null);
  if (!bytes) notFound();
  return new Response(bytes, {
    headers: { "Content-Type": type, "Cache-Control": "no-store" },
  });
}
