# Generic data pipeline Skill example

This example is a data tool, not a video tool. It shows that a Universal Skill
is portable: the same package layout works in any project.

The `data.csv.profile` Skill is metadata plus Markdown instructions. It imports
no AIVideoStudio module and needs no video runtime.

Load it with the real modules:

```ts
import { UniversalSkillLoader, UniversalSkillRegistry } from '../../../src/universal/index.js';

const loader = new UniversalSkillLoader();
const loaded = await loader.loadRepository('./skills');
const registry = new UniversalSkillRegistry();
```

The loader validates the package. It does not execute the Skill.
