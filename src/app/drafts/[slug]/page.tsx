import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { CustomMarkdownText } from "@/components/custom-markdown-text";
import { getDraft } from "@/lib/drafts";

// Development-only preview of a local markdown draft, using the same reading
// layout and markdown renderer as /blog/[slug].
async function DraftContent({ params }: PageProps<"/drafts/[slug]">) {
  await connection();
  if (process.env.NODE_ENV !== "development") notFound();
  const { slug } = await params;
  const draft = await getDraft(slug);
  if (!draft) notFound();
  const body = draft.bodyMd.replace(/^\s*# [^\n]+\r?\n/, "");
  return (
    <>
      <header className="article-header container">
        <div className="article-meta">
          <time dateTime={draft.publishedAt}>
            {draft.publishedAt.slice(0, 10)}
          </time>
          <span>Draft · {draft.categories.join(", ")}</span>
        </div>
        <h1>{draft.title}</h1>
        <p className="article-deck">{draft.summary}</p>
      </header>
      <div className="article-content prose">
        <CustomMarkdownText value={body} />
      </div>
    </>
  );
}

export default function DraftPage(props: PageProps<"/drafts/[slug]">) {
  return (
    <article className="reading-page">
      <Suspense>
        <DraftContent {...props} />
      </Suspense>
    </article>
  );
}
