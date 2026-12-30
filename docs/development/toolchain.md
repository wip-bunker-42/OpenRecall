# Toolchain

CI uses Rust 1.101.0 (edition 2024), Node 26.15.1 and pnpm 12.31.0. Use
the checked-in lockfiles and install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
for your platform. The Windows target uses MSVC x64 and WebView2.
Release users do not need a separate Rust, Node or database installation.

## Frontend and automation

React 19.3.1 runs with Vite 8.4.6. Noto Sans Arabic is bundled locally.
Node type declarations follow Node 26. Keep TypeScript 6.0.3 while
typescript-eslint 8.79.0 requires TypeScript below 6.1.

WebdriverIO 10 uses the Tauri 2.0.0 test plugins. Its Cheerio selector engine
still expects the node predicates that moved from domutils to domhandler.
The private adapter in tests/domutils re-exports those predicates alongside
domutils 4 for dependencies requesting domutils 3. Remove the override once
the selector test in tests/maintenance/desktop_dependencies.test.mjs passes
with the upstream dependency alone.

## Native libraries

SQLite is bundled through rusqlite 0.44. FSRS is pinned to the published
7.0.0 crate. The application and FSRS both use Rand 0.10.
The weekly workflow tests newer stable FSRS versions in an isolated copy.
Changing the engine requires a reviewed update and scheduling and optimizer tests.

Spelling extraction policy 1 uses unicode-segmentation 1.14.0 for word
boundaries, unicode-script 0.5.9 for script properties and linkify 0.12.0
for local URL and email detection. Extraction uses no dictionary, language
model or network lookup. Check dependency and policy changes against the
frozen spelling_extract corpus before changing persisted provenance semantics.

## Packaging

Tauri uses JavaScript API 2.13.0, CLI and native runtime 2.13.1 and
tauri-build 2.8.1. The updater plugin 2.14.1 enforces signed versions.
The opener plugin 2.7.3 reveals only exports recorded by native state.
Restart uses the core AppHandle API. The desktop library emits an rlib.

CI builds Windows x64 NSIS installers and Linux x64 AppImage and Debian
packages. Windows builds retain the static Visual C++ runtime. The offline
installer embeds WebView2. Build jobs pin GitHub actions by commit.
Release compilation receives no signing credential. A separate Tauri bundle
step signs the already-built binary.
