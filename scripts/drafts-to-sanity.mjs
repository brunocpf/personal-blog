// Validate markdown drafts in content/posts and write them as Sanity *draft*
// documents to content/out/drafts.ndjson, ready for
// `npx sanity documents create ../content/out/drafts.ndjson --replace`.
//
// Usage: node scripts/drafts-to-sanity.mjs [--only <slug>...]
import { compile } from "@mdx-js/mdx";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const postsDir = path.join(root, "content/posts");
const outFile = path.join(root, "content/out/drafts.ndjson");

const AUTHOR_ID = "a1b811be-0bc3-4349-96b4-23767612b29e";

// Existing categories in Sanity (title -> _id).
const CATEGORIES = {
  ai: "04e14fc3-72d5-4fdc-bd93-1beebf2bf61f",
  tailwindcss: "09eb1603-14d1-4d05-be58-790f9ac14205",
  personal: "0a75e689-6fd3-4185-845e-a790706b4b66",
  lofi: "12fbc0b3-a4c4-4b0d-b562-30822c623031",
  projects: "1a949c72-c41c-4ab7-aa8f-e2d81c277d11",
  shaders: "1d76362d-145b-4af7-ab05-3197aa0d09e2",
  gamedev: "3890ff72-30f3-45cd-8ec8-cf0eadaf2507",
  css: "44cf324a-15c3-430c-8648-35e18fd1c496",
  demos: "494a5b02-84f3-478a-9b51-4e86654b1df8",
  ssr: "57d76acc-6417-4129-b542-78ae65fec500",
  unity: "7549ef7d-98ad-402a-8118-21b9c894b127",
  csharp: "76b30dd6-53b2-4613-b7c3-5536c16c5dee",
  webgpu: "7d66bad8-5422-45b6-b307-5c881ed9ffb7",
  nextjs: "91f57d87-526c-40cf-a241-74715470c190",
  frontend: "96fe7cad-b99b-402c-a1fa-b80fa144bddb",
  meta: "c1dfdc81-809a-4f73-8249-d3a447b35372",
  react: "e4dc8119-f048-4830-abac-c2e656f5b962",
};

// Categories that don't exist yet. They are created as *published* documents
// (a draft post can't be published while it references an unpublished one).
const NEW_CATEGORIES = ["devlog", "godot"];
for (const title of NEW_CATEGORIES) CATEGORIES[title] ??= `category-${title}`;

const key = (...parts) =>
  createHash("sha1").update(parts.join(":")).digest("hex").slice(0, 12);

function parseFrontMatter(source, file) {
  const match = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`${file}: missing front matter`);
  const data = {};
  for (const line of match[1].split("\n")) {
    if (!line.trim()) continue;
    const i = line.indexOf(":");
    if (i < 0) throw new Error(`${file}: bad front matter line "${line}"`);
    const name = line.slice(0, i).trim();
    let value = line.slice(i + 1).trim();
    // YAML-style quoted strings: "..." or '...'
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    if (value.startsWith("[") && value.endsWith("]")) {
      value = value
        .slice(1, -1)
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
    }
    data[name] = value;
  }
  return { data, body: match[2].trim() + "\n" };
}

const only = process.argv.includes("--only")
  ? process.argv.slice(process.argv.indexOf("--only") + 1)
  : null;

const files = (await readdir(postsDir)).filter((f) => f.endsWith(".md")).sort();
const docs = [];
const usedNewCategories = new Set();
let failed = false;

for (const file of files) {
  const { data, body } = parseFrontMatter(
    await readFile(path.join(postsDir, file), "utf8"),
    file,
  );
  if (only && !only.includes(data.slug)) continue;

  const problems = [];
  for (const field of [
    "title",
    "slug",
    "publishedAt",
    "categories",
    "summary",
  ]) {
    if (!data[field]) problems.push(`missing ${field}`);
  }
  if (Number.isNaN(Date.parse(data.publishedAt)))
    problems.push("bad publishedAt");
  for (const c of data.categories ?? []) {
    if (!CATEGORIES[c]) problems.push(`unknown category "${c}"`);
    if (NEW_CATEGORIES.includes(c)) usedNewCategories.add(c);
  }
  for (const [, src] of body.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)) {
    if (src.startsWith("/") && !existsSync(path.join(root, "public", src))) {
      problems.push(`missing image public${src}`);
    }
  }
  try {
    await compile(body);
  } catch (error) {
    problems.push(`MDX: ${error.message}`);
  }

  if (problems.length) {
    failed = true;
    console.error(`✗ ${file}\n  - ${problems.join("\n  - ")}`);
    continue;
  }

  const words = body.replace(/```[\s\S]*?```/g, "").split(/\s+/).length;
  console.log(`✓ ${file} (${data.publishedAt.slice(0, 10)}, ~${words} words)`);

  docs.push({
    _id: `drafts.post-${data.slug}`,
    _type: "post",
    title: data.title,
    slug: { _type: "slug", current: data.slug },
    author: { _type: "reference", _ref: AUTHOR_ID },
    publishedAt: new Date(data.publishedAt).toISOString(),
    categories: data.categories.map((c) => ({
      _type: "reference",
      _ref: CATEGORIES[c],
      _key: key(data.slug, c),
    })),
    summary: [
      {
        _type: "block",
        _key: key(data.slug, "summary"),
        style: "normal",
        markDefs: [],
        children: [
          {
            _type: "span",
            _key: key(data.slug, "span"),
            marks: [],
            text: data.summary,
          },
        ],
      },
    ],
    bodyMd: body,
  });
}

if (failed) process.exit(1);

const categoryDocs = [...usedNewCategories].map((title) => ({
  _id: CATEGORIES[title],
  _type: "category",
  title,
}));

await mkdir(path.dirname(outFile), { recursive: true });
await writeFile(
  outFile,
  [...categoryDocs, ...docs].map((d) => JSON.stringify(d)).join("\n") + "\n",
);
console.log(
  `\nWrote ${docs.length} draft post(s)` +
    (categoryDocs.length
      ? ` and ${categoryDocs.length} new categor(ies)`
      : "") +
    ` to ${path.relative(root, outFile)}`,
);
