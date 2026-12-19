---
title: Adytum Devlog #2: Moving to the Unity 7 Alpha
slug: adytum-devlog-2-moving-to-unity-7
publishedAt: 2026-11-26T18:00:00Z
categories: [devlog, gamedev, unity, csharp]
summary: Adytum left Godot for the Unity 7 alpha on CoreCLR. How I rebuilt the core with tests that match the Godot numbers bit for bit, the alpha workarounds, and why the game is no longer a roguelike.
---

# Adytum Devlog #2: Moving to the Unity 7 Alpha

In the [last devlog](/blog/adytum-devlog-1-building-the-battle-in-godot) Adytum was a Godot 4 project with a working battle system and a boss fight. A month ago I started rebuilding it in **Unity**, on the **Unity 7 alpha**, and this week the Unity project replaced the Godot one in the repository.

When I posted the Pazuzu fight in August, I mentioned I was evaluating Unity for full production; the Godot version was the prototype that would settle the design. Unity 7's alphas run scripts on **CoreCLR**, and I wanted to see if they were usable for a real project. Since all of Adytum's rules already lived in an engine-free C# library, moving them wasn't the hard part.

![Walking the Undercroft test floor and breaking into a battle](/blog/adytum-devlog-2-moving-to-unity-7/battle-break-in.gif)

## Stack

- Unity 7000.0.0a20 (alpha, CoreCLR), URP, UI Toolkit
- C# 14 on every assembly I own, compiled against .NET Standard 2.1
- VContainer for composition, MVVM for the presentation layer
- [`BrunoCPF.Modifiable.Core`](https://github.com/brunocpf/modifiable-property) 0.5.0, the new engine-free build of my stat library
- NUnit tests that run in the Unity Editor and on .NET 10

## Rebuild, not port

I didn't copy the Godot code over. The rule for every module was to read the Godot code and its tests, decide what to keep, and rebuild it. Old tests that still described the intended behavior became specs. Tuned numbers like the damage formulas and the turn gauge table had to come through unchanged.

For the damage formulas, "unchanged" means bit for bit. I generated 96 seeded cases from the Godot core and stored the expected results as the hex bits of each `float`, so a test can't pass by being close enough:

**Assets/Game/Tests/EditMode/Core/Damage/FormulaParityTests.cs**

```csharp
/// <summary>Differential tests: the rebuilt formulas must match the Godot Core bit for bit.</summary>
public sealed class FormulaParityTests
{
    [TestCaseSource(nameof(Cases))]
    public void Formulas_match_the_Godot_core(string row)
    {
        // ...
        float[] actual =
        [
            CombatFormulas.HitChance(source, target),
            CombatFormulas.CriticalChance(source, target),
            CombatFormulas.Damage(source, target, power, CombatantStatType.Strength),
            CombatFormulas.Damage(source, target, power, CombatantStatType.Magic),
            CombatFormulas.MagicalHealing(source, power),
        ];

        Assert.That(actual, Is.EqualTo(expected));
    }

    private static float Float(string hex) =>
        BitConverter.Int32BitsToSingle(int.Parse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture));
}
```

The core tests live in one place and run twice: under Unity's NUnit 3 in the Editor, and under NUnit 4 in a plain .NET 10 test project. When I adopted alpha 20 on November 19, the Editor ran 1,258 Edit Mode tests.

## A battle you can replay

The Godot battle ran on a state machine with an async controller, because presentation and rules were interleaved. In Unity, the battle is a **deterministic simulation**. You start it, it runs until someone needs a command, and it returns the timeline "beats" in between. Commands are ids and the random rolls come from a seed, so a replay is just the setup, the seed and the list of commands. The presentation reads the beats and animates them afterwards.

That made a headless runner easy to add on top. It drives a battle from a small text plan, from the AI, or both, and prints every beat and log line as text or JSON. A plan looks like this:

**Assets/Game/Application/Battle/Headless/BattlePlan.cs**

```text
seed 7               # the battle's seed
rounds 10            # stop after round 10
then ai              # once a member's steps run out: stop | ai | pass
basilisk: tremor     # a member (blueprint or instance id) uses a skill, rite, item or common action
astaroth#2: jacobs-ladder > cernunnos
*: guard             # whoever acts next
```

Plans can also set up a test before the battle opens (teach a skill, apply a status, move a rank, set HP) without touching the game content, and a step the battle can't take fails the run with an error that says why. A balance mode adds up many seeded runs per side and per skill. I use it to test new skills without clicking through a fight.

## No longer a roguelike

On November 15 I changed the structure of the game. The Godot prototype was a roguelike, with random dungeons, runs that end, and progress carried over between runs. Adytum is now a **traditional dungeon-crawler JRPG**: hand-designed dungeons with their own gimmicks and puzzles, one continuous game, and normal saves. Defeat is a game over that sends you back to your last save. Procedural layouts can still show up, but only in side dungeons that state their own rules.

The battle and character rules didn't change at all, which is a good sign that the split between rules and structure was in the right place. What did change is everything around runs: Godot's run and meta-progression code isn't being rebuilt, and saves now hold the whole game state.

Floors are authored as data, as grid crawlers usually are. A small Floor Editor window paints cells, walls and doors on cell edges, stairs, a start cell and zones, with a live greybox preview in the Scene view. Zones spawn roaming shadows, visible enemies that notice the party and chase it or flee from it, in the spirit of Etrian Odyssey's FOEs. Touching one opens the battle, and if it ambushes you, the enemies open the fight.

![The Undercroft test floor in greybox, with roaming shadows ahead and the minimap in the corner](/blog/adytum-devlog-2-moving-to-unity-7/undercroft-greybox.webp)

The test floor is called the Undercroft. It also has hazard tiles: poison floors and damage floors take a share of the party's max HP per step, never below 1 HP, and they show up on the minimap and on the map. Poison picked up in battle now also drains HP as you walk.

## Living on an alpha

Unity 7's alphas run on CoreCLR, but scripts still compile against **.NET Standard 2.1**, and C# 14 only works if you turn it on per assembly. Each owned assembly gets a `csc.rsp` with `-langversion:14.0`, and tests check that every one of them has it.

.NET Standard 2.1 is missing the attributes behind records, `init` and `required`, and the .NET 6+ argument guards. I didn't want ported code full of `if (x is null) throw ...`, so the guards are polyfilled as **C# 14 static extension members** on the exception types. Call sites look exactly like .NET 10:

**Assets/Game/Core/Polyfills/ArgumentGuards.cs**

```csharp
// UNITY7-NETSTANDARD: delete once Unity targets .NET 10 (docs/architecture.md#unity-7-alpha-workarounds).
#if !NET8_0_OR_GREATER
namespace System;

internal static class ArgumentGuards
{
    extension(ArgumentNullException)
    {
        public static void ThrowIfNull(
            [NotNull] object? argument,
            [CallerArgumentExpression(nameof(argument))] string? paramName = null)
        {
            if (argument is null)
            {
                throw new ArgumentNullException(paramName);
            }
        }
    }
    // ...
}
#endif
```

Every polyfill is behind an `#if` for the .NET version that ships the real type. Without it, the .NET 10 test build fails with CS0436 on the duplicate. It's the same thing I ran into with `IsExternalInit` in [modifiable-property](/blog/modifiable-property-goes-dual-engine). Each workaround is tagged in code (`UNITY7-NETSTANDARD`, `UNITY7-IMPORTER`, and so on) and listed in a table in `docs/architecture.md`, so moving to a newer Unity is a checklist and not an archaeology project.

The other workarounds so far:

- **File-scoped namespaces** on types saved in scenes or assets break the alpha's script importer, so those few types use block namespaces.
- **Painter2D gradients leak** one 64×1 texture per repaint. Anything that repaints with a gradient is drawn as a vertex-colored mesh instead. I reported it with a repro.
- **Localization** tables fail to load on the first Play after the Editor starts. An Editor-only workaround covers it until the fix lands, and that one is reported too.
- Unity 7's lifecycle analyzer wants static fields marked with a Unity attribute that engine-free assemblies can't reference, so Core keeps static state to a minimum.

I tried alpha 16 on November 16 and didn't adopt it because of the localization bug. Alpha 20 still has it but works with the workaround, so the project moved to it on November 19.

## modifiable-property, again

The stat library came along. In October I split it into an engine-free `BrunoCPF.Modifiable.Core` with no dependencies, and the R3-based `ModifiableProperty` in a separate package. Adytum's Core references only `netstandard` and `BrunoCPF.Modifiable.Core`, and a test fails if anything else gets in. Godot's calculation behaviors are now data traits that get folded through it.

## The swap

On November 23 the Unity project replaced the Godot one in the repository. I merged the Godot history in as a second parent, so nothing is lost, and tagged its last state as `godot-final`. The Godot version stays as the reference for anything I haven't rebuilt yet.

Since then most of the work has been content: a first pass at the skill and status catalog, a roster to use them, and a test bed scene with an encounter picker to try them in. Next is turning the test floor into a real first dungeon.
