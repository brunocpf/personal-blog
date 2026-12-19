---
title: Mnemos, Nine Months Later: New Models and Some Corrections
slug: mnemos-nine-months-later
publishedAt: 2026-10-24T18:00:00Z
categories: [ai, lofi, projects]
summary: Mnemos now runs multilingual-e5-small and Qwen3-0.6B instead of gte-small and Phi-3.5, downloads models resumably, and a few things I wrote in January are no longer true.
---

# Mnemos, Nine Months Later: New Models and Some Corrections

In January I wrote about [Mnemos](https://bruno-fernandes.dev/blog/mnemos-a-local-first-ai-powered-app), my local-first notes app with on-device semantic search and summaries. After that post the repo sat untouched until this week, when I spent a few days on it: a dependency upgrade and hardening pass, both on-device models replaced, resumable model downloads, Markdown import/export, and a handful of bug fixes.

Some of those changes contradict the January post, so instead of quietly editing it, this post lists what's different and why. The architecture held up. The model choices didn't.

[Repository](https://github.com/brunocpf/mnemos)

## What the January post got wrong

The short version, before the details:

- **Embeddings are no longer `Supabase/gte-small` at `fp32`.** They're `Xenova/multilingual-e5-small` at `q8`, and the server fallback uses `intfloat/multilingual-e5-small`, the hosted copy of the same model.
- **Summaries are no longer Phi-3.5-mini by default.** The default is Qwen3-0.6B (`q4f16`). Phi is still supported, but only if you opt in.
- **"I stick to `fp32`" for stability**: the eval showed `q8` gives the same retrieval results for this model at a quarter of the download.
- **"Even a small model can be multiple megabytes"** was a big understatement. A first run downloads about 118 MB for embeddings and 570 MB for summaries, and January's default summarizer was 2.3 GB. That's why downloads are now resumable.
- **The per-note version check in the embedding worker** that I showed as the cancellation model is gone. A persistent embedding queue replaced it.
- **The `useComlinkWorker` snippet** broke after the React upgrade and had to change.
- **Renaming a note didn't re-index it**, and **deleted notes could still show up in search**. Neither was mentioned in January because I didn't know about them.

The server summarizer (`Qwen/Qwen3-30B-A3B-Instruct-2507`), the chunking design, the workers and the local-first rules are all unchanged.

## Stack changes

- `@huggingface/transformers` 3.8 → 4.3
- Next.js 16.1 → 16.4, React 19.2 → 19.3
- TypeScript 6 (7 is deferred because `typescript-eslint` and `eslint-config-next` don't load with it yet)
- `npm audit fix` took the report from 54 vulnerabilities to 8

## Why I replaced gte-small

Mnemos ships in English and Brazilian Portuguese, and most of my own notes are a mix of both. `gte-small` is an English model. In January I didn't measure what that meant. This time I did.

I wrote a small eval (`scripts/eval/`, results in `docs/model-eval.md`): 30 short notes in English and Portuguese, and 46 queries in English, Portuguese, cross-lingual, plus 12 deliberately indirect ones. Each query has one or two relevant notes. It ran in Node with `onnxruntime-node` on the CPU, then I re-checked the winner in the app on WebGPU. With a dataset this small, one query is about 2 points, so small gaps are noise.

| Model / dtype | Download | Dim | R@1 | R@3 | MRR |
| --- | --- | --- | --- | --- | --- |
| gte-small fp32 (January) | 133 MB | 384 | 0.761 | 0.891 | 0.834 |
| gte-small q8 | 34 MB | 384 | 0.761 | 0.848 | 0.831 |
| **multilingual-e5-small q8** | **118 MB** | 384 | 0.935 | 0.978 | 0.954 |
| paraphrase-multilingual-MiniLM-L12-v2 q8 | 118 MB | 384 | 0.957 | 1.000 | 0.975 |
| EmbeddingGemma-300M q4 | 197 MB | 768 | 0.978 | 0.978 | 0.984 |

gte-small loses about 17 points of R@1 on a bilingual set. I didn't pick the top scorers, for these reasons:

- **EmbeddingGemma** is about 4 points better on R@1, which is within noise here. It's also 768-dimensional (twice the storage and compute per search), several times slower, gated on the Hub, and its ONNX export returns a pooled `sentence_embedding` that the `feature-extraction` pipeline doesn't use, so it would need a custom loader.
- **paraphrase-multilingual-MiniLM** wins by 2 queries, but it was trained with a 128-token window on symmetric paraphrase data. e5 is built for query-to-passage retrieval and handles 512 tokens, which fits chunked notes better.
- **e5-small `q8` scored the same as `fp32`** on this set, at 118 MB instead of 470 MB. That settles the `fp32` question from January.

e5 is an asymmetric model: queries and passages get different prefixes. That, the model id and the dtype now live in one config shared by the worker, the provider and the server fallback, so every vector in the index comes from the same recipe:

**src/lib/embedding-config.ts**

```ts
export const EMBEDDING_MODEL_ID =
  process.env.NEXT_PUBLIC_EMBEDDING_MODEL_ID || "Xenova/multilingual-e5-small";

export const EMBEDDING_DTYPE = (process.env.NEXT_PUBLIC_EMBEDDING_DTYPE ||
  "q8") as "fp32" | "fp16" | "q8" | "int8" | "uint8" | "q4" | "q4f16";

// Asymmetric-retrieval models need different prefixes for queries and passages.
const preset = /e5/i.test(EMBEDDING_MODEL_ID)
  ? { query: "query: ", document: "passage: " }
  : { query: "", document: "" };
```

Embeddings are keyed by `[chunkId+modelId]`, so switching models doesn't need a migration. Once the new model is ready, vectors from other models are dropped and notes are re-indexed in the background.

## Why I replaced Phi-3.5

In January I described Phi-3.5-mini as running fine in the browser. It does run, but it's a 2.3 GB download for a feature that produces three bullet points. I tested 9 models at `q4f16` on 10 notes (short and long, English and Portuguese, bullet lists, a mixed-language note, a recipe and a prompt-injection note), all using the app's prompt:

| Model | Download | Verdict |
| --- | --- | --- |
| Phi-3.5-mini (January) | 2318 MB | Good and faithful, right languages, occasional extra "(Note: ...)" paragraph |
| Qwen3-1.7B | 1426 MB | Best quality, including the injection note. Doesn't load in the browser |
| **Qwen3-0.6B** | **570 MB** | Right language and format, but shallower, sometimes near-verbatim |
| Gemma 3 1B | 763 MB | Summarized Portuguese notes in English |
| Qwen2.5-1.5B | 1222 MB | Fine on CPU, garbage output on WebGPU `q4f16` |

Llama 3.2 1B, Gemma 3 270M, Qwen2.5-0.5B and Qwen3.5-0.8B were unusable or unreliable in different ways (off-task, degenerate text, echoing the security rules, runaway empty lines).

Qwen3-1.7B was the one I wanted. In Chrome it fails with `Can't create a session ERROR_CODE 6 std::bad_alloc`. Phi (2.3 GB, split into `.onnx` + `.onnx_data`) and Qwen2.5-1.5B (a single 1.22 GB file) both load, so my best guess is that single-file models above roughly 1.3 GB don't fit, since the file gets copied into the 4 GB wasm heap. I didn't dig further.

That leaves Qwen3-0.6B as the only model under 1 GB that loaded, stayed multilingual, followed the format and produced correct output on WebGPU. It's 4x smaller than Phi. The trade-off is real: its summaries are shallower, and on short notes it tends to just split the note into bullets:

![A Portuguese note summarized in Portuguese by Qwen3-0.6B on the device](/blog/mnemos-nine-months-later/summary-pt.webp)

If you care more about quality than download size, `NEXT_PUBLIC_SUMMARIZATION_MODEL_ID=onnx-community/Phi-3.5-mini-instruct-onnx-web` brings Phi back.

### The prompt needed a language rule

The first round of the eval used January's prompt, and every model except Qwen3 answered Portuguese notes in English or a mix, and several repeated the security rules back. Two changes fixed most of it: an explicit language line and a fixed bullet format. The prompt is now shared by the worker, the server action and the eval script:

**src/lib/summary-prompt.ts**

```ts
content: `You are a professional assistant that provides summaries for the user's personal notes.
GOAL: Condense the text provided in the user message into a concise summary (max 3 single-sentence bullet points, each starting with "- ").
LANGUAGE: Write the summary in the same language as the notes (for example, Portuguese notes get a Portuguese summary, English notes an English one). Never translate.
// ...
```

Qwen3 is a reasoning model, so the worker renders the chat template itself with `enable_thinking: false`, and strips any `<think>` block that slips through anyway.

## Resumable model downloads

With 688 MB to fetch on first run, a reload at 80% that starts over isn't acceptable. transformers.js lets you replace its `fetch`, so all model downloads now go through a resumable layer:

**src/lib/resumable-download/index.ts**

```ts
export function installResumableDownloads(options: {
  onStorageIssue?: (issue: StorageIssue) => void;
}) {
  store ??= createAutoStore();
  // Best effort: ask the browser not to evict half-downloaded models.
  void navigator.storage?.persist?.().catch(() => undefined);
  env.fetch = createResumableFetch({
    store,
    onStorageIssue: options.onStorageIssue,
  });
}
```

Large files are fetched with HTTP `Range` requests in 8 MiB chunks, and each finished chunk is written to the Origin Private File System (IndexedDB when OPFS isn't available). After a reload or a closed tab, the next load continues from the last stored chunk. If the file changed upstream (ETag mismatch), it restarts cleanly. If the device runs out of space, the download still finishes but isn't saved, and settings shows a warning. Completed chunk copies are pruned once the model is in transformers.js's own cache, and partial downloads nobody resumed in two weeks are dropped.

The settings screen looks much the same as in January, just with smaller numbers. Qwen3-0.6B is a single `model_q4f16.onnx` file:

![Settings showing the Qwen3-0.6B summarization model downloading](/blog/mnemos-nine-months-later/model-download.webp)

## The embedding queue

In January, each embedding request carried a note version, and the worker returned `null` if a newer version had arrived. That kept fast typing from queuing up stale work, but nothing survived a reload: close the tab mid-indexing and that work was lost.

Now there's a persistent `embeddingJobs` table (Dexie schema v3). Every added or changed chunk becomes one job, deduplicated by a unique `[chunkId+modelId]` index. The queue processes batches of 4, writes vectors as it goes, resumes unfinished jobs on startup, and only stamps a note as embedded once all of its jobs are done. Staleness is decided when a batch is persisted, not in the worker: if a chunk is no longer wanted by the time its vector comes back, the write is skipped.

## Smaller fixes worth admitting

- **Renames didn't re-embed.** The editor never passed the title, and the content hash only covered the body. The title is now part of the embedded text and the hash.
- **Deleted notes could be searched.** Soft-deleting a note kept its chunks and embeddings. Schema v2 cleans up those orphaned rows and the trash is purged now.
- **The Comlink hook crashed on load** after the React 19.3 / Next 16.4 upgrade. The memoized proxy was released by Strict Mode's unmount and reused on remount. The worker is now created inside the effect:

**src/hooks/use-comlink-worker.ts**

```ts
useEffect(() => {
  if (typeof Worker === "undefined") return;

  const worker = createWorker();
  const proxy = Comlink.wrap<T>(worker);
  setInstance({ worker, proxy });

  return () => {
    setInstance({});
    proxy[Comlink.releaseProxy]();
    worker.terminate();
  };
}, [...deps]);
```

- **The server fallbacks are stricter.** Inputs are validated with Zod and size-capped, there are per-action rate limits (60 embed requests and 10 summaries per minute), and failures come back as typed error codes (`invalid_input`, `rate_limited`, `not_configured`, `upstream_error`) instead of generic errors.

## New features

- **Markdown ZIP import and export.** All notes export as `.md` files in a ZIP built on the client with `fflate`. Folders become directories, and ids and timestamps go into YAML front matter. Import takes a ZIP or loose `.md` files, can create new ids or merge by id, checks sizes and zip-slip paths, and re-indexes afterwards.
- **Nested folders**, with tree navigation and moving notes between folders.
- **Web Share Target**: sharing text from another app to the installed PWA saves it as a note.
- **An offline indicator**, plus fixes so any app route opens from the cached shell when offline, and the onnxruntime wasm (served from jsDelivr) is cached cache-first.

## What I'd tell January me

Measure before picking a model. I chose gte-small and Phi-3.5 on reputation, and an eval with 46 queries and 10 notes was enough to show that one model didn't fit a bilingual app and the other was more download than the feature needs. The eval scripts are in the repo now, so the next model swap starts with numbers.

RAG chat over notes is still on the list, and with Qwen3-0.6B already on the device it's a smaller step than it was in January.
