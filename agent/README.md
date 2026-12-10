# The plan-reading agent

`plan-reader.md` is the instruction given to Claude Code when someone presses **Read the drawings**. The server fills in three placeholders before starting it:

| Placeholder | Filled with |
|---|---|
| `{{STAGES}}`, `{{FLOORS}}` | The project's stages and floor count |
| `{{KEYS}}` | The measured quantities the calculation understands, generated from `TK_DEFS` in the engine |
| `{{HINT}}` | The optional note typed on the Drawings page |

The agent runs with the Read and Glob tools only, inside the project's `pages` folder, and must return a result that matches the schema in `apps/server/src/agent.ts` (`proposalSchema`).

To change how drawings are measured, edit `plan-reader.md`. To add a new measured quantity, add it to `TK_DEFS` in `packages/engine/src/defaults.ts`; it then appears in the prompt, in the Quantities grid and in the review screen. Give it a standard row in `STD_MAT` or `STD_LAB` if it should be priced.

To try the prompt by hand, from a project's `projects/<id>/pages` folder inside the data folder (see [Your data](../README.md#your-data)):

```bash
claude -p "$(cat /path/to/prompt.txt)" --tools Read,Glob --permission-prompts none
```
