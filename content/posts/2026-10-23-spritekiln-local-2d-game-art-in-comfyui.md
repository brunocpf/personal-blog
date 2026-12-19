---
title: SpriteKiln: Local 2D Game Art in ComfyUI
slug: spritekiln-local-2d-game-art-in-comfyui
publishedAt: 2026-10-23T18:00:00Z
categories: [ai, gamedev, projects]
summary: A ComfyUI node pack and 30 workflows for pixel and HD sprites, rotations, animations, tilesets, rig parts and normal maps, all running on open-weight models on my own Mac.
---

# SpriteKiln: Local 2D Game Art in ComfyUI

Hosted pixel-art generators like Retro Diffusion and PixelLab got good. You type a prompt and get a sprite at a real pixel size, then rotate it to 8 directions, animate it, and export a spritesheet. I wanted that same feature list running on my own machine with open-weight models, so I could script it, look inside every step, and keep iterating on game art without uploading anything.

The open models are there now. Z-Image Turbo makes a usable image in 8 steps, FLUX.2 klein 4B is small enough to run next to other models and already has pixel-art LoRAs, and Wan 2.2 handles image-to-video well enough to animate a sprite. The missing part was everything around the models: turning a 1024 px "fake" pixel-art render into a true 64×64 sprite, keeping frames aligned, keying out backgrounds, writing sheets an engine can read.

That's what **SpriteKiln** is: a ComfyUI node pack with 41 nodes, 30 ready-made workflows, a model downloader, a scripting CLI and an optional browser UI.

[Repository](https://github.com/brunocpf/spritekiln)

![Pixel art styles: an 8-bit knight, an HD-2D character, a 32-bit samurai, a GBA-style dragon and a painted scene](/blog/spritekiln-local-2d-game-art-in-comfyui/pixel_styles.png)

## Stack

- ComfyUI 0.41+ (FLUX.2 klein, Wan 2.2, SAM3, MoGe and background removal are built-in nodes there)
- Z-Image Turbo for text-to-image, FLUX.2 klein 4B for edits, references and rotations
- Qwen-Image-Edit-2511 with a multiple-angles LoRA for higher-consistency rotations
- Wan 2.2 I2V-14B (GGUF Q4) with 4-step Lightning LoRAs for animation
- BiRefNet for background removal, SAM3.1 for rig parts, MoGe-2 for AI normals
- numpy/scipy/Pillow for everything pixel-level, so the node pack has no extra dependencies

All of it was developed and tested on an Apple M5 Pro with 48 GB of unified memory, running ComfyUI on MPS. NVIDIA should work since it's the same models, but I haven't tested it.

## What's in the box

The workflows are numbered and mostly map to a feature you'd find in the hosted tools: text to pixel art, image to pixel art, reference images, edit, inpaint, rotate to 4/8 directions, 4-direction walk sheets, animate a sprite, loops, keyframe in-betweening, seamless tiles, autotile tilesets (wang16 and blob47), and palette tools. Then there are the ones I added for my own projects:

- **8-direction animated spritesheets** (16): rotations from klein, then each direction animated by Wan.
- **Equipment layers** (18): re-dress each frame of a base animation with a weapon or armour, and keep only the pixels that changed, so you get paper-doll layers on the same frame grid.
- **Text → animation / VFX** (19) and **animated seamless tiles** (20) for water, lava and similar.
- **HD painted/cartoon mode** (22–26): the same models with the pixel LoRAs off and no grid step.
- **Rig parts** (27) and **sprite normal maps** (28/28b).

![8-direction rotation, a sword slash, and a custom "point to the sky" animation](/blog/spritekiln-local-2d-game-art-in-comfyui/rotate_and_animate.png)

The top row is workflow 06 (5 directions generated, 3 mirrored), the middle row a `sword slash` preset, and the bottom row a free-text animation: "moves his right arm up and points to the sky, then returns his arm to the previous position". Workflow 11 pins the first and last video frame to the sprite, so the "returns to the previous position" part is guaranteed and the clip loops.

## Real pixels, not upscaled ones

Every AI output goes through the same pixel-perfect pipeline: background removal, snapping to a true pixel grid at the exact art size, palette reduction (or palette lock), cleanup and an optional outline. The output is a 1-pixel-per-pixel PNG with transparency.

The core of that is the downscale. The model renders around 1024 px, and each output pixel is a cell of the source. Pixels near the centre of their cell count more than the ones on the anti-aliased borders:

**ComfyUI-SpriteKiln/sk_core.py**

```python
def downscale(rgb, alpha, out_w, out_h, method="dominant", box=None, pre_colors=64, seed=0):
    """Downscale a hi-res (fake) pixel-art image to exactly out_w x out_h art pixels."""
    # ...
    fx = (xs + 0.5 - x0) / (x1 - x0) * out_w
    cx = np.floor(fx).astype(np.int64)
    # weight pixels near the centre of their cell higher (avoids anti-aliased borders)
    wx = np.where(np.abs(fx - cx - 0.5) < 0.3, 1.0, 0.2).astype(np.float32)
    # ...
```

`dominant` picks the most common colour per cell after a k-means pass, `median` keeps skin and hair shading smoother at small sizes. There's also an `auto_detect` mode that finds a fractional grid in an existing image (the idea comes from unfake.js and Astropulse's pixel detector), and `match_reference`, which snaps an edited sprite back to the exact grid of the original, so edits never drift by half a pixel.

Palettes support k-means in OKLab, 15 presets (PICO-8, Game Boy, Endesga 32 and so on), hex strings, or locking to the colours of any image. For animations I use Bayer dithering: the pattern is fixed, so it doesn't shimmer between frames.

## Styles are just data

There are 38 style presets, from 8-bit NES to HD-2D. Each one is a prompt template, a default art size, a colour count, a transparency flag, and the pixel-LoRA strength:

**ComfyUI-SpriteKiln/nodes_gen.py**

```python
# name: (template, art_w, art_h, colors, transparent, pixel_lora_strength)
STYLES = {
    "8-bit (NES)": ("8-bit NES era pixel art of {subject}, very limited palette, chunky pixels, retro game", 64, 64, 12, False, 1.0),
    "GBA (32-bit handheld)": ("Game Boy Advance era pixel art of {subject}, vibrant saturated colors, ...", 96, 96, 32, False, 0.7),
    "high-detail modern (indie)": ("high-resolution detailed modern pixel art of {subject}, ...", 256, 256, 64, False, 0.35),
    # ...
}
```

The LoRA strength turned out to matter more than the prompt. At 1.0 the model draws chunky, low-res pixels, which is right for 8-bit. At 0.35–0.5 it draws fine detail, which the large styles need.

The last thing I added was a battle-sprite preset for mobile JRPG-style side views: an 80 px figure in a 112×112 cell. A new `fit_figure` mode crops to the figure, scales it to that height and stands it a few pixels above the cell bottom, with one crop box for a whole batch so animation frames stay aligned. Below roughly 64 px a model-drawn figure loses its face. Hand-pixelled games get away with much smaller figures, but generated ones need about 80.

## HD mode, rig parts and normal maps

Not everything I want to make is pixel art. The HD workflows use the same models without the pixel LoRAs, and `SK HD Cutout` produces soft-edged transparent PNGs. It removes the backdrop colour from the edge pixels and gives a whole animation one shared crop.

![HD painted mode: a character, an edit of it with a crown and cape, and a parallax background](/blog/spritekiln-local-2d-game-art-in-comfyui/hd_art.png)

![HD 8-direction turnaround](/blog/spritekiln-local-2d-game-art-in-comfyui/hd_turnaround.png)

The turnaround isn't perfect: look at the back views, where the single sword on his back becomes two. Rotations are the step where generated art drifts the most, which is why there's a slower Qwen-based "HQ" rotate next to the fast klein one.

Workflow 27 prepares a character for cutout animation (Spine, DragonBones, Godot's Skeleton2D). You list the parts in back-to-front draw order, SAM3.1 finds each part from its name, and FLUX.2 klein redraws each part on its own and *complete*, including the areas hidden behind other parts. The output is a folder of aligned full-canvas PNGs, cropped PNGs and a `parts.json` with boxes, draw order and pivot guesses.

![A character split into rig parts: belt, cape, arms, boots, tunic, head, sword](/blog/spritekiln-local-2d-game-art-in-comfyui/rig_parts.png)

It needs a neutral A- or T-pose with limbs apart to work well, and anything you don't list ends up in a `rest` layer. I also tried Qwen-Image-Layered for this, but it returned the whole character as one layer instead of body parts.

The normal maps are model-free by default: a rounded "pillow" from each sprite's silhouette plus relief from the art's own shading, at native resolution. For HD art, 28b blends in MoGe-2 normals, which read real 3D form (faces, folds, belts) and look much better under a moving light.

![Normal maps for a pixel knight and an HD hero, lit by a circling light](/blog/spritekiln-local-2d-game-art-in-comfyui/normal_maps.png)

## Choosing models for a Mac

A few decisions came straight from running on MPS:

- **MPS can't hold fp8 tensors**, so ComfyUI would up-cast fp8 checkpoints to 16-bit anyway. The suite uses bf16/fp16 for the small models and GGUF Q4 for the 14B/20B ones.
- **FLUX.2 klein 4B over 9B**, because it's Apache-2.0 and has the pixel-art LoRAs.
- **Wan 2.2 TI2V-5B was tested and rejected.** On MPS it produced colour-corrupted video even at its native resolution, and it was slower (702 s) than Wan 14B Q4 with the 4-step Lightning LoRAs (~450 s).

The full install (`core` + `anim`) is about 73 GB of models. Some timings from the README, with models already on disk:

| Workflow | Output | Time |
|---|---|---|
| 01 Text → pixel art | 64×64 sprite | ~15 s (76 s cold) |
| 06 Rotate 8 directions | 8-frame sheet | 138 s |
| 10 / 11 Animate (Wan 2.2 14B, 33 frames) | 4–12-frame sheet + GIF | 500–640 s |
| 16 8-direction animated sheet | 8 rows | ~40 min |
| 27 Character → rig parts (8 parts) | aligned layers + JSON | ~5 min |
| 28 Sprite normal map (64×64) | normal + height + preview | 10 s |

Stills are quick. Animation is the slow part, and an 8-direction animated sheet is something you start before lunch.

## Scripting it

Each workflow has an API-format version, and `sk_run.py` runs any of them against a local ComfyUI, overriding node inputs from the command line:

```bash
python3 scripts/sk_run.py 01_text_to_pixel_art --set "SK_StylePreset.subject=a goblin archer" --seed 7
python3 scripts/sk_run.py 16_8dir_animated_spritesheet --image sprite=hero.png --set "SK_AnimationPreset.action=walk"
python3 scripts/sk_run.py 06_rotate_8_directions --list      # show editable nodes/inputs
```

The workflows themselves are generated from code (`build/build_workflows.py`). It reads ComfyUI's live `/object_info`, so widget orders always match the installed version. Outputs include the native PNG, an upscaled preview, frames, a spritesheet with Aseprite-compatible JSON (one tag per row, so `S/SE/E/...` for direction sheets), GIF and APNG.

## Trying it

```bash
git clone https://github.com/brunocpf/spritekiln && cd spritekiln
./install.sh --models core anim     # node pack + workflows + examples + ~73 GB of models
# restart ComfyUI → sidebar: Workflows → SpriteKiln
python3 webui/serve.py              # optional browser UI on http://127.0.0.1:8189
```

The code is GPL-3.0, the same license as ComfyUI. The models aren't part of the repo; the downloader fetches them from their authors, and each one has its own license, so check those before using outputs commercially.

If you try it on an NVIDIA card, I'd like to know how it goes.
