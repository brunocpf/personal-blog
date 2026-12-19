# Post drafts

Posts live in Sanity. This folder holds drafts as markdown so they can be
reviewed in git, then pushed to Sanity as **unpublished drafts**.

```
content/posts/YYYY-MM-DD-slug.md   one file per post
public/blog/<slug>/...             images and GIFs referenced as /blog/<slug>/file.gif
```

Front matter (all fields required except `categories` entries must already
exist in Sanity, or be listed under `NEW_CATEGORIES` in the script):

```md
---
title: SpriteKiln: Local 2D Game Art in ComfyUI
slug: spritekiln-local-2d-game-art-in-comfyui
publishedAt: 2026-10-22T18:00:00Z
categories: [projects, gamedev, ai]
summary: One sentence shown on the post card.
---

# SpriteKiln: Local 2D Game Art in ComfyUI

Body in markdown. It is rendered as MDX, so escape `<` and `{` outside code.
```

## Pushing drafts to Sanity

```sh
node scripts/drafts-to-sanity.mjs          # validate + write content/out/drafts.ndjson
cd studio && npx sanity login              # once
npx sanity documents create ../content/out/drafts.ndjson --replace
```

Documents are created with `drafts.` ids, so nothing is public until you press
Publish in Studio. Images are served from `public/blog`, so merge and deploy the
branch that adds them before publishing posts that use them.

See `STYLE.md` for the writing guide.
