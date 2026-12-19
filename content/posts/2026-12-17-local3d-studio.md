---
title: local3d studio: Pictures to 3D Models on a Mac
slug: local3d-studio
publishedAt: 2026-12-17T18:00:00Z
categories: [ai, gamedev, projects]
summary: A small web app that turns pictures into 3D models locally on Apple Silicon, then refines, splits, retopologises and exports them. Nothing is uploaded.
---

# local3d studio: Pictures to 3D Models on a Mac

In my [chibi JRPG post](/blog/chibi-jrpg-heroes-from-ai-to-unity) I rebuilt one of the heroes with image-to-3D and rigging running locally on my Mac, and it held up well against the hosted pipeline. Since then I've been generating weapons, props and characters that way, and all of it ran through scripts: a shell command per step, a folder of GLBs, and Blender open on the side to check the results.

That works for me, but it isn't something I'd hand to anyone else, and it's clumsy even for me when I just want to try a picture and turn the result around. So I wrapped it in a small web app: pick a picture, wait a few minutes, look at the model in the browser, then refine it, split it into parts, retopologise it and export it. Nothing is uploaded anywhere.

[Repository](https://github.com/brunocpf/local3d-studio)

![The local3d studio: generation settings on the left, the 3D viewer in the middle, the model library on the right](/blog/local3d-studio/screenshot.webp)

The model in the screenshot is a demo made for it, not a generated result.

## What it does

- **Create**: from one picture, front + back, or four views, with Pixal3D or Hunyuan3D 2.0. *Detailed* keeps the generator's own mesh and texture. *Quad mesh* rebuilds it with quads, a fresh UV layout and a baked texture. *Hero face* rebuilds the head from an upscaled crop.
- **Refine**: Hi3D 1.0 adds surface detail, guided by a front picture.
- **Split**: separates a model into parts, either automatically with P3-SAM or by name ("blade", "guard", "grip").
- **Retopology**: fewer faces, one UV atlas, a baked texture.
- **Export**: GLB, FBX, OBJ, STL, or the separate parts.
- **Viewer**: orbit, pan, zoom, view shortcuts, wireframe, clay, normals and part colours, with a phone layout.

It's a thin front end. The heavy lifting is done by other open-source projects, mostly through [AssetFurnace](https://github.com/Bingeljell/image-to-3dlab), which does the generating. The studio queues jobs, shows progress, and keeps the results and their logs together.

## Stack

- Python standard library for the whole backend (`server.py`)
- Vanilla JS and three.js r170 for the page, no build step
- Blender 4.x as an external program for quad meshes, retopology, splitting and exports
- AssetFurnace for Pixal3D and Hunyuan3D 2.0
- Optional: ComfyUI for Hi3D refine, a Mac port of P3-SAM for automatic splitting

Every step is already a long-running external process, so the server mostly starts them, follows their logs and checks that the expected file exists at the end.

## A job is a list of steps

Each model gets a folder under `data/assets/<id>/` with its pictures, a `meta.json` and a `job.log`. A generation job is a few steps in a row: remove the background from each view, run the generator, then (for *Quad mesh*) clean the mesh up and bake the texture in Blender. Each step appends to the same log, and the UI reads progress from it.

**server.py**

```python
def run_step(aid: str, stage: str, base: float, span: float, cmd: list[str], expect: Path) -> None:
    log = asset_dir(aid) / "job.log"
    with open(log, "ab") as f:
        f.write(f"\n=== {stage} ===\n$ {' '.join(cmd)}\n".encode())
        # ...
            proc = subprocess.Popen(cmd, stdout=f, stderr=subprocess.STDOUT, cwd=STUDIO, start_new_session=True, ...)
        code = proc.wait()
    # ...
    if code != 0 or not expect.is_file():
        tail = [l for l in log.read_text(errors="replace").splitlines() if l.strip()][-4:]
        raise Bad(f"{stage} failed (exit {code}). " + " | ".join(tail)[-600:])
```

A failed step shows the last lines of its log in the UI.

Memory is the real constraint: a job peaks at 15–25 GB. Heavy steps can optionally go through a job-queue wrapper with a lane (GPU or CPU) and an expected peak, so they wait for memory instead of fighting over it:

```python
def gated(name: str, lane: str, peak: int, cmd: list) -> list[str]:
    cmd = [str(c) for c in cmd]
    if JOBQ != "off" and Path(JOBQ).is_file():
        return [sys.executable, JOBQ, "run", "--name", name, "--lane", lane, "--peak-gb", str(peak), "--", *cmd]
    return cmd
```

Here is one of my test runs, a sword from a single picture. In the log, Pixal3D took 115 s and the clean-up and bake 15 s.

![A sword: the input picture (left) and the generated model (right)](/blog/local3d-studio/sword-picture-to-model.webp)

## Local means locked down

"Nothing is uploaded" only means something if the server can't be talked into doing things for someone else:

- By default it listens on this Mac only, refuses other host names (DNS rebinding) and cross-site writes, and only takes JSON writes.
- `./run.sh --lan` opens it to other devices on the same network, behind a generated password. Then a phone or laptop can open it at the Mac's `.local` name. The connection is plain HTTP, so only on a network you trust.
- P3-SAM comes from a third-party Mac port, so it runs inside `sandbox-exec` with no network and writes only to its asset folder.

**p3sam.sb**

```
(version 1)
(allow default)
(deny network*)
(deny file-write*)
(allow file-write* (subpath (param "OUT")) (subpath (param "SELF")) (subpath "/private/var/folders") (subpath "/private/tmp") (literal "/dev/null") (literal "/dev/dtracehelper"))
```

One thing I couldn't fix: *Hero face* runs a helper from SkinTokens that listens on all network interfaces while it runs, and deserialises what it receives with `torch.load(weights_only=False)`. That comes from upstream, and the README says so plainly: use Hero face only on a network you trust, or with the macOS firewall on.

## Status: one machine, partly verified

I want to be clear about where this is. It was built and used on one machine, an M5 Pro with 48 GB. These are verified there: Pixal3D generation, Quad mesh, Retopology, Refine, automatic Split, export, and the access rules (there are tests for those).

Not yet run by anyone: four-view generation, Hero face, front + back, Hunyuan3D, and batches. Setting it up on another machine hasn't been tried either. Refine is the hardest part to reproduce, because my Hi3D setup in ComfyUI is a private port.

The licences need attention too. The studio's own code is MIT, but the pieces it drives aren't. Hunyuan3D 2.0 and P3-SAM are under Tencent's community licence, which isn't valid in the EU, the UK or South Korea, and P3-SAM's weights include a backbone released under CC-BY-NC 4.0. The README has the full table. Check it before using results commercially.

## Trying it

You need an Apple Silicon Mac with plenty of memory, [uv](https://docs.astral.sh/uv/), git, Blender 4.x, and AssetFurnace set up for Pixal3D:

```bash
git clone https://github.com/brunocpf/local3d-studio && cd local3d-studio
./install_assetfurnace.sh        # clones AssetFurnace into vendor/ at the tested commit
# set up its Pixal3D route as vendor/assetfurnace/README.md describes (big downloads)
./run.sh
```

Then open http://127.0.0.1:8420. Any feature whose tools are missing stays switched off, with a note in its panel, so you can start with generation alone and add the rest later.

If you set it up on a machine that isn't mine, expect rough edges, and please open an issue when you hit one.
