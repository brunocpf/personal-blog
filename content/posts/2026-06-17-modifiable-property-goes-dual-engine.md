---
title: Modifiable Property Goes Dual-Engine: Unity and Godot from One Source
slug: modifiable-property-goes-dual-engine
publishedAt: 2026-06-17T18:00:00Z
categories: [csharp, unity, godot, gamedev, projects]
summary: My reactive stat library now ships to Unity through UPM and to Godot/.NET through NuGet from the same files, with tag-driven releases and real read-only views.
---

# Modifiable Property Goes Dual-Engine: Unity and Godot from One Source

Back in December I wrote about [Reactive Modifiable Properties in C#](https://bruno-fernandes.dev/blog/reactive-modifiable-properties-in-c), a small R3-based library for RPG stats: deltas, filters, bounds and modifiers stacked into one reactive pipeline. At the time I described it as a Unity 2021+ package installed through UPM, and that was the whole story.

This week I started a new JRPG prototype in **Godot 4 with .NET**, and the first thing I wanted in it was this library. Copying the source over would have meant two copies drifting apart, so instead I restructured the repo so the same files build for both engines. A few things from the original post are no longer accurate, so this is the update.

[Repository](https://github.com/brunocpf/modifiable-property)

## What changed since the first post

- **The UPM package moved into a `unity/` subfolder.** The old Git URL no longer works; it now needs `?path=unity`.
- **There's a NuGet package**, [`BrunoCPF.Modifiable`](https://www.nuget.org/packages/BrunoCPF.Modifiable), targeting `netstandard2.1`. Godot 4 (.NET) and any modern .NET app can use it.
- **`ProcessedDeltas` and `Modifiers` are R3 `Observable<T>`** instead of `System.IObservable<T>`, so you get R3 operators and `Subscribe(Action)` directly.
- **The `Tests~` folder is gone.** Unity never compiled it anyway. It's been replaced by an NUnit suite that runs with plain `dotnet test`.
- **`IReadOnlyModifiableProperty` is now actually read-only** through `AsReadOnly()`. More on that below, because the original post oversold it.

## Stack

- One source tree under `unity/Runtime`, with no `UnityEngine` or `Godot` references
- Unity: UPM package with an `.asmdef`
- Godot / .NET: SDK-style class library targeting `netstandard2.1`, published to NuGet.org
- R3 (Cysharp) for observables
- NUnit tests, GitHub Actions for CI and publishing

## One source, two builds

The library never touched engine APIs to begin with, so the problem was only packaging. Unity wants a folder with a `package.json` and an `.asmdef`. Everything else wants a `.csproj`. I didn't want to pick one and generate the other, so the SDK project just doesn't own any source files. It compiles the Unity package's runtime folder:

**src/BrunoCPF.Modifiable/BrunoCPF.Modifiable.csproj**

```xml
<PropertyGroup>
  <TargetFramework>netstandard2.1</TargetFramework>
  <LangVersion>latest</LangVersion>
  <Nullable>enable</Nullable>
  <!-- Source lives under unity/Runtime, not next to this project. -->
  <EnableDefaultCompileItems>false</EnableDefaultCompileItems>
  <GenerateDocumentationFile>true</GenerateDocumentationFile>
</PropertyGroup>

<ItemGroup>
  <Compile Include="../../unity/Runtime/**/*.cs" />
</ItemGroup>

<ItemGroup>
  <PackageReference Include="R3" Version="1.*" />
</ItemGroup>
```

Unity ignores the `.csproj`, and `dotnet` ignores the `.asmdef`. I edit the code in one place and both engines build it. The rule that keeps it working is simple: nothing engine-specific goes into `unity/Runtime`. If engine glue is ever needed, it goes into a separate overlay.

Installing in Unity now looks like this:

```
https://github.com/brunocpf/modifiable-property.git?path=unity
```

and in Godot or any .NET project:

```bash
dotnet add package BrunoCPF.Modifiable
```

In Unity you still need R3 itself (through NuGetForUnity) plus `R3.Unity`. Outside Unity, R3 comes in transitively, and you should not reference `R3.Unity`.

One small catch was the `IsExternalInit` polyfill. The library uses records and `init`, which need that type on `netstandard2.1`. If the code is ever compiled for net5.0 or later, the BCL already has it and you get a duplicate-definition clash, so it's guarded now:

**unity/Runtime/IsExternalInit.cs**

```csharp
#if !NET5_0_OR_GREATER
namespace System.Runtime.CompilerServices
{
    internal static class IsExternalInit { }
}
#endif
```

## Tests without an engine

The old `Tests~` folder was a Unity-only idea that never really ran. Now there's a `tests/` project with NUnit, and because the code is engine-free, those tests check the exact code that both Unity and Godot consume. `dotnet test BrunoCPF.Modifiable.slnx` runs on a laptop or in CI without either engine installed.

## Releases from a tag, with no API key

I wanted releasing to be boring: push a tag, get a package. The publish workflow runs on `v*` tags, takes the version from the tag name, runs the tests as a gate, packs and pushes.

The part I liked is that it uses **NuGet Trusted Publishing**. There's no long-lived NuGet API key stored in the repo secrets. GitHub mints an OIDC token for the workflow, and the `NuGet/login` action exchanges it for a short-lived key right before the push:

**.github/workflows/publish.yml**

```yaml
on:
  push:
    tags: [ 'v*' ]

jobs:
  publish:
    runs-on: ubuntu-latest
    permissions:
      id-token: write   # mint the GitHub OIDC token that Trusted Publishing exchanges
      contents: read
    steps:
      # ...
      - name: Derive version from tag
        run: echo "VERSION=${GITHUB_REF_NAME#v}" >> "$GITHUB_ENV"

      - name: Test (gate the release)
        run: dotnet test BrunoCPF.Modifiable.slnx -c Release

      - name: Pack
        run: >
          dotnet pack src/BrunoCPF.Modifiable/BrunoCPF.Modifiable.csproj
          -c Release -p:Version=$VERSION -o out

      - name: NuGet login (OIDC)
        uses: NuGet/login@v1
        id: login
        with:
          user: ${{ secrets.NUGET_USER }}

      - name: Push to NuGet.org
        run: >
          dotnet nuget push "out/*.nupkg"
          --source https://api.nuget.org/v3/index.json
          --api-key "${{ steps.login.outputs.NUGET_API_KEY }}"
          --skip-duplicate
```

The one-time setup is a policy on nuget.org that trusts this repository and this workflow file. The only secret left is the nuget.org profile name, which isn't sensitive. I tested it with `v0.2.0-rc.1` first and then cut `v0.2.0`.

## AsReadOnly: fixing what I claimed in December

In the first post I said I could hand out `IReadOnlyModifiableProperty<T>` references to UI or AI systems "without exposing mutation methods". That was only true by convention. `ModifiableProperty` implements the interface, so anyone holding the interface could cast it back and mutate it.

0.3.0 adds `AsReadOnly()`, which returns a private wrapper that forwards reads and the value stream, and has nothing to cast back to:

**unity/Runtime/Common/Properties/ModifiableProperty.cs**

```csharp
public IReadOnlyModifiableProperty<TValue, TContext> AsReadOnly() => new ReadOnlyView(this);

private sealed class ReadOnlyView : IReadOnlyModifiableProperty<TValue, TContext>
{
    private readonly ModifiableProperty<TValue, TContext> _source;

    public ReadOnlyView(ModifiableProperty<TValue, TContext> source) => _source = source;

    public TValue CurrentValue => _source.CurrentValue;
    public ReadOnlyReactiveProperty<TValue> Base => _source.Base;
    public Observable<ValueDelta<TValue, TContext>> ProcessedDeltas => _source.ProcessedDeltas;
    public IDisposable Subscribe(IObserver<TValue> observer) => _source.Subscribe(observer);
}
```

It's the same idea as R3's `ReadOnlyReactiveProperty<T>`. The new prototype was the first real consumer: its HP/MP system keeps the writable properties private and exposes only the views, and its tests assert the downcast fails.

```csharp
Hp = _hp.AsReadOnly();
MaxHp = _maxHp.AsReadOnly();
Mp = _mp.AsReadOnly();
MaxMp = _maxMp.AsReadOnly();
```

## Teardown shouldn't throw

That same HP/MP code also found a bug. The disposable handles from `PushFilter` and `PushModifier` are supposed to be the nice way to remove effects, but disposing one after the property itself had been disposed called `RemoveFilter` on a disposed object and threw `ObjectDisposedException`. With dependency-injection scopes, the order in which things get torn down isn't something you can always control.

In 0.3.1, removal is treated as cleanup: `RemoveModifier`, `RemoveFilter`, `ClearFilters` and the handles are no-ops after `Dispose()`, and `Dispose()` itself can be called more than once. Adding deltas or effects to a disposed property still throws, because that's still a real mistake.

## What's next

The roadmap from the first post is still open: a Unity sample scene and a visual debugger for the pipeline. For now the library has a second engine, a test suite I can actually run, and releases that take one `git push --tags`. Since my game is now consuming it from NuGet, expect it to keep getting small fixes as the game needs them.
