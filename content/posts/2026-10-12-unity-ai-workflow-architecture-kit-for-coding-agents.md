---
title: "Unity AI Workflow: An Architecture Kit for Building Unity Games with Coding Agents"
slug: unity-ai-workflow-architecture-kit-for-coding-agents
publishedAt: 2026-10-12T18:00:00Z
categories: [unity, ai, gamedev, projects]
summary: An opinionated kit of rules, skills, starter files and checks that keeps Codex and Claude Code on the same architecture across a long-lived Unity project, and the first game built on it.
---

# Unity AI Workflow: An Architecture Kit for Building Unity Games with Coding Agents

I've been writing more and more game code with coding agents (Codex and Claude Code, mostly). For a weekend prototype that works fine out of the box. For a project I expect to keep working on for months, it gets shaky: every new session starts from zero and can make different structural choices than the last one, and nothing stops a `Utils` folder nobody owns or `Assembly-CSharp` quietly referencing everything.

On the web I'd solve this with a template repo, a lint config and CI. Unity has fewer of those conventions, and an agent doesn't read a template the way a person does. It needs the rules written down in a place it will actually load, close to the task it's doing. So I started writing those rules down, and over the last few weeks they turned into a reusable kit: **unity-ai-workflow**.

It's a standards/source kit, not a project template. It gives a new or existing Unity project an architecture, a set of task skills for the agents, copyable starter files and quality gates, plus a small Python installer that keeps all of that versioned per project. This post describes it as of v0.6.0, released on October 10.

[Repository](https://github.com/brunocpf/unity-ai-workflow)

## Stack

- Unity 6000.7 beta (the evaluation target is 6000.7.0b3), C# 9 / netstandard2.1 compatibility profile with a C# 14 profile waiting on capability checks
- R3 for state and UI streams, UniTask for finite async work, LitMotion for procedural motion, VContainer for composition scopes, UI Toolkit for UI
- A pinned .NET 10 SDK harness for engine-independent code and analyzers
- Python 3.10+ for the installer, with 64 installer/verification tests at v0.6.0
- Skills and rules for Codex and Claude Code (either or both)

## What's in the kit

The repository has four kinds of content:

- **References**: one markdown file per concern (architecture, composition, reactive ownership, UI binding, localization, CI, assets, toolchain and so on). These own the policy.
- **Skills**: six task skills that route to the right references: project bootstrap, features, UI, assets, validation and toolchain. Two more are global entry points, `unity-workflow-start` and `unity-workflow-update`.
- **Starter files**: `AGENTS.md`, `.editorconfig`, `csc.rsp`, `Directory.Build.props`, an asmdef, hooks, VS Code settings and quality scripts.
- **Examples**: small, compilable C# showing the patterns (a ViewModel, a navigation stack, a UI template catalog, authoring definitions).

The split matters. A skill is short and only says where to look; the agent then loads just the reference for the concern it's changing instead of the entire rulebook. Here's the whole job description of the UI skill:

**skills/unity-ui-workflow/SKILL.md**

```md
---
name: unity-ui-workflow
description: Design and implement game UI, custom UITK controls, MVVM/R3 presentation, USS and UI content loading under this workflow.
---

Use project rules and the current request. Reference names below resolve under `docs/standards/references/` (or `references/` in the kit); load only the concern being changed.
```

## The architecture

The default is a modular monolith with dependencies pointing inward, explicit composition and MVVM for presentation. It applies to prototypes too: scope decides which features exist, not whether boundaries do. Each layer is its own assembly:

| Assembly | Owns | May depend on |
|---|---|---|
| Game.Core | Domain values, rules, state transitions | Nothing |
| Game.Application | Use cases, ports, session state, R3 projections | Core |
| Game.Presentation | Engine-independent ViewModels | Application, Core |
| Game.Unity.Runtime | Engine, platform, persistence adapters | Application, Core |
| Game.UI | UI Toolkit controls and binding adapters | Presentation, Core |
| Game.Composition | Container registrations, factories | Everything |

Core, Application and Presentation have `noEngineReferences: true`, so they can't touch `UnityEngine` at all, and they're also compiled separately in SDK projects. That second compilation is what makes the boundary checkable: the kit asks you to inspect the *compiled* assembly references, because a namespace scan alone doesn't catch a transitive dependency on the engine.

ViewModels are plain C#. The UI only sees state and commands, and the use case still validates everything:

**examples/Presentation/InventorySlotViewModel.cs**

```csharp
// Owner-thread-only. Borrows the use case; owns projection and subscription.
public sealed class InventorySlotViewModel : IDisposable
{
    private readonly IInventory _inventory;
    private readonly ReactiveProperty<InventorySlotState> _state =
        new ReactiveProperty<InventorySlotState>(new InventorySlotState("Item", "0", false));

    public Observable<InventorySlotState> State => _state;

    // ...

    public void Activate()
    {
        if (!_disposed && _state.Value.CanActivate)
        {
            // UI gating improves UX; the use case must revalidate the command.
            _inventory.Activate(_itemId);
        }
    }
}
```

It doesn't ask for a global event bus, a mediator or generic repositories. One owner per piece of mutable state, every subscription with a lifetime owner, and a clear split between what R3, UniTask, LitMotion, USS transitions and Animator are allowed to drive, so two systems never animate the same property.

## Analyzers and the "prove it fails" rule

Most of the rules are enforced by the compiler. Every owned asmdef gets its own response file:

**starter/csc.rsp**

```
-nullable:enable
-warnaserror+
-langversion:9.0
-analyzerconfig:.editorconfig
```

That last line has a story. In an earlier trial project, Unity loaded the analyzer DLL but ignored the severities in `.editorconfig` until the config was passed to the compiler explicitly. The project's warnings looked fine because nothing was being checked.

That's why the kit has a rule I now use everywhere: a configuration only counts once you've seen it fail. Bootstrapping a project includes disposable faults: a nullable dereference (CS8602) in a file *without* a `#nullable` directive, an enabled analyzer rule, a formatting violation, unused imports. Each one has to produce the expected diagnostic ID, and then the clean build has to pass again. A green check with zero tests or zero analyzed files is treated as a failure, not a pass.

The SDK side uses the same idea:

**starter/Directory.Build.props**

```xml
<PropertyGroup>
  <LangVersion Condition="'$(LangVersion)' == ''">9.0</LangVersion>
  <Nullable>enable</Nullable>
  <TreatWarningsAsErrors>true</TreatWarningsAsErrors>
  <EnforceCodeStyleInBuild>true</EnforceCodeStyleInBuild>
  <EnableNETAnalyzers>true</EnableNETAnalyzers>
  <AnalysisLevel>10.0-recommended</AnalysisLevel>
  <RestorePackagesWithLockFile>true</RestorePackagesWithLockFile>
  <Deterministic>true</Deterministic>
</PropertyGroup>
```

## Installing it

Install the two global entry points once:

```sh
git clone https://github.com/brunocpf/unity-ai-workflow.git
cd unity-ai-workflow
python3 install.py install-global --agent both
python3 install.py check-global
```

Then open an empty folder in a new agent session and say something like "Use unity-workflow-start to bootstrap the foundation for [game concept, scope, constraints]". The bootstrap stops at **Foundation ready**. The first playable slice is a separate milestone, and you have to ask for it.

The installer also has `install`, `update`, `assess`, `check` and `restore` for individual projects. `assess` is the useful one: the update skill compares a newer kit with what a project actually has, keeping the project's own decisions and ADRs, and reports what applies instead of overwriting everything.

v0.6.0 changed how the kit gets into a project. Before, every game had its own copy of the standards and skills in git. Now new projects default to a **shared cache**: the project commits a pin (an exact kit commit) and a small `restore.py`, and the rules live in a versioned cache under `~/.local/share/unity-ai-workflow/` that's linked in locally. Two games on the same pin share a cache, and updating one doesn't move the other. Restores check the archive hash and fail offline instead of falling back to some other version. Windows needs directory symlink permission for this, so `--mode vendored` is still there for a self-contained copy.

## Cutting it back down

Up to v0.4 the kit also came with a planning process: an OpenSpec profile, a pinned Node toolchain, requirement and evidence-map tooling. That was a lot of machinery for every session to carry, and none of it was about Unity. v0.5.0 removed all of it. The managed payload went from 113 files to 94, and the kit now covers Unity engineering only: architecture, tooling, tests, CI. How you plan the work is up to each project.

## NullBloom: the first game on it

The kit is easier to trust once a real project depends on it, so on September 26, the same afternoon the kit got its own repository, I bootstrapped **NullBloom**: a twin-stick bullet-hell metroidvania with combat puzzles, built for Windows, macOS, Android and iOS. It's private for now, so here's a quick look at where it is.

It runs on the Unity 6.7 beta, on purpose. The first ADR in the repo records that choice ("production project on explicitly selected beta"): keep the full architecture and scope, check each compiler/runtime/package capability you depend on, write down the gaps, and never treat the beta as production-validated just because you chose it. It started on 6000.7.0b2 and moved to b3 on October 5. The language stays at C# 9 until a C# 14 profile passes the kit's checks.

The first scene is a neutral graybox "combat-feel lab": dark slabs that absorb shots, cyan panels that reflect them, ochre blocks that break, and a stationary enemy alternating destructible and indestructible bullets.

![The NullBloom combat lab in graybox, with the player vessel and its detached aim chevron](/blog/unity-ai-workflow-architecture-kit-for-coding-agents/null-bloom-combat-lab.webp)

Movement and aim are independent. The left stick (or WASD) moves; the right stick or mouse aims a small chevron detached from the body, and releasing the stick keeps the last aim direction in world space. The first tuning values are 8 m/s, 80 ms acceleration and 60 ms braking. I tested the controller layout with a DualSense over USB in the Editor, and it held up well enough to adopt.

The trickier part was touch. The phone controls are two virtual sticks, and the aim stick fires once you drag past a threshold ring. Thumbs lift and land again all the time, so each stick keeps its state for a short time after release. After a few trials on an iPhone 14 Pro Max the accepted values were 180 ms of movement retention and 600 ms of fire retention. Haptics go through a small native Core Haptics plugin, and the presentation layer decides which cue wins:

**Assets/Game/Presentation/Haptics/HapticFeedback.cs**

```csharp
HapticCue cue = damage ? HapticCue.Damage : casts > _casts ? HapticCue.Ability :
    weapon != _weapon ? HapticCue.Weapon : shots > _shots ? HapticCue.Shot : HapticCue.None;
// ...
bool shotTrain = cue == HapticCue.Shot && _lastPlayed == HapticCue.Shot;
bool lowerPriorityGap = cue != HapticCue.Damage && !shotTrain &&
    cue <= _lastPlayed && now - _lastAny < 0.12;
bool actionRepeat = (cue == HapticCue.Ability || cue == HapticCue.Weapon) &&
    now - _lastCue[(int)cue] < 0.3;
```

Damage always wins, weaker cues are dropped for 120 ms after a stronger one, ability and weapon cues are limited to one every 300 ms, and nothing gets queued for later. It's an ordinary class with no Unity types, so all of this is tested in the .NET harness without a device. Haptics are optional and start off.

![The NullBloom player vessel: a glowing core inside a segmented ceramic ring](/blog/unity-ai-workflow-architecture-kit-for-coding-agents/null-bloom-vessel.webp)

### CI on hosted Linux

The other thing I wanted from day one was Unity tests on every PR on a plain GitHub-hosted Ubuntu runner, without a self-hosted machine. That turned out to be mostly a licensing problem. Copying the Personal license file to the runner fails with `400: Machine bindings don't match`. What works is reactivating the Personal serial with the account credentials on the runner (following GameCI's documented approach), keeping the credentials in Actions secrets, never printing the command and returning the seat afterwards.

The job installs the exact Editor revision and a SHA-256-checked Unity CLI binary, frees enough disk space (it needs about 30 GiB), then runs the project's full test and quality command under Xvfb. The tool cache alone is about 4.9 GB. That work fed straight back into the kit: v0.5.1 added guidance for caching the Library folder on hosted runners and timing each phase, and NullBloom moved to the v0.6 shared pin the same day it shipped.

## What's next

The kit currently lists one evaluated implementation on macOS, so the next step is more games built on it and more platforms covered. NullBloom is moving on to its first real area now that the lab is in place. If you build Unity games with coding agents, try `unity-workflow-start` on an empty folder and see what you get.
