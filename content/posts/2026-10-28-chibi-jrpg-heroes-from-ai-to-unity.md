---
title: Chibi JRPG Heroes: From AI Concept to Unity
slug: chibi-jrpg-heroes-from-ai-to-unity
publishedAt: 2026-10-28T18:00:00Z
categories: [gamedev, unity, ai]
summary: Three AI-generated chibi heroes, 11 weapons and a crab boss, from concept image to playable Unity characters with ~1,300 fitted animations, and what I'd do differently next time.
---

# Chibi JRPG Heroes: From AI Concept to Unity

The look I had in mind was the Bravely Default games: chibi heroes with big heads, short arms, and a different weapon for every job. Last week I wanted to find out how far I could get towards that with AI-generated characters. Not one hero standing in a T-pose, but a small party that actually plays in Unity: walk, run, jump, combos with every weapon type, guard, cast, hurt, death and victory.

Two days later I had three heroes (Neri, Tovan and Irla), 11 weapons, a crab boss, and around 1,300 animation clips fitted to those weapons. It works, at prototype quality. Generating the models took the least time. Most of the work went into making generic animations look right on chibi bodies holding a sword.

This post is the findings, not a tutorial. There's no public repo for this one; it's a prototype I'm using to decide how characters will be built in a real game.

![Neri's concept: a front, side and back turnaround in an A-pose](/blog/chibi-jrpg-heroes-from-ai-to-unity/neri-concept.webp)

![Neri in Unity, drawing and firing her bow](/blog/chibi-jrpg-heroes-from-ai-to-unity/neri-bow.gif)

## The pipeline

1. **Concept**: an image generator makes one front/side/back turnaround in a neutral A-pose on a plain white background. The prompt is one paragraph.
2. **Image → 3D**: the front view goes into Tripo, which returns a textured mesh, then auto-rigs it with its Mixamo preset.
3. **Blender**: clean-up, weights, grips and weapon sockets, all scripted.
4. **Animation**: Mixamo clips, normalized and baked per character, with a fitter that keeps the weapon out of the body.
5. **Unity**: a Generic rig per character, an Animator built from the clip library, spring bones for cloth.

Steps 1 and 2 were the quick part. Steps 3 and 4 took most of the two days.

## What the 3D generator gets wrong

The meshes look great in a turntable. They're harder to animate:

- **Clothing layers come back fused to the body.** Capes came back welded to the torso and skirts fused to the thighs. Every character needed cut-and-cap surgery, and Neri's skirt had to be rebuilt from scratch as a surface of revolution with a re-baked texture.
- **Skin weights on clothing are poor.** One cloak was 30% weighted to the head, and a skirt was 65% on the thighs. I rebuilt all the weights: heat weights for the body, rule-based weights for the cloth.
- **Auto-rigging doesn't handle non-humanoids.** For the crab, the "Other" rig option produced a fan of bones into the decorations. I rigged it myself (40 deform bones, 16 clips).
- **Front views lie about depth.** A shield generated from a pure front view came back as a deep drum. A 3/4-view concept works better for weapons.

Even with all the scripts in place, I'd budget about half a day of Blender clean-up per character.

## Mixamo clips on chibi bodies

Mixamo is the obvious source for a big moveset, but its clips were made for adult proportions and no weapon. On a character with a huge head, short arms and a wide skirt, a sword slash goes straight through the hood or the hips.

![The source sword combo on Mixamo's Y Bot, with a placeholder sword](/blog/chibi-jrpg-heroes-from-ai-to-unity/ybot-sword-combo.gif)

A few things I learned the hard way before getting to the fitting:

- Upload the **original** rigged FBX to Mixamo. A Blender re-export makes Mixamo misread the bone orientations, and every clip comes out hunched.
- Normalize everything: 30 fps (the FBX importer silently adopts the source's fps), in-place clips that share the same hips position, and jumps split into start, air and land at the foot-contact frames.
- Some packs are left-handed. The bake detects the active hand automatically and mirrors those clips.

## Fitting weapons to every clip

Every weapon follows the same convention: origin at the main-hand grip, +Y along the handle, +Z towards the blade edge, plus empties for the off-hand grip, the bow string nock and the arrow rest. With that, weapons are interchangeable, and Unity can drive the off hand, the string and the arrows at runtime. Grips are solved per weapon and per character by curling each finger joint until it touches the handle.

The clipping fix is a per-clip fitter in Blender. It samples about 260 points on the weapon's surface, checks them against the deformed body (with the skirt solved and the head, hair and hood treated as one solid), and optimizes a wrist correction over the whole clip. If the wrist alone can't clear, it swings the upper arm out.

**characters/neri/_scripts/weapon_fit2.py**

```python
MAX_RATE = float(os.environ.get("FIT_MAX_RATE", 9.0))
RATE_W = float(os.environ.get("FIT_RATE_W", 1.0))       # cost per deg/frame over MAX_RATE
HARD_RATE = MAX_RATE * 1.4
LIFT_RATE = 8.0         # deg/frame the arm lift (abduction) may change
```

My first version solved frame by frame, greedily, and it popped: the correction flipped axis whenever it hit a constraint limit. Optimizing the whole clip at once fixed that. The rules that ended up working:

- cap the hand's visible rotation at max(12.6°, 1.5× the source hand's speed) per frame;
- ramp any arm swing at no more than 8° per frame;
- fade corrections out instead of switching them off.

The other big lesson was **never trust the fitter's own numbers**. I wrote an independent checker that re-imports the exported FBX the way the engine would. Then I had to validate the checker itself on unfitted clips, because it reported 81 false hits of 5–17 cm. Removing the holding hand opened a hole in the body mesh, and the open shells (the rebuilt skirt, the hood) broke the usual "odd number of ray crossings means inside" test. The fix was to require the nearest surface to face away from the point as well:

**characters/neri/_scripts/check_clips.py**

```python
def inside_depth(tree, p):
    """>0 if p is inside the closed body (odd ray crossings along +X and +Z), depth = distance to surface."""
    # ... count crossings along three rays ...
    if hits < 2:
        return 0.0
    # open shells (rebuilt skirt, hood) break parity for some rays: also require the nearest surface to face away
    loc, nrm, idx, dist = tree.find_nearest(p, 1.0)
    if loc is None or (p - loc).dot(nrm) >= 0:
        return 0.0
    return dist
```

End result: 95–97% of weapon clips have no weapon-in-body clipping, and every bone stays within about 28°/frame of its source. The rest graze 1–7 cm for a few frames, mostly fast attacks into the skirt or belt. At game speed and camera distance, I'm fine with that.

![Irla in Unity: battle idle into a three-hit sword combo](/blog/chibi-jrpg-heroes-from-ai-to-unity/irla-sword-combo.gif)

## Unity: Generic beats Humanoid here

This was the biggest single finding. I started with Unity's **Humanoid** rigs, because retargeting is the whole point of them. But Humanoid stores the hand as two degrees of freedom plus forearm twist within muscle limits, so large wrist corrections get clamped or wrapped. I ran an A/B over 37 clips: in `Sword_Attack_02` the forearm moved 171°/frame on Humanoid, 70 on Generic, and 67.6 in the baked data in Blender. Everything else matched within half a degree.

The fitter's whole job is large wrist corrections, so Humanoid was quietly undoing it. Switching every character to **Generic** plays the baked bones exactly. The cost is no retargeting, so each character needs its own clip set, but I was baking per character anyway. It also meant replacing `Animator.GetBoneTransform` with a small helper that looks up Mixamo bone names, since that API only works on Humanoid.

A few more Unity notes:

- **Blend flips.** If two clips hold a hand more than ~150° apart, a crossfade flips it no matter how long the fade is. I bridged those with generated halfway poses. For a real game I'd use inertialization instead.
- **Combo hand-offs.** Chain into the next attack at the frame that best matches the current pose, keep the wind-up, and blend for 0.3 s. That removed the hip jumps between hits.
- **Off-hand IK** fights the baked clips in jumps and guard exits, so those play the clip's own off hand.
- **Camera.** Chibis need a farther camera than you'd think: 4.5 m with a 40° field of view.

Cloth is still the weak spot. Spring-bone chains on the skirt, coat and scarf read well in motion and cost almost nothing, but a chain can only swing a whole panel. I tried adding weapon capsules to the chains, and it made things worse, so it's off. Skirts and capes in a real game need a vertex cloth simulation, or costumes that stay away from where the weapons go.

## A fully local Irla

Out of curiosity I also rebuilt Irla with the generation and rigging steps running locally on my Mac: Pixal3D for image to 3D and SkinTokens for the rig, then the same Blender scripts and fitter as everything else. It went through the pipeline: 61 of 62 sword clips came out clean, and it imports and plays in Unity like the others.

![Irla from the Tripo pipeline (left) and the fully local version (right), turning in place](/blog/chibi-jrpg-heroes-from-ai-to-unity/irla-tripo-vs-local.gif)

The differences are all in the asset data. The local version's sword idle fit rolled the hand 150–180°, which is why it holds the blade up. Its scarf jitters about seven times more than the original, the eyes are blurrier, and the trousers came out black instead of brown. That's close enough that I'll keep working on the local side.

## Tooling lessons

- **Cap your parallelism properly.** A zsh job-counting bug (`$(jobs -r | wc -l)` runs in a subshell and always returns 0) launched about 486 Blender processes and crashed my Mac three times. Use a PID-tracking limiter with a hard cap and a memory check.
- **Batch your QA.** 20 clips per Blender process instead of one made QA about 50× faster: 585 clips in 2 minutes. Process startup was most of the time.
- **Parallel agent sessions** worked well with one per character, but they share everything: generator settings, Mixamo's single active character per account, CPU and RAM. Check every session's report against its actual output.

## What I'd do differently

The main thing: **decide the character architecture first.** I also prototyped a modular Irla, with a base body and her outfit as a separate skinned mesh on her existing skeleton. All 1,174 of her clips, grips and Unity setup still apply. It works, and it's what a game with jobs or equipment needs. Retrofitting it later means a second model per character, so next time I'd start with the base body, rig and animate that, and build costumes as layers on top.

For the moveset, I'd buy or hand-polish the clips players see most (idles, walk/run, the first three-hit combo per weapon) and use fitted Mixamo clips for the long tail.

Next up is taking these lessons into an actual game, starting with the modular setup and a properly local asset pipeline.
