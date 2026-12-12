# AIVideoStudio universal Skill example

This example shows AIVideoStudio as a consumer of the Universal Skills system.

Load the Skill package:

```ts
import { UniversalSkillLoader, UniversalSkillRegistry } from '../../src/universal/index.js';

const loader = new UniversalSkillLoader();
const loaded = await loader.loadRepository('./skills');
const registry = new UniversalSkillRegistry();
for (const manifest of loaded.loaded) {
  // Re-load the package to get the full UniversalSkill object when needed.
}
```

The Skill only provides AI instructions and metadata. It does not execute AIVideoStudio runtime code.
