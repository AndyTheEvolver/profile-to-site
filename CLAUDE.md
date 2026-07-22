# Claude Code instructions

Treat [`AGENTS.md`](AGENTS.md) as the authoritative repository rules and read it completely before changing this project.

For a new personal website, begin with `prompts/00-start.md`. For an existing generated site, use the specific maintenance prompt in `prompts/` and preserve the distinction between the stable content core and the editable presentation layer.

Use the user's verified facts as the source of truth. During the initial design pass you may freely rewrite `src/site/`, but every result must still pass `npm run check`.
