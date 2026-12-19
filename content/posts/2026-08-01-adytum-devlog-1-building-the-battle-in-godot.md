---
title: Adytum Devlog #1: Building the Battle in Godot
slug: adytum-devlog-1-building-the-battle-in-godot
publishedAt: 2026-08-01T18:00:00Z
categories: [devlog, gamedev, godot]
summary: Six weeks into Adytum, a first-person dungeon crawler inspired by early Shin Megami Tensei: a plain C# battle core, a weakness-driven turn system, and a first boss fight you can watch.
---

# Adytum Devlog #1: Building the Battle in Godot

I've mentioned a couple of times that I'm working on a JRPG. It now has a name, **Adytum**, and enough of a battle system to show it off a bit, so I'm going to start writing devlogs about it.

Adytum is a first-person dungeon crawler with turn-based battles, very much in the vein of the early Shin Megami Tensei games. You lead a party of demons through dungeon floors, and every enemy is a potential recruit. At the moment the plan is a roguelike structure, with runs that end in death and progress that carries over between them.

It's also a spiritual successor to ideas I've been playing around with for over 15 years, going back to SMT-style experiments in RPG Maker. The difference this time is that I actually plan to ship it. That's still far off, but most of the concepts, story included, are already written down.

I started the project on June 16 in **Godot 4 with C#**. This post covers the first six weeks, which went almost entirely into combat. The repository is private for now, so the snippets below are excerpts.

## Stack

- Godot 4.7 (.NET), C# on .NET 10
- `Adytum.Core`: a plain C# class library with all the game rules
- [`BrunoCPF.Modifiable`](https://github.com/brunocpf/modifiable-property) for stats, HP/MP and buffs, plus R3 for reactive state
- xUnit for the core, gdUnit4 for in-engine tests
- Phantom Camera for battle camera moves

## Rules in plain C#, Godot on top

I wanted the rules testable without opening the editor, so the solution is split in two. `Adytum.Core` holds combatants, stats, skills, status effects, the battle state machine and the AI. `Adytum.GodotClient` references it and does everything you can see or hear.

Saying "Core doesn't depend on Godot" in a document is easy to forget, so the project file enforces it. If any assembly starting with `Godot` resolves into Core, the build fails:

**Core/Adytum.Core.csproj**

```xml
<Target Name="ForbidGodotReferences" AfterTargets="ResolveAssemblyReferences" BeforeTargets="CoreCompile">
  <ItemGroup>
    <_GodotReference Include="@(ReferencePath)" Condition="$([System.String]::new('%(Filename)').StartsWith('Godot'))" />
  </ItemGroup>
  <Error Condition="'@(_GodotReference)' != ''" Code="ADY0001" Text="Adytum.Core must stay engine-agnostic, but it references Godot: ..." />
</Target>
```

The first week was only Core: stats, HP/MP, leveling, resistances, status effects and combatant actions, each with its own tests. HP and MP are `ModifiableProperty` instances behind read-only views, which is why my stat library got a NuGet release and `AsReadOnly()` in the same week.

## Skills are lists of steps

A skill isn't a class with a `Use()` method. It's a list of small steps: validate cost, apply cost, play an animation, deal damage, apply a status, wait, and so on. Flow steps like "for each target", "if this landed, then…" and "pick random targets" compose them. Everything is authored as Godot resources, so a new skill is a `.tres` file.

Here's a trimmed version of a physical skill that hits, shakes the target, and then tries to lower its defense:

**GodotClient/Content/Battle/Skills/rending_talons.tres**

```ini
[sub_resource type="Resource" id="Damage"]
script = ExtResource("damage")
Power = 40.0

[sub_resource type="Resource" id="LowerDefense"]
script = ExtResource("adjust")
Rank = ExtResource("rank")
Delta = -1
BaseApplicationRate = 0.8

[sub_resource type="Resource" id="DamageThenDefenseDown"]
script = ExtResource("follow_up")
When = Array[ExtResource("step")]([SubResource("Damage"), SubResource("Impact"), SubResource("Shake")])
Then = Array[ExtResource("step")]([SubResource("LowerDefense")])
```

Animations and camera moves are steps too, so presentation and rules live in the same list but run through different drivers. Core sees an animation step as "something to wait for", and the Godot side decides what it actually looks like.

## Action Momentum

The turn system is the part I care about most. If you've played SMT III or later, you know Press Turn: your side gets a number of turn icons, hitting a weakness or landing a critical only spends half of one, and missing or getting nulled costs you more. It turns every fight into a puzzle about what the enemy is weak to.

I started with a straight port of that idea and called it the Press Turn gauge. Over these weeks it grew its own rules (half-turn steps, costs per action, guarding, skipping), and this week I renamed it **Action Momentum**. Each action produces one outcome, and the worst result wins:

**Core/CombatantActions/ActionMomentum/ActionMomentumOutcomeResolver.cs**

```csharp
if (contributing.Contains(ActionMomentumOutcomeCategory.RepelledOrAbsorbed))
{
    return ActionMomentumOutcome.RepelledOrAbsorbed;
}

if (contributing.Contains(ActionMomentumOutcomeCategory.DodgedOrNullified))
{
    return ActionMomentumOutcome.DodgedOrNullified;
}

if (contributing.Contains(ActionMomentumOutcomeCategory.CriticalOrWeakness))
{
    return ActionMomentumOutcome.CriticalOrWeakness;
}

return ActionMomentumOutcome.NormalOrResisted;
```

Then the battle state applies it to the gauge:

**Core/Battle/States/CombatantActionExecuteState.cs**

```csharp
switch (outcome)
{
    case ActionMomentumOutcome.RepelledOrAbsorbed:
        env.ActionMomentumGauge.ConsumeAll();
        break;
    case ActionMomentumOutcome.DodgedOrNullified:
        env.ActionMomentumGauge.Consume(2 * cost);
        break;
    case ActionMomentumOutcome.CriticalOrWeakness:
        env.ActionMomentumGauge.ConvertAndConsume(cost);
        break;
    default:
        env.ActionMomentumGauge.Consume(cost);
        break;
}
```

`ConvertAndConsume` is the "hit a weakness" path: it turns full segments into half segments instead of spending them, so a party that knows what it's doing gets extra actions. A repel or absorb ends your turn on the spot. The gauge itself is an R3 `ReactiveProperty<(int Full, int Half)>`, so the HUD updates from a single emission per change instead of seeing full and half update one after the other.

## The battle scene and the UI

The battle scene came together at the end of June: a composition root, enemy and player stages, an animation system where each effect is a scene referenced by UID, and an overlay stage so VFX can be drawn on top of 2D UI cards and still line up with the 3D world.

July was mostly UI. I built a stack navigator for menus, a command menu, party cards with HP/MP bars, a combat log, a help panel, targeting with reticles, damage popups, a turn gauge, a battle start transition, and on July 23 a larger pass on the combat UI and the victory flow. I also made a small icon library for it. Every icon is a 64×64 SVG, drawn in white so the UI can tint it, with physical and magical skills using different frames:

![Adytum's combat icons: battle commands, magical and physical skill icons for each element, and resistance levels](/blog/adytum-devlog-1-building-the-battle-in-godot/combat-icons.webp)

From the top: the command menu (Guard, Items, Party, Skills, Skip, Talk), magical skills, physical skills, and the resistance levels (Absorb, Normal, Null, Repel, Strong, Weak). The resistance icons are colored, but each one also has its own silhouette, so they still read if you can't tell the colors apart.

## A first boss: Pazuzu

To test all of this together I put together a midgame demo fight against Pazuzu, and recorded the whole thing:

<YouTube id="1oLaKvoiqm8" title="Adytum Prototype - Pazuzu Battle" caption="The full Pazuzu fight in the Godot prototype. Everything you see and hear is a placeholder, art and music included. Art: Mazeran." />

It's a battle system showcase more than anything: the art, music and UI will all change. The encounter is just data: a blueprint, an AI script (the combatant AI system landed on July 25), and an override that gives the boss two turn segments per enemy turn.

**GodotClient/Content/Dungeon/Encounters/pazuzu_sighting.tres**

```ini
[sub_resource type="Resource" id="TwoTurnSegments"]
script = ExtResource("numeric_override")
Facet = 7
Value = 2

[sub_resource type="Resource" id="EntryPazuzu"]
script = ExtResource("entry")
Blueprint = ExtResource("blueprint")
AiScript = ExtResource("ai")
Overrides = SubResource("BossOverrides")
```

Building the fight exposed how much was still missing on the presentation side, so the last few days went into effects: healing shaders (a glow core, a glow tube and a billboard flare), a batch of magic and spell sound effects, a battle camera director that focuses on whoever is acting, and status animations for poisoned, shocked, sick and sleeping.

## What's next

This prototype is in Godot, but I'm evaluating Unity for full production. The engine-free core should make that a smaller move than it sounds.

The dungeon side exists as a prototype with a player controller and encounters, but it's far behind the battle. That's the next focus, along with recruiting demons through Talk, which already has a button and no logic behind it yet.
