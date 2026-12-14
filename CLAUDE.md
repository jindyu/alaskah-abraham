# Repository Instructions (`alaskah-abraham`, reboot)

This file is the authoritative guidance for all coding agents working in this repository.

## Project

**Alaskah Abraham** is a narrative 3D adventure about Abraham (Genesis 11–25, enriched with Midrash, Talmud, Jasher and Jubilees traditions). The game is being **rebuilt from scratch** in this repository (fresh history since R18). The previous voxel game lives in the archived repository `jindyu/alaskah-abraham-legacy` (tag `legacy-v1`; local clone `../alaskah-abraham-legacy`); read old code and docs only as a checklist, never copy them in.

- Story frame: Abraham is dying; his grandson Esau travels to Babylon to take Adam's garment from Nimrod. Places on Esau's road open Abraham's memories in chronological order. Prologue: Noah leaving the ark. Epilogue: Isaac's blessing.
- Look: **stylized low-poly 3D on heightmap terrain** (terrain colors painted from a splat texture, faceted shading). No voxels, no block terrain.
- Play: **dioramas with point movement** (R17). Each scene has authored camera shots (`cam_*`); the player taps a point and the character walks there along authored paths (`path_*`), then examines/uses/talks/solves. No free walking.
- Stack: Three.js + TypeScript + Vite + Vitest. Blender (headless scripts) is the stage editor. UI will be HTML/CSS (from stage 2).

## Plan documents (read before working)

| Document | What |
|---|---|
| `docs/reboot/README.md` | Decision log (R1…), open decisions, document map |
| `docs/reboot/01_요구사항.md` … `06_개발_순서.md` | Requirements, story, devices & systems, scene flow, art & tech, development order |
| `docs/reboot/plans/stage<N>.md` | **The approved plan for the current stage. Work only inside it.** Its section "0. 진행 상황" says where work stopped and what comes next. |

Current stage: **1** (`docs/reboot/plans/stage1.md`).

## Setting up a new machine

1. `npm ci`, then `npm run build` (type check + tests + build).
2. Chrome (or `CHROME_PATH`) for QA screenshots: `npm run qa:smoke`, `npm run qa:storyboard`.
3. Python 3 + Pillow (and a Korean font; `KO_FONT` if not found) for `qa:storyboard`.
4. Blender 4.x only to rebuild stages (`BLENDER_PATH` if not at the macOS default). Exported stage data in `public/stages/` is committed, so the game and QA run without Blender.
5. Local-only folders are not in git and are re-made by tools: `docs/reboot/shots/` (`qa:smoke`, `qa:storyboard`, `tools/qa/shots.mjs`), `art/stages/*.blend` (`stage:make`).
6. Optional, for reading old code as a checklist: `git clone https://github.com/jindyu/alaskah-abraham-legacy ../alaskah-abraham-legacy`.

## Process

1. Development goes **one stage at a time**: stage plan (approved by the user) → implementation → verification → result evaluation → next stage plan. Do not start work that belongs to a later stage.
2. When something decided earlier turns out wrong, do not silently change it: record a "reopen" in the decision log and fix the affected parts together.
3. Each stage leaves a report at `docs/reboot/reports/stage<N>.md`. Screenshots, storyboards and other images go to `docs/reboot/shots/stage<N>/` **locally only**: that folder is git-ignored, because every image can be re-made from the stage data and tools (`tools/qa/shots.mjs`). Commit only resources the game or tools need.

## Engineering rules

1. **Zero per-frame allocations**: code that runs every frame never creates arrays, objects or closures. Reuse module-level buffers and `for` loops.
2. **Lazy stages**: only the active stage is in memory; dispose geometry and non-shared materials/textures on stage change.
3. **Stages are data**: terrain = `stage.json` + `height.u16` + `splat.u8` + `mask.u8`, props/markers = `props.glb`, exported from Blender by `tools/blender/export_stage.py`. Code knows marker name prefixes only (`spawn_`, `gate_`, `act_`, `cam_`, `path_`).
4. **Chapters and scenes are data** (YAML, from stage 2). Chapter-specific code is an exception and is measured.
5. **Sources**: every line of dialogue carries `src` (bible / tradition / story) and `cite`; they are shown only in the dialogue log, never as on-screen chips.
6. **`src/` stays importable by Node tools**: relative imports use explicit `.ts` extensions, and only erasable TypeScript syntax is allowed (no enums, namespaces or constructor parameter properties; enforced by `erasableSyntaxOnly`). `tools/` import game code directly so rules live in one place.
7. **Korean is the source language**; use `josa()` for particles (from stage 2).
8. **Verification before completion**: `npm run build` (type check + tests + build) must pass, plus the stage's own checks (`npm run stage:check`, `npm run qa:smoke`, …). Report failures as they are.
9. **No automatic commit / push / deploy.** Only when the user explicitly says so.
