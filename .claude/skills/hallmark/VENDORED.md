# Vendored: Hallmark

- Source: https://github.com/nutlope/hallmark, commit 04977e1 (2026-11-11), `skills/hallmark/` only. MIT licence (see `LICENSE`).
- Copied unchanged. Left out: the repo's website (`site/`), eval harness (`eval/`) and screenshots (`docs/`).
- Not used in this project:
  - `scripts/imagegen.mjs` calls Together AI's paid image API and needs `TOGETHER_API_KEY`.
  - `scripts/install-hook.mjs` / `install.mjs` edit `.claude/settings.json`.
  Run neither without the owner's say-so.
- In this project Hallmark is used as an **audit** of the portal (its own `audit` verb): see "Hallmark audit" in the main README.
- The browser linter needs `puppeteer-core` and a Chrome; neither is a project dependency. Install puppeteer-core somewhere
  outside the project and point `HALLMARK_PUPPETEER` at that folder and `CHROME_PATH` at Chrome.
