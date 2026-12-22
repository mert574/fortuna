# Agent instructions

## Replies

- Keep replies short. Lead with the result. No recaps, no step-by-step narration.
- Mention a caveat only when it changes what the user should do next.

## Code

The rules in [CONTRIBUTING.md](CONTRIBUTING.md) apply to every change. Read it before writing code.

- Readability comes before fewer lines.
- Keep comments to a minimum. Make the code clearer before adding one.
- No nested ternaries.
- No inline type definitions. Put types in a `types.ts` file.

Run `pnpm check` before finishing.

## Commits

- Commit once per phase or feature, not per step. Do not commit unless asked.

## Design

- Roulette is drawn as a straight strip of pockets, not a circular wheel.
