# The agents

This folder holds the instructions for the two agents. Both are Claude Code run headless by the server.

## The plan-reading agent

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

## The assistant

`assistant.md` is the system prompt of the chat assistant (the ✦ Assistant panel). The server fills `{{DOCUMENT}}`, `{{MODE}}`, `{{SKILLS}}`, `{{ATTACHMENTS}}` and `{{DRAWINGS}}`. The assistant changes documents only through the tools in `packages/engine/src/assistant.ts`, served over MCP.

The prompt's *Scope and rules* section is the assistant's guardrail: it keeps the assistant to this estimate, treats files as data rather than instructions, and keeps it from presenting structural sizes as a design. The code enforces the rest (tool list, bounds, limits): see "Guardrails" in [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md#4-the-assistant). Keep a skill inside those rules: it may add steps, not lift limits.

`skills/` holds one playbook per kind of job. Each file starts with front matter:

```markdown
---
name: parapet-wall
command: parapet
targets: worksheet, building
description: One line shown in the command menu and to the agent.
hint: an example of what to type after the command
readonly: false
---
The playbook: steps, rules of thumb, which tools and quantity keys to use.
```

The command appears in the panel's menu as `/parapet`. Using it puts the playbook in the message; the agent can also read any skill with the `read_skill` tool when a request matches. `readonly: true` gives the agent only the reading tools.

