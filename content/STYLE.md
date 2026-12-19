# Writing guide

Distilled from the posts already on the blog (Mnemos, LLM Checkers, the WebGPU
series, Reactive Modifiable Properties). New posts should read like those.

## Voice

- First person, conversational but technical. "I wanted to…", "I thought it
  would be fun to…", "This is also a good excuse to…".
- Lead with the motivation: why the project exists, what itch it scratches,
  what new API or idea it was an excuse to try. Then link the repo early
  (`[Repository](https://github.com/brunocpf/...)`).
- Honest about trade-offs and dead ends ("LLMs are definitely not the best tool
  for this", "this didn't work out"). Numbers beat adjectives: sizes, timings,
  counts, versions.
- Plain words. Avoid hype and filler: no "game-changer", "delve", "seamless",
  "In this post we'll explore", "Let's dive in", "In conclusion". No triple
  adjective lists. Em dashes sparingly.
- End with where it's going next or a light invitation to try it, one or two
  sentences. No recap of the whole post.

## Structure

- `# Title` as the first line (the reading page strips it and uses its own h1).
- Short intro (2–4 paragraphs), then `##` sections. Technical posts often have a
  `## Stack` bullet list near the top.
- Code: fenced with a language, preceded by the file path in bold on its own
  line, e.g. `**src/shaders/slime/simulation.ts**`. Show the interesting part,
  elide the rest with `// ...`.
- Asides as `> Note: ...` blockquotes.
- Images/GIFs: `![Alt text](/blog/<slug>/file.gif)` on their own line, a
  caption-like sentence before or after. Every post should have at least one
  visual when one exists.
- Videos: `<YouTube id="VIDEO_ID" title="Video title" caption="Optional caption" />`
  on its own line (privacy-friendly youtube-nocookie embed). Prefer an existing
  video from Bruno's channel over a recapture when one exists for that date.
- Lengths: tutorials 1,500–3,000 words; project posts 800–1,800; devlogs
  600–1,200.

## Facts

- Only state what the code, docs, commit history or the author confirms. When
  in doubt, leave it out or phrase it as the author's plan.
- Backfilled posts are dated when the work happened and must not mention
  anything that happened later than their date.
- Unreleased story and lore of the games: tease only, no spoilers.
- Asset Store prices only once the listing is live.
- Never mention private repos' internal links, client names, credits spent on
  paid services, or the dolar-em-dia project.

## Series

- WebGPU in Next.js: Part 1 setup, 2 TypeGPU, 3 uniforms/animation (2025).
  Part 4 vertex+fragment with `'use gpu'` TypeGPU 0.12, Part 5 compute shaders,
  Part 6 slime + ant simulation. Code: github.com/brunocpf/nextjs-webgpu-playground
- Corrections to earlier posts are **new** posts that link back; old posts are
  not edited.
