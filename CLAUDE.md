## gstack (recommended)

This project uses [gstack](https://github.com/garrytan/gstack) for AI-assisted workflows.
Install it for the best experience:

```bash
git clone --depth 1 https://github.com/garrytan/gstack.git ~/.claude/skills/gstack
cd ~/.claude/skills/gstack && ./setup --team
```

Default install includes the Core-10 skills (such as /review, /qa, and /gstack-ship); your AI coding tool lists installed skills automatically.
If the optional browser pack is installed (`./setup --pack browser`), use /browse for web browsing (Aside first, the bundled gstack browser as fallback). Use ~/.claude/skills/gstack/... for gstack file paths.

## Superpowers skills (in this repo)

`.claude/skills/` holds the skills from [Superpowers](https://github.com/obra/superpowers)
(v7.0.2, MIT, © Jesse Vincent; licence in `.claude/SUPERPOWERS-LICENSE`). Claude Code
loads them for anyone working in this repo, with nothing to install.

- At the start of a task, read `.claude/skills/using-superpowers/SKILL.md` and use the
  skill that fits: `brainstorming` before building something new, `writing-plans` /
  `executing-plans` for multi-step work, `systematic-debugging` for bugs,
  `test-driven-development` for code changes, `verification-before-completion` before
  calling work done, `requesting-code-review` / `receiving-code-review` for reviews.
- The skills refer to each other as `superpowers:<name>`; here that is the project
  skill `<name>` in `.claude/skills/<name>/`.
- The plugin's SessionStart hook is not installed; this section replaces it.
- In this project, tests run from `web/` with `npm test`; the app is in `web/`.

## Design DNA (in this repo)

`.claude/skills/design-dna/` is the [design-dna](https://github.com/zanwei/design-dna) skill (MIT). The
portal's own profile is `web/design/rgs-design-dna.json`. Before building or restyling a screen, read it and
follow its tokens and style; if you change a colour token, update the profile in the same change
(`web/tests/design-dna.test.ts` enforces it). Here, "Generate" means React components in `web/`, using the
npm packages already installed (GSAP, the React Bits components); ignore the guide's default of a standalone
HTML file with CDN scripts.

## Hallmark (in this repo)

`.claude/skills/hallmark/` is [Hallmark](https://github.com/nutlope/hallmark) (MIT). Use its `audit` verb to
check a screen before calling UI work done; fix at polish depth and keep the design DNA's tokens. The last
audit and its waivers are in `web/design/hallmark-audit.md`. Do not run its `imagegen.mjs` (paid API) or its
hook installers without the owner's say-so.
