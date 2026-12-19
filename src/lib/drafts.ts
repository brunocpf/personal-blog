import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

// Local markdown drafts (content/posts), only readable in development.
// See content/README.md.
const postsDir = path.join(process.cwd(), "content/posts");

export interface Draft {
  file: string;
  title: string;
  slug: string;
  publishedAt: string;
  categories: string[];
  summary: string;
  bodyMd: string;
}

function parse(file: string, source: string): Draft {
  const match = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const data: Record<string, string> = {};
  for (const line of match?.[1].split("\n") ?? []) {
    const i = line.indexOf(":");
    if (i > 0) {
      data[line.slice(0, i).trim()] = line
        .slice(i + 1)
        .trim()
        .replace(/^(["'])(.*)\1$/, "$2");
    }
  }
  return {
    file,
    title: data.title ?? file,
    slug: data.slug ?? file,
    publishedAt: data.publishedAt ?? "",
    categories: (data.categories ?? "")
      .replace(/^\[|\]$/g, "")
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean),
    summary: data.summary ?? "",
    bodyMd: match?.[2] ?? source,
  };
}

export async function getDrafts(): Promise<Draft[]> {
  if (process.env.NODE_ENV !== "development") return [];
  const files = (await readdir(postsDir)).filter((f) => f.endsWith(".md"));
  const drafts = await Promise.all(
    files.map(async (f) =>
      parse(f, await readFile(path.join(postsDir, f), "utf8")),
    ),
  );
  return drafts.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export async function getDraft(slug: string) {
  return (await getDrafts()).find((d) => d.slug === slug);
}
