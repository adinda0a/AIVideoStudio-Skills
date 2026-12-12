# Agent compatibility

The compatibility layer converts a Universal Skill into a format that an AI agent can read.

## Verified in this repository

- Generic `SKILL.md` output.
- Generic instruction Markdown file output.

## Fallback behavior

If an agent has no native Skill system, use `AgentCompatibilityLayer.fallback(skill)`. The result is a plain Markdown instruction file. The caller must tell the agent to read that file.

## Claim limits

- No vendor-specific agent API is claimed to be verified here.
- Agent-specific adapters can be registered with `registerAdapter`, but they must set `verified` honestly.
- A Skill that is readable by an agent is not automatically executable by that agent.
