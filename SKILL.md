---
name: universal-ai-skills
description: Universal portable AI Skills system for discovering, understanding, and using reusable skills across AI coding agents and projects.
---

# Universal AI Skills — entry point

This repository ships a portable AI Skill system. Start here, then read the main
Skill before you act.

## Find the main Skill

The full instructions live in:

- `skills/universal-ai-skills/SKILL.md`

Read that file first. It is the canonical instruction set for this system.
The root `SKILL.md` (this file) only points to it, so the two files never
contradict each other.

## What this Skill helps you do

- Discover Skills in `skills/` and `examples/`.
- Read a Skill manifest (`skill.json` or `manifest.json`) and its `SKILL.md`.
- Check a Skill's version, dependencies, and permissions before you use it.
- Install a Skill into a workspace only after the user approves.
- Use a plain Markdown fallback when an agent has no native Skill support.

## Honest limits

- Markdown files are instructions. They do not run TypeScript or Kotlin by themselves.
- The loader validates and reads Skill packages. It does not execute their runtime.
- Do not claim a Skill ran unless the host program actually ran it.
- Do not generate fake media, fake logs, or fake results.

## Documentation

- `docs/universal-skills.md` — system overview and module map.
- `docs/using-skill-md.md` — use `SKILL.md` in other AI tools and agents.
- `docs/skill-format.md` — package layout and manifest fields.
- `docs/agent-compatibility.md` — generic adapter and fallback behavior.
- `docs/installation-guide.md` — preview, install, update, uninstall.
