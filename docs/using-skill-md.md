# Using SKILL.md in other AI tools and agents

This guide shows how to use the `SKILL.md` files in this repository outside
AIVideoStudio. The Skill is plain Markdown plus metadata. It works with any
agent that can read a file.

## 1. Use SKILL.md in another AI tool

1. Copy or install the Skill folder, for example `skills/universal-ai-skills/`.
2. Open the `SKILL.md` file.
3. Give the file to the AI, or tell the AI to read the path.
4. Ask the AI to follow the instructions inside.

The YAML frontmatter holds `name` and `description`. Most agent tools read these
two fields. The body holds the instructions. The `skill.json` or `manifest.json`
file holds the metadata, dependencies, permissions, and version.

## 2. Install on an agent that supports Agent Skills

An Agent Skill is a folder with a `SKILL.md` file that starts with YAML
frontmatter (`name` and `description`). To install it:

1. Preview first: `new WorkspaceInstaller().preview(skill, workspace)`.
2. Read the preview: files, conflicts, and method.
3. Install with approval: `installer.install(skill, workspace, { approved: true })`.
4. The default destination is `.skills/<skill-id>/` inside the workspace.

The installer never writes before preview, and it requires `approved: true`.
Without approval it throws `APPROVAL_REQUIRED`.

## 3. Use the Markdown fallback

If the agent has no Skill system, use the compatibility layer:

```ts
import { AgentCompatibilityLayer } from '../../src/universal/index.js';

const layer = new AgentCompatibilityLayer();
const conversion = layer.fallback(skill);
// conversion.files[0].path = "<skill-id>.instructions.md"
```

Write the returned file into the project. Then tell the agent to read that file.
The fallback is a plain instruction file. It does not add native discovery.

## 4. Connect a runtime if needed

A `SKILL.md` is instructions only. This repository does not run it. If a Skill
needs a runtime:

1. Add `runtime` to the manifest, for example `{ "type": "node", "entry": "run.js" }`.
2. The loader records the runtime but does not execute it. `verified` is only
   true when the host actually ran it.
3. The host program must call the runtime. The host must also check permissions
   and ask for approval for sensitive actions.

Do not claim the runtime ran unless the host ran it and you saw the result.

## 5. Test that the agent reads the instruction

1. Give the agent the Skill folder path.
2. Ask it to state the Skill `name`, `version`, and one step from the body.
3. If the answer is wrong or missing, the agent did not read the file.
4. For a fallback, check that the agent can quote a line from the generated
   `*.instructions.md` file.

This is a real check. Do not mark the integration verified without it.

## Reference

- `docs/skill-format.md` — package layout and manifest fields.
- `docs/agent-compatibility.md` — generic adapter and fallback behavior.
- `docs/installation-guide.md` — preview, install, update, uninstall.
- `docs/version-management.md` — semantic versioning and update preview.
