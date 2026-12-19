import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { getDrafts } from "@/lib/drafts";

// Development-only index of the markdown drafts in ../blog-drafts (see src/lib/drafts.ts).
async function DraftList() {
  await connection();
  if (process.env.NODE_ENV !== "development") notFound();
  const drafts = await getDrafts();
  return (
    <ul className="space-y-3">
      {drafts.map((d) => (
        <li key={d.slug}>
          <Link className="underline" href={`/drafts/${d.slug}`}>
            {d.title}
          </Link>{" "}
          <span className="opacity-60">{d.publishedAt.slice(0, 10)}</span>
        </li>
      ))}
    </ul>
  );
}

export default function DraftsPage() {
  return (
    <section className="container py-16">
      <h1>Drafts</h1>
      <Suspense>
        <DraftList />
      </Suspense>
    </section>
  );
}
