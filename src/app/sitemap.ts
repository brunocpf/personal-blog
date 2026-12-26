import type { MetadataRoute } from "next";

import { getSitemapPosts } from "@/lib/content";

const siteUrl = "https://bruno-fernandes.dev";
const pages = [
  "",
  "/blog",
  "/about",
  "/company",
  "/contact",
  "/demos/nearest-tailwind-colors",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await getSitemapPosts();
  return [
    ...pages.map((path) => ({ url: `${siteUrl}${path}` })),
    ...posts.map((post) => ({
      url: `${siteUrl}/blog/${encodeURIComponent(post.slug)}`,
      lastModified: post.updatedAt,
    })),
  ];
}
