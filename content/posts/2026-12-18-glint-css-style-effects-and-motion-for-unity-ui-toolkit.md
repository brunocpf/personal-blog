---
title: "Glint: CSS-Style Effects and Motion for Unity UI Toolkit"
slug: glint-css-style-effects-and-motion-for-unity-ui-toolkit
publishedAt: 2026-12-18T21:00:00Z
categories: [unity, csharp, css, gamedev, projects]
summary: Two UI Toolkit packages out today, Glint Motion (free, MIT) and Glint FX, from a web developer trying to get CSS filters, gradients and keyframes into Unity, and checking the pixels against Chrome.
---

# Glint: CSS-Style Effects and Motion for Unity UI Toolkit

UI Toolkit is the closest Unity has come to the web: a DOM-like tree, UXML for markup, USS for styles, flexbox for layout. As a web developer, I felt at home with it right away, and I also kept hitting things I'd normally write in one line of CSS. No `brightness()` filter. No `conic-gradient`. One `box-shadow` per element. `@keyframes` that parse but don't play the way you'd expect. And no `cubic-bezier()` easing for your own C# tweens.

I'd been collecting workarounds for all of these while building the UI for [Adytum](/blog/adytum-devlog-2-moving-to-unity-7), and this week I turned them into two packages, both released today:

- **Glint Motion** (free, MIT): deterministic motion for UI Toolkit. A clock you can step, tweens, CSS-style keyframes with `cubic-bezier` easing and fill modes, transitions, sequences and reduced motion. [Repository](https://github.com/brunocpf/glint)
- **Glint FX**: the effects layer on top of it. Filters, glows, gradient text, backdrop blur, GPU particles, screen transitions and a gamepad focus cursor, with styles written in browser-CSS syntax. It's heading to the Unity Asset Store.

Both need Unity 6000.7 (6.7) or newer, and both also compile on Unity 7.

## Stack

- Unity 6000.7.0f1 for development and tests, UI Toolkit as the only dependency of Glint Motion
- Hand-written UI Toolkit shaders using the 6.7 custom filter contract
- URP as the reference pipeline for Glint FX, Built-in supported, HDRP partial (no web-blend composite)
- Chrome 159 headless for reference screenshots
- GameCI on GitHub Actions for the Unity test runs

## Glint Motion

The API is what I'd want coming from CSS and the Web Animations API: one line to start, awaitable handles and keyframes that read like `@keyframes`.

**Packages/dev.bruno-fernandes.glint/README.md**

```csharp
using BrunoCPF.Glint;

panel.FadeIn(); // one line, no setup

await card.Animate(0.32f)
    .Ease(CubicBezier.Css(0.2f, 0.8f, 0.2f, 1f))
    .Opacity(0f, 1f)
    .TranslateY(16f, 0f);

static readonly Keyframes Pop = new Keyframes()
    .At(0.0f, f => f.Scale(0.8f).Opacity(0f))
    .At(0.6f, f => f.Scale(1.06f), Ease.Out)
    .At(1.0f, f => f.Scale(1f).Opacity(1f));

list.Children().Stagger(0.04f, (el, i) => el.Play(Pop, 0.3f, fill: Fill.Both));
```

![The Glint Motion Gallery sample: a card slides up, a badge pops, a list staggers in and an HP bar takes damage and heals](/blog/glint-css-style-effects-and-motion-for-unity-ui-toolkit/glint-motion-gallery.gif)

I tried to keep CSS semantics wherever there was a choice to make:

- An element's first frame is written when the motion is created, so nothing flashes for a frame before the animation starts.
- With `Fill.None` the element goes back to its underlying inline or USS value when the motion ends.
- A negative delay starts a motion partway, like `animation-delay`. Several animations on one element layer like a CSS `animation` list.
- A `Transition` retargets from the current value, like a CSS transition does when you change the property mid-flight.
- Motions on an element that leaves its panel are cancelled, and anything awaiting them resumes.

`CubicBezier` is the CSS timing function. Evaluating it means solving the curve for `t` on the X axis first, then reading Y. It uses a few Newton iterations and falls back to bisection when the slope is too flat:

**Packages/dev.bruno-fernandes.glint/Runtime/Easing/CubicBezier.cs**

```csharp
float u = t;
for (int i = 0; i < 8; i++)
{
    float error = Sample(X1, X2, u) - t;
    if (MathF.Abs(error) < 1e-6f)
    {
        return Sample(Y1, Y2, u);
    }

    float slope = Slope(X1, X2, u);
    if (MathF.Abs(slope) < 1e-6f)
    {
        break;
    }

    u -= error / slope;
}

// ... 30 rounds of bisection on 0..1
```

The part I care most about is the clock. Every motion runs on a Glint clock, and you can swap in a manual one that only moves when you step it:

```csharp
var clock = GlintClock.Manual();
root.SetGlintClock(clock);
clock.Advance(0.25f);
```

That makes animated UI testable. A test can step to exactly 0.25 s and assert a value or capture a screenshot, and get the same result every run. Clocks can be paused or time-scaled as a whole, and named groups can be scrubbed with `Seek`. Running motion allocates nothing per frame, and the package works with Domain Reload disabled.

Install it from the Package Manager with a git URL:

```
https://github.com/brunocpf/glint.git?path=/Packages/dev.bruno-fernandes.glint
```

## Glint FX: bring your CSS

Glint FX reads `--glint-*` USS custom properties, and their values use browser syntax. Here's the glass from the Prismfall sample menu, which was ported from an HTML+CSS page:

**Samples~/Prismfall/UI/Prismfall.uss**

```css
/* CSS backdrop-filter, through Glint: blur() is Filters.BackdropBlur (the browser's sRGB blur), saturate() Glint's. */
.card__backdrop {
    --glint-backdrop-filter: "blur(18px) saturate(1.3)";
}

.pill__backdrop {
    --glint-backdrop-filter: "blur(10px)";
}
```

Call `root.UseGlint()` once (or wrap a tree in a `GlintScope` element) and it watches those properties, including on elements added later, without polling every frame. There are properties for filters, enter/exit animations, masks, clip paths, layered backgrounds, box shadows, text halos and more. `@keyframes` can be pasted into a `.keyframes` file and played as written.

![Glint FX frosted glass: a backdrop-filter blur and saturate over moving shapes](/blog/glint-css-style-effects-and-motion-for-unity-ui-toolkit/glint-fx-frosted-glass.gif)

Beyond the CSS ports there's `FxText` (gradient fill with up to 16 stops, stroke, a moving glint, extra weight, a real `line-height`) with per-letter motion that doesn't rebuild the text, a `Shape` element with 13 outline kinds, GPU-animated particles with ten presets, eight screen transitions (fade, fade through, slide, push, wipe, dissolve, iris and shards) and spatial navigation with an animated focus cursor for gamepad menus.

![FxText: a gradient-filled, stroked title with a glint, and per-letter motion on a second line](/blog/glint-css-style-effects-and-motion-for-unity-ui-toolkit/glint-fx-text-effects.gif)

There are three showcase samples, each implemented from an HTML+CSS source, plus a gallery of themed components. The sci-fi mission briefing below uses procedural art, with open-licensed fonts and icons:

![The VECTOR//NULL mission briefing sample, a sci-fi tactical UI built with Glint FX](/blog/glint-css-style-effects-and-motion-for-unity-ui-toolkit/vector-null-briefing.webp)

## What I measured first

Before writing any of the package I wanted to know which of my old workarounds were still needed on 6.7. So the first milestone was a set of spikes: build elements in C# on an offscreen panel, wait six frames in a PlayMode test, read the texture back and compare pixel values. I ran them on 6000.7.0f1 in two scratch projects, one Built-in and one URP 17.7.0. **Both pipelines gave identical pixels for every probe.**

Some of what came out of it:

**USS still can't parse a few things.** `filter: brightness(1.2)` and `saturate(.5)` fail with "Unknown function", and `FilterFunctionType` has no Brightness or Saturate value at all. `background-image: conic-gradient(...)` is rejected. A `box-shadow` with two shadows doesn't just lose the second one: the whole declaration gets dropped, and neither shadow draws. That's why Glint reads its own custom properties instead of fighting the USS parser.

**Some old bugs are fixed.** Pixel stops in a `linear-gradient` used to turn into even percentages. On 6.7 `linear-gradient(red 0px, blue 20px, green 40px)` puts pure blue at y=20 as it should. The built-in `drop-shadow` colour no longer needs lifting on a gamma panel either.

**The Painter2D gradient leak is still there.** I repainted one `fillGradient` fill 300 times: the Texture2D count went up by exactly 300 (from 455 to 755 on URP). The same loop with `fillColor` added zero. So anything that repaints uses vertex-coloured meshes for its gradients instead.

**Exact sRGB matters.** Custom filters on 6.7 have a new shader contract (`UnityUIEFilter.cginc`, instancing, `UIEFilterOutputsLinear()` on the last pass of a list). I tested `brightness(2.2)` on rgb(176, 24, 32), where the expected CSS result is (255, 53, 70). Converting with Unity's `GammaToLinearSpace` gave (255, 52, 70): one level off, because it's a polynomial approximation. The exact sRGB curve gave (255, 53, 70). Not converting at all gave (255, 126, 143). Every Glint filter shader now decodes with the exact formula:

**Runtime/Filters/Shaders/GlintFilter.cginc**

```hlsl
float3 GlintSrgbToLinear(float3 c)
{
    return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4);
}
```

There were a couple of other surprises. `[AutoStaticsCleanup]` exists on 6.7, but with domain reload off it didn't reset a class's statics between Play sessions, so Glint resets its statics by hand in `SubsystemRegistration`. And the native UI Toolkit navigation repeat is fixed at 0.5 s / 0.1 s with no public setting, so Glint's focus navigation sends its own repeats on the Glint clock.

## Matching the browser

Anything with a CSS counterpart is measured against Chrome. The CSS pages are rendered in headless Chrome at device scale 1, the PlayMode tests render the same thing in Unity, and the two are compared side by side, with the numeric cases checked in the tests themselves. Here are the clip paths, Chrome on the left and Glint on the right:

![Clip paths rendered by Chrome (left) and Glint FX (right): star, triangle, even-odd frame, heart, circles, ellipse and rounded inset](/blog/glint-css-style-effects-and-motion-for-unity-ui-toolkit/clip-paths-chrome-vs-glint.webp)

Film grain is SVG `feTurbulence` noise implemented from the spec. The noise tests compare sampled values against Chrome's output and allow at most 2 levels of difference per channel, and the grain texture (fractal noise, base frequency 0.8, three octaves) tiles every 128 px without a seam. `WebBlendPanel` composites UI over the camera in sRGB the way browsers blend, so translucent panels look the way they did in the web mock-up: 50% white over grey 128 gives 192, where Unity's default linear blend gives 205.

## Built with agents

Like the [Unity AI workflow kit](/blog/unity-ai-workflow-architecture-kit-for-coding-agents), Glint was written with AI assistance (Claude) under my direction, and both packages say so in their docs. They also ship an `llms.txt` and an agent guide with the entry points, rules and the measured UI Toolkit findings, so a coding agent has what it needs to write correct Glint code.

## What's next

Glint Motion is on GitHub today, and Glint FX is heading to the Asset Store. Next up is a public API that lets other packages add their own animatable channels to Glint Motion, plus `GlintCapture` and a Figma import for Glint FX. If you try Glint Motion, the Gallery sample under Package Manager › Samples is the quickest way to see it running.
