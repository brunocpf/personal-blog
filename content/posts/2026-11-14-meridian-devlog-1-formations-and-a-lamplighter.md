---
title: "Meridian Devlog #1: Formations, Elements and a Lamplighter"
slug: meridian-devlog-1-formations-and-a-lamplighter
publishedAt: 2026-11-14T18:00:00Z
categories: [devlog, gamedev, unity, csharp]
summary: Two weeks into Meridian, a JRPG prototype on the Unity 7 alpha and C# 14, with a Final Fantasy XIII style chain battle, eleven elements of effects, and a first playable character walking a black lake.
---

# Meridian Devlog #1: Formations, Elements and a Lamplighter

I have a second game project now. It's called **Meridian**: a fantasy JRPG about a lamplighter, a disgraced astronomer and a fallen star, in a world whose heavens are a great machine. That's all I'll say about the story for now.

Where Adytum is a first-person dungeon crawler, Meridian is a third-person game with chibi characters, and its battles are modelled on **Final Fantasy XIII's Command Synergy Battle**, with FFXIII-2's option to switch which character you control mid-fight. I started the project on October 30, and this post covers the first two weeks, up to yesterday. The repository is private, so the snippets below are excerpts.

It's built on my [Unity AI workflow kit](/blog/unity-ai-workflow-architecture-kit-for-coding-agents) from the first commit, so most of the code was written by coding agents working inside its rules, with me directing, reviewing and making the calls. That's the only way two weeks turned into this much game.

## Stack

- Unity **7000.0.0a12** (the Unity 7 alpha, on CoreCLR) with URP
- **C# 14** on every assembly I own
- VFX Graph for effects, Cinemachine for the battle camera, UI Toolkit for the UI
- [`modifiable-property`](https://github.com/brunocpf/modifiable-property) for stats
- NUnit tests in Edit Mode, plus a pure .NET build of the Core for fast runs

## C# 14 on a Unity alpha

Unity 7 runs scripts on CoreCLR, but scripts still compile against .NET Standard 2.1, and C# 14 isn't officially supported yet. Each of my assemblies has a `csc.rsp` that turns it on (`-langversion:14.0`, nullable enabled, warnings as errors), and a test fails the build if any assembly loses it. Every workaround for the gap is tagged in code with `// UNITY7-NETSTANDARD:` so the upgrade, when it comes, is a `git grep` away.

The payoff is small things like extension blocks, which read nicely for game rules:

**Assets/Game/Core/Elements/ResistanceLevels.cs**

```csharp
public static class ResistanceLevels
{
    extension(ResistanceLevel level)
    {
        public float ToDamageMultiplier() => level switch
        {
            ResistanceLevel.Weak => 2f,
            ResistanceLevel.Normal => 1f,
            ResistanceLevel.Halved => 0.5f,
            ResistanceLevel.Resistant => 0.1f,
            ResistanceLevel.Immune => 0f,
            ResistanceLevel.Absorb => -1f,
            _ => throw new ArgumentOutOfRangeException(nameof(level), level, "Unknown resistance level."),
        };

        // Only a resistance shows on a hit. Normal and Weak stay unknown until revealed (KNO-1).
        public bool ShowsOnHit() => level is ResistanceLevel.Halved or ResistanceLevel.Resistant
            or ResistanceLevel.Immune or ResistanceLevel.Absorb;
    }
}
```

## A spec with rule IDs

Before any battle code, I wrote the rules down. `battle-system-spec.md` describes the system in engine-independent terms: each character fills a segmented ATB gauge, queues commands against it and runs them as a chain, and the party swaps roles mid-fight through Formations (FFXIII's Paradigms). I renamed most of the FFXIII terms: Stagger is **Break**, the chain gauge is **Pressure**, TP is **Starlight**, and the six roles are Striker, Breaker, Guardian, Hexer, Booster and Healer.

The spec is on Revision 4 now, with 242 rules, and every one has an ID like `QUE-3` or `CYC-4`. Where the spec is silent, the behaviour is unspecified, and it goes on a list of open questions instead of quietly copying whatever FFXIII did. The spec ends with 43 acceptance criteria, and the tests are named after them:

**Assets/Game/Tests/EditMode/Core/Battle/CommandCycleTests.cs**

```csharp
[Test]
public void Criterion01_QUE4_queueing_beyond_current_charge_succeeds_and_execution_waits()
{
    var battle = NewBattle(5, 1d);

    Assert.That(battle.Submit(Add(Blitz)), Is.EqualTo(InputOutcome.Accepted));
    Assert.That(battle.Submit(Add(Blitz)), Is.EqualTo(InputOutcome.Accepted));
    Assert.That(battle.Submit(new BattleInput.Execute(Hero)), Is.EqualTo(InputOutcome.Accepted));
    battle.Submit(ConfirmFoe());

    Assert.That(battle.Snapshot[Hero].Phase, Is.EqualTo(CyclePhase.Waiting));
}

// ...

[Test]
public void Criterion07_CYC4_a_full_gauge_without_a_target_executes_nothing()
{
    // ...
}
```

When a rule changes, searching for its ID finds the spec line, the code that implements it and the tests that pin it. With agents writing a lot of the code, that's what keeps "what the battle does" in one place. The Core also hashes its state and has a corpus of pinned whole-fight replays, so a refactor that changes the outcome of a fight shows up as a failing test. There are a bit over 2,000 tests and test cases so far.

## From rules to a battle on screen

The first few days were Core only: the battle clock, the command cycle, damage, Pressure and Break, Formations and the AI. On November 1 the Unity side caught up. The chibi models from my [earlier asset experiments](/blog/chibi-jrpg-heroes-from-ai-to-unity) went into the battle with a subset of their clips, retimed so their hits line up with Core's impact beats, plus the first VFX Graph casts, projectiles and ground waves.

Then came the skills. Each role got its generic abilities as assets, with statuses, reactions, stances and zones, and the HUD learned to show them: a row of status chips beside each party frame that scrolls as a marquee when there are too many (rule `STA-6`, yes, the HUD has rule IDs too).

To try all of that without playing through fights, I built a **Skill Lab**: a Playground battle with a docked panel to search any skill by role and element, pick its target, apply statuses, endanger the party, make an enemy use a move, and slow everything down.

![The Skill Lab: Sol Blast on a crab while the lab panel lists the current skill and the cheats](/blog/meridian-devlog-1-formations-and-a-lamplighter/skill-lab-sol-blast.webp)

## Eleven elements of effects

November 4 was effects day. There are ten elements plus a non-elemental Astral, each with its own palette, shapes and motion: Sol is billowing fire, Tide is water as a liquid (never ice), Stella is strobing lightning, Orbit bends the screen like a small black hole, Umbra drinks the light around it. Each one goes through the same effect families (Bolt, Shard, Blast, Burst, Surge, Fall, Brand and Guard), built from shared templates that take only the hue from the element's palette, so the brightness stays consistent and the bloom doesn't turn everything white.

Every element has a contact sheet captured from an effects preview that runs without a battle, and those sheets are how I review them:

![Sol's effect families on the boss, from bolt to guard](/blog/meridian-devlog-1-formations-and-a-lamplighter/sol-contact-sheet.webp)

One rule came out of watching them in the lab: Blasts, Surges and Falls don't throw a projectile anymore. With a shot flying in *and* something dropping from the sky, it looked like the damage came from two places.

## Iria

The second week went into the first character built for this game rather than borrowed from experiments: **Iria**, the lamplighter. The asset pipeline (concept sheets, image-to-3D, segmenting the clothes into garments, rigging) deserves a post of its own, so here's just what she does now.

Her coat started on spring bone chains, which kept creasing, folding in or standing off her legs. The skirt of the coat is now **Unity Cloth**: free at the hem, pinned at the waist, with the leg weights fading towards the hem so it drapes and swings instead of sticking to her thighs. Her lantern hangs from a chain and swings with her.

Her face is **painted**, not modelled. The eyes, brows and mouth are separate parts, each drawing one cell from a face atlas at a time, and blinking swaps cells like drawn animation does: half closed, shut, half open, in about a sixth of a second.

**Assets/Game/Presentation/Characters/BlinkTimeline.cs**

```csharp
public sealed class BlinkTimeline
{
    public const float Closing = 0.04f; // lids half down on the way to shut
    public const float Shut = 0.07f;
    public const float Opening = 0.06f; // half down on the way back up
    public const float Again = 0.14f;   // gap before a double blink

    // ...

    public EyeLid Lid => _into switch
    {
        < 0f => EyeLid.Open,
        < Closing => EyeLid.Half,
        < Closing + Shut => EyeLid.Closed,
        _ => EyeLid.Half,
    };
}
```

The chance roll is passed in, so the same timeline runs in the component and in the tests. Now and then a second blink follows the first, which makes a surprising difference.

![Iria mid-blink](/blog/meridian-devlog-1-formations-and-a-lamplighter/iria-blink.webp)

Yesterday she got her own character shader too, a soft matte look with wrapped diffuse and a gentle rim, and she can walk the first piece of the first dungeon: a black lake. Her lantern is the scene's shadow-casting light, and falling off an edge puts her back on the last ground she stood on.

![Iria on the black lake](/blog/meridian-devlog-1-formations-and-a-lamplighter/iria-black-lake.webp)

![Iria walking the black lake with her lantern](/blog/meridian-devlog-1-formations-and-a-lamplighter/iria-lake-walk.gif)

## Next

The battle and the field still aren't connected, so the next step is the game loop: visible encounters on the lake that start a fight, and a way back out. I'll write the next devlog once Iria can actually get into a battle from there.
