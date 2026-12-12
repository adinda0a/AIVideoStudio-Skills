# Create your own Skill

1. Create a folder for the Skill.
2. Add `skill.json` with the required fields.
3. Add `SKILL.md` with instructions.
4. Validate the package with `UniversalSkillLoader`.
5. Register it in a `UniversalSkillRegistry`.
6. Test discovery, installation, and agent conversion.

Example:

```json
{
  "id": "example.hello",
  "name": "Hello skill",
  "version": "1.0.0",
  "description": "A minimal portable Skill.",
  "instructions": "Say hello and ask what the user wants to do."
}
```

Do not store API keys or secrets in the Skill package.
