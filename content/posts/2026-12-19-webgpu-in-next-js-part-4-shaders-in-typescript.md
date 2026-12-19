---
title: WebGPU in Next.js Part 4: Vertex and Fragment Shaders in TypeScript
slug: webgpu-in-next-js-part-4-shaders-in-typescript
publishedAt: 2026-12-19T18:00:00Z
categories: [webgpu, shaders, nextjs, frontend]
summary: Picking the WebGPU series back up a year later: upgrading to TypeGPU 0.12, writing vertex and fragment shaders in TypeScript with 'use gpu', and fixing a few things I got wrong in Part 3.
---

# WebGPU in Next.js Part 4: Vertex and Fragment Shaders in TypeScript

At the end of [Part 3](https://bruno-fernandes.dev/blog/webgpu-in-next-js-part-3-uniforms-and-animation) I promised compute shaders "in the next part". That was over a year ago. The plan was always to end the series with something like Sebastian Lague's [ant and slime simulations](https://www.youtube.com/watch?v=X-iSQQgOd1A), and the slime part is now running in the playground:

![Slime mold simulation running on WebGPU](/blog/webgpu-in-next-js-part-4-shaders-in-typescript/slime-teaser.webp)

Before getting there, though, a lot changed under the series, enough that the code from Parts 2 and 3 doesn't compile anymore. So the rest of the series will look like this:

- **Part 4 (this one):** upgrading, and rewriting the vertex and fragment shaders from Parts 2 and 3 in TypeScript.
- **Part 5:** compute shaders, buffers and bind groups, with smaller examples.
- **Part 6:** the slime and ant simulations.

[Repository](https://github.com/brunocpf/nextjs-webgpu-playground). The state of the code at the end of Part 3 is tagged `part-3`.

## What changed in a year

### Browser support

In [Part 1](https://bruno-fernandes.dev/blog/webgpu-in-next-js-part-1-setup) I mentioned that Safari 26 had just shipped WebGPU and that Firefox still had it behind a flag. Two updates on that:

- Safari 26 didn't only ship it on macOS. WebGPU is enabled by default on **iOS 26, iPadOS 26 and visionOS 26** too, so everything in this series runs on an iPhone. That was the biggest gap when I started, since a "web" graphics API that skipped iOS wasn't something I'd want to ship to real users.
- Firefox enabled it on Windows first (141), then on Apple Silicon Macs running macOS 26 (145), and then on all macOS versions (147). Linux and Android are still Nightly-only or behind a flag at the time of writing; the [gpuweb implementation status page](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status) is the best place to check.

With Chrome and Edge on desktop and Chrome on Android, that covers most of the people likely to visit a page like this. You still need a fallback message for the rest, which the `GpuProvider` from Part 1 already handles.

### TypeGPU

The series used TypeGPU 0.8. It's at 0.12 now, and the changes that matter for us are:

- **Everything we used is stable.** `tgpu["~unstable"].vertexFn`, `.fragmentFn` and `.accessor` are now just `tgpu.vertexFn`, `tgpu.fragmentFn` and `tgpu.accessor`. The `~unstable` namespace we reached into for pipelines is gone.
- **Named exports.** `import { tgpu, d, std } from "typegpu"` instead of a default import plus `typegpu/data` and `typegpu/std`.
- **Simpler pipelines.** `root.createRenderPipeline({ vertex, fragment })` replaces the `withVertex(...).withFragment(...).createPipeline()` chain, and the target format defaults to the preferred canvas format.
- **`root.configureContext({ canvas })`** replaces `canvas.getContext("webgpu")` + `context.configure(...)`, and the context itself can be passed as a color attachment.
- **Shaders in TypeScript.** Functions marked with a `'use gpu'` directive are compiled to WGSL. This existed when I wrote Part 2, but I stuck to WGSL strings then. It's now how the TypeGPU docs write almost everything, and it's what this post is about.

There's also `@typegpu/react` and an experimental `@typegpu/gl` package that runs the same shaders on WebGL2 when WebGPU isn't available. I haven't tried either yet.

## 1. Upgrading

```sh
npm install typegpu@latest @typegpu/noise@latest next@latest react@latest react-dom@latest
npm install -D unplugin-typegpu babel-loader @babel/core @babel/preset-typescript@^7 @webgpu/types@latest
```

> Note: `@babel/preset-typescript` 8 wants Babel 8, while `babel-loader` and the rest of the ecosystem are still on Babel 7, so pin the preset to `^7`.

Then go through the code and replace the `~unstable` calls and imports. For the shader files with WGSL strings, that's the only change; template-literal implementations still work exactly as in Parts 2 and 3:

```diff
-import tgpu from "typegpu";
-import * as d from "typegpu/data";
+import { d, tgpu } from "typegpu";

-export const exampleFragment1 = tgpu["~unstable"].fragmentFn({
+export const exampleFragment1 = tgpu.fragmentFn({
```

## 2. The build plugin, with Turbopack

To write shaders in TypeScript, TypeGPU needs to see the source of those functions, not the minified JavaScript the browser gets. That's the job of `unplugin-typegpu`: at build time it finds functions marked with `'use gpu'`, parses them into a compact AST (called *tinyest*) and attaches it to the function. At runtime, TypeGPU turns that AST into WGSL when the pipeline is created. The same function still works as normal JavaScript on the CPU, which is handy for tests.

The plugin ships integrations for Vite, webpack, Rollup, esbuild and others, and a Babel plugin. Next.js uses Turbopack by default now, which doesn't run webpack *plugins*, but it does run webpack *loaders*. So the way in is `babel-loader` with the Babel version of the plugin:

**next.config.ts**

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // The built-in Babel loader only kicks in when a Babel config file exists.
    // We configure babel-loader ourselves below, scoped to 'use gpu' files,
    // so SWC keeps compiling everything else.
    turbopackUseBuiltinBabel: true,
  },
  turbopack: {
    rules: {
      "*.ts": {
        condition: {
          all: [{ not: "foreign" }, { content: /["']use gpu["']/ }],
        },
        loaders: [
          {
            loader: "babel-loader",
            options: {
              babelrc: false,
              configFile: false,
              presets: ["@babel/preset-typescript"],
              plugins: ["unplugin-typegpu/babel"],
            },
          },
        ],
        as: "*.js",
      },
    },
  },
};

export default nextConfig;
```

A few things worth pointing out:

- The `content` condition means the loader only runs on our own `.ts` files that actually contain `'use gpu'`. Everything else stays on SWC, so the build doesn't get slower across the board.
- `{ not: "foreign" }` skips `node_modules`.
- Babel strips the types, so the output is JavaScript, and `as: "*.js"` tells Turbopack to treat it that way.
- I'm deliberately not adding a `babel.config.js`. If one exists, Next.js switches on its own Babel loader for the whole app. The `turbopackUseBuiltinBabel` line only silences a warning that Next.js prints when it sees a hand-configured `babel-loader`.

> Note: shaders live in `.ts` files in this project, so the rule only matches `*.ts`. If you keep `'use gpu'` functions in `.tsx` files, you'll need a second rule with `@babel/preset-react` (or move them out, which I'd recommend anyway).

## 3. The vertex shader in TypeScript

This is the WGSL vertex shader from Part 2: two triangles covering the canvas, with UVs from (0, 0) at the bottom left to (1, 1) at the top right.

My first attempt at a TypeScript version looked like this:

```ts
const positions = [
  d.vec2f(-1, 1),
  d.vec2f(-1, -1),
  d.vec2f(1, -1),
  d.vec2f(-1, 1),
  d.vec2f(1, -1),
  d.vec2f(1, 1),
];

export const mainVertex = tgpu.vertexFn({
  in: { vertexIndex: d.builtin.vertexIndex },
  out: { outPos: d.builtin.position, uv: d.vec2f },
})(({ vertexIndex }) => {
  "use gpu";
  const pos = positions[vertexIndex];
  // ...
});
```

It type-checks, it builds, and then it fails when the pipeline is created:

```
vertexFn:mainVertex: Index access 'positions[vertexIndex]' is invalid. If the value
is an array, to address this, consider one of the following approaches: (1) declare
the array using 'tgpu.const', (2) store the array in a buffer, or (3) define the
array within the GPU function scope.
```

That's a good error message. The function captures `positions` from the surrounding module, and TypeGPU can inline JavaScript values it knows at build time, but it can't index a plain JS array with a value that only exists on the GPU. `tgpu.const` turns the array into a WGSL constant with a known type:

**src/shaders/main-vertex.ts**

```ts
import { d, tgpu } from "typegpu";

// Two triangles covering the whole canvas. Declared with tgpu.const so it
// becomes a WGSL constant that can be indexed with a runtime value.
const positions = tgpu.const(d.arrayOf(d.vec2f, 6), [
  d.vec2f(-1, 1),
  d.vec2f(-1, -1),
  d.vec2f(1, -1),
  d.vec2f(-1, 1),
  d.vec2f(1, -1),
  d.vec2f(1, 1),
]);

export const mainVertex = tgpu.vertexFn({
  in: { vertexIndex: d.builtin.vertexIndex },
  out: { outPos: d.builtin.position, uv: d.vec2f },
})(({ vertexIndex }) => {
  "use gpu";
  const pos = positions.$[vertexIndex];
  return {
    outPos: d.vec4f(pos, 0, 1),
    uv: pos.add(1).mul(0.5),
  };
});
```

Compared to the WGSL version:

- The input is a regular destructured object, and the output is a plain object literal instead of the generated `Out(...)` struct constructor.
- I dropped the second array of UVs. They're just the positions mapped from [-1, 1] to [0, 1], so `pos.add(1).mul(0.5)` does it.
- `.$` reads the value of a TypeGPU resource inside a GPU function. You'll see it on constants, accessors, uniforms and buffers.

About `.add()` and `.mul()`: TypeGPU 0.10 added operator overloading, so `(pos + 1) * 0.5` works in shaders, but getting TypeScript to accept `+` on vector objects needs extra tooling. Vector methods type-check out of the box, so that's what I'm using in this series.

The fragment shader from Part 2 becomes a one-liner:

**src/shaders/example-fragment1.ts**

```ts
import { d, tgpu } from "typegpu";

export const exampleFragment1 = tgpu.fragmentFn({
  in: { uv: d.vec2f },
  out: d.vec4f,
})(({ uv }) => {
  "use gpu";
  return d.vec4f(uv.x, uv.y, 0, 1);
});
```

## 4. The animated fragment shader

Now the shader from Part 3, the circle that pulses and follows the mouse. The accessors don't change, apart from the API being stable:

**src/shaders/accessors.ts**

```ts
import { d, tgpu } from "typegpu";

export const timeAccess = tgpu.accessor(d.f32);
export const resolutionAccess = tgpu.accessor(d.vec2f);
export const mousePosAccess = tgpu.accessor(d.vec2f);
```

And the shader:

**src/shaders/example-fragment2.ts**

```ts
import { d, std, tgpu } from "typegpu";

import {
  mousePosAccess,
  resolutionAccess,
  timeAccess,
} from "@/shaders/accessors";

const background = d.vec4f(0.2, 0.5, 1, 1);
const circleColor = d.vec4f(1, 0.5, 0.2, 1);

export const exampleFragment2 = tgpu.fragmentFn({
  in: { uv: d.vec2f },
  out: d.vec4f,
})(({ uv }) => {
  "use gpu";
  const resolution = resolutionAccess.$;
  const aspect = resolution.x / resolution.y;
  const correctedUv = d.vec2f(uv.x * aspect, uv.y);
  const mouse = d.vec2f(
    mousePosAccess.$.x / resolution.y,
    1 - mousePosAccess.$.y / resolution.y,
  );

  const dist = std.distance(correctedUv, mouse);
  const pulse = (std.sin(timeAccess.$ * 2) + 1) * 0.5;
  const radius = std.mix(0.03, 0.08, pulse);

  const aaWidth = std.fwidth(dist);
  const t = std.smoothstep(radius - aaWidth, radius + aaWidth, dist);
  return std.mix(circleColor, background, t);
});
```

The main differences from the WGSL version:

- No more `.$uses({ time: timeAccess, ... })`. The plugin sees that the function references `timeAccess` and friends and wires them up on its own.
- WGSL built-ins come from `std`: `std.distance`, `std.sin`, `std.mix`, `std.fwidth`, `std.smoothstep`.
- The colors are module-level constants. Unlike the array in the vertex shader, these are fine: they're never indexed at runtime, so TypeGPU just inlines them.
- Editors understand it. Go-to-definition, rename, and type errors when you pass a `vec3f` where a `vec4f` is expected all work in the shader code now.

It's also a bit more correct than the Part 3 version. More on that below.

![The animated circle following the cursor](/blog/webgpu-in-next-js-part-4-shaders-in-typescript/pulse-circle.gif)

## 5. Updating the RenderPipeline component

Two changes in the component from Part 3. Creating the pipeline:

**src/components/render-pipeline.tsx**

```tsx
// Create pipeline
useEffect(() => {
  if (!root) return;

  let boundRoot: WithBinding = root;

  if (bindings) {
    for (const [accessor, uniform] of bindings) {
      if (!uniform) continue;

      boundRoot = boundRoot.with(accessor, uniform);
    }
  }

  try {
    pipelineRef.current = boundRoot.createRenderPipeline({
      vertex: vertexShader,
      fragment: fragmentShader,
    });
  } catch (error) {
    console.error("Error creating pipeline:", error);
  }
}, [fragmentShader, redraw, root, vertexShader, bindings]);
```

`TgpuRoot` is itself a `WithBinding`, so the loop that binds accessors to uniforms works on the root directly, no `~unstable` needed.

And drawing:

```tsx
const redraw = useCallback(() => {
  const canvas = canvasRef.current;
  const pipeline = pipelineRef.current;

  if (!root || !canvas || !pipeline) return;

  // ... resize the canvas to match its CSS size × devicePixelRatio

  // root.configureContext replaces getContext("webgpu") + context.configure
  contextRef.current ??= root.configureContext({
    canvas,
    alphaMode: "premultiplied",
  });

  pipeline
    .withColorAttachment({
      view: contextRef.current,
      clearValue: [0, 0, 0, 1],
    })
    .draw(6);
}, [root]);
```

The context is now configured once instead of on every frame, and passed straight to `withColorAttachment`. TypeGPU calls `getCurrentTexture().createView()` for us, and `loadOp: "clear"` / `storeOp: "store"` are the defaults.

## Things I got wrong in Part 3

Rewriting the code line by line turned up three mistakes in Part 3. The post stays as it was, so here are the corrections.

**The mouse position only worked on a square canvas.** The shader multiplied the UV's x by the aspect ratio, so x goes from 0 to `width / height`, but divided the mouse x by the *width*, so it went from 0 to 1. On the square canvas from Part 3 those are the same thing. On a wide canvas, the circle drifts away from the cursor the further right you go. Dividing both mouse coordinates by the height, as in the version above, puts them in the same space as the corrected UV.

**The note about the Y flip was backwards.** I wrote that the Y coordinate had to be inverted because "WebGPU's coordinate system has the origin at the top-left corner, while mouse coordinates typically have the origin at the bottom-left". It's the other way around. Mouse coordinates (`clientY`) start at the top and grow downwards. Our UVs start at the *bottom*, because the vertex shader maps clip-space y = -1, the bottom of the screen, to v = 0. The flip is there to convert from top-down mouse coordinates to bottom-up UVs. (WebGPU's framebuffer and texture coordinates *do* start at the top left, which is probably what I was mixing up.)

**The uniforms were created in an effect and copied into state.** The Part 3 page did this:

```tsx
useEffect(() => {
  if (!root) return;

  setTimeUniform(root.createUniform(d.f32, 0));
  setMouseUniform(root.createUniform(d.vec2f, d.vec2f(0, 0)));
  setResolutionUniform(root.createUniform(d.vec2f, d.vec2f(0, 0)));
}, [root]);
```

That renders the page once with no uniforms and then again with them. The newer `eslint-config-next` flags it with `react-hooks/set-state-in-effect`. The uniforms are derived from `root`, so they can be derived during render:

**src/app/typegpu-render-example2/page.tsx**

```tsx
// Uniforms are derived from the root, so derive them during render
// instead of copying them into state from an effect.
const uniforms = useMemo(
  () =>
    root && {
      time: root.createUniform(d.f32, 0),
      mouse: root.createUniform(d.vec2f, d.vec2f(0, 0)),
      resolution: root.createUniform(d.vec2f, d.vec2f(0, 0)),
    },
  [root],
);
```

## Next up

The examples from Parts 2 and 3 are now fully in TypeScript, and everything we did so far ran *per pixel*. In Part 5 we'll switch to compute shaders: running a function over arbitrary data instead of pixels, storage buffers, `createGuardedComputePipeline`, and swapping buffers between frames with bind groups. Those are exactly the pieces the slime simulation above is built from.
