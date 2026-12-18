# claude-mods

A small collection of Claude Code mods.

## Install

```
/plugin install <mod> --marketplace Arkboi-GG/claude-mods
```

The bars stack above the prompt, so you can install any combination.

## Mods

- **task-progress**: the band above the prompt. While Claude works on a multi-step task it shows one block per step: the running step fills as "In Progress", finished steps turn green "Completed", and a turn that stops with steps still open turns amber "Paused". When Claude is idle it shows two usage bars (5-hour session and 7-day week) with a Compact button. It reads the task list Claude keeps while working, so it appears for multi-step tasks. The Compact button runs `/compact` with instructions to keep the thread (goal, decisions, files, key values, open questions, next steps) so work carries on in the same topic; change them with the `compactInstructions` option. Each bar shows the time left until it resets and fills with the share used; a tick on the bar marks how much of the window has passed, so a fill ahead of the tick means it is being used faster than time passes.
  If you also use the `skins` mod, run `/skin band off` once so its own usage band doesn't show twice.
- **repo-status**: branch, ahead/behind, changed-file count and the open PR's check state (needs `git`; `gh` is optional).
- **stack-health**: status dots for your Docker Compose services and any local ports you list (`web=5173,api=3000`).
- **preflight**: a live pre-commit checklist. After Claude edits files it re-runs your typecheck/lint (auto-detected, or set `checks`) and shows pass/fail with an error count.
- **env-guard**: a green `LOCAL` badge that turns red `PROD` when a tool call matches your production patterns, and toasts when it happens.
- **agent-crabs**: a pixel-art crab for every running subagent, dressed for its role (beret, hard hat, postman cap and more), with the agent's name, what it is working on and a timer. Finished crabs cheer and leave after a few seconds; failed ones turn grey. Name an agent by starting the Agent call's description with `Name: `, e.g. `Olivia: rewrite welcome email`; map names to outfits with the `outfits` option. While an agent runs, a playful stage word (Waking up, Analyzing, Cooking, Wrapping up) follows what its tool calls show it doing; "Wrapping up" is a guess, since an agent reports no progress.

## Company marketplace (cortex share)

`node scripts/publish-to-cortex.mjs` mirrors task-progress and agent-crabs (the two mods for everyone) into `\\192.168.21.201\cortex\e-School Brain\Plugins` as a plain folder marketplace named `cortex`. PCs declare it once in `settings.json` (`extraKnownMarketplaces` with source `directory`, plus `enabledPlugins` entries like `task-progress@cortex`) and load the plugins from the folder in place, so a change published there reaches them at their next session start.

**The bench.** agent-crabs counts how often each named agent is invoked on a PC. task-progress draws the five most used as sleeping crabs, each under a thought cloud of z's, each with its name, in the space between the usage bars and the Compact button. A crab leaves its place while its agent works (its working crab shows in the rows below) and returns when it finishes. The bench hides in a narrow chat.

**Developer mods.** repo-status, stack-health, preflight and env-guard (the second row of the bar, 18-12-2026) are no longer drawn by task-progress and are not in the company marketplace. They stay in this repo to be repurposed or renamed.

**Compact icon.** The Compact button is a single icon (option `compactIcon`, default ⇳) with a note over it on hover.

**Two rows, always.** Row one is the usage bars, the bench and the Compact button. Row two is a slim track that says "No tasks are running at this time" (option `idleMessage`) while nothing runs and fills with the task blocks while Claude works on a task with steps, so the bar never changes height.
