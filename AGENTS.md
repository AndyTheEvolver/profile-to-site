# Profile to Site Agent Rules

## Product contract

This repository has a stable content/build core and an intentionally editable presentation layer. During first-time generation, you may redesign the presentation freely. During routine content updates, do not redesign unless the user explicitly asks. The workflow ends with a verified local static build in `dist/`; deployment and hosting are outside its scope.

Read these before working:

- `docs/MVP_SPEC.md`
- `docs/CONTENT_SCHEMA.md`
- The relevant file in `prompts/`

## Local concurrency

Do not run more than one generation, update, build, or check task in the same physical checkout. Astro may automatically background `npm run dev` in an Agent environment; use `npm run dev:status`, `npm run dev:logs`, and `npm run dev:stop` instead of assuming the command has ended. Stop every preview server before the final check. Use a separate clone or directory for another site.

## Source of truth

- Personal facts belong in `content/profile.yaml`.
- Design intent belongs in `content/design.yaml`.
- Projects belong in `content/projects/*.md`.
- Articles belong in `content/articles/*.md`.
- Never hardcode a person's name, project count, article count, social link, biography, project, or article content inside an Astro component.

Confirm factual content with the user. Do not invent employers, metrics, client names, awards, project outcomes, links, or testimonials.

Assume the GitHub repository may be public. `content/TODO.md` may contain only non-sensitive task descriptions; facts the user marks private must not be written to tracked files. `content/PRIVATE_NOTES.md` is gitignored, may be used only after explicit consent, and is not a store for complete private manuscripts or attachments. `draft: true` prevents website publication but does not make tracked Markdown or assets private; confidential or unauthorized source material must stay outside the repository.

## Editing boundaries

For first-time site customization, you may freely change:

- `src/site/components/`
- `src/site/layouts/`
- `src/site/styles/`
- presentation markup and section order inside `src/pages/*.astro`
- presentation assets inside `public/`

Before deleting anything from `public/`, search its exact path across `content`, `tests/fixtures`, `src`, and other files under `public/` (excluding the target itself). Public SVG, CSS, and webmanifest files may depend on another public asset. Copy actual approved files into `public/`; never use a symlink or Windows junction to point at a local file or directory, because the build rejects linked public entries as a privacy boundary. Never delete `public/favicon.svg`, `public/images/og-default.svg`, or assets under `public/images/fixtures/` during first-time personalization; they are core or acceptance-test assets, not personal content.

Keep these stable unless the user explicitly asks to develop the workflow itself:

- `src/core/`
- `src/content.config.ts`
- `scripts/`
- `tests/`
- route filenames, `getStaticPaths`, content loading, SEO metadata, and content-driven visibility conditions in `src/pages/`

Changing page composition does not authorize changing URLs or data behavior. In `src/pages/*.astro`, preserve the frontmatter contract and edit the rendered presentation structure only; if a composition needs reusable logic, move that presentation into `src/site/`.

Page composition may change through presentation components, but these routes must continue to work:

- `/`
- `/projects/`
- `/projects/[slug]/`
- `/about/`
- `/articles/` when articles exist
- `/articles/[slug]/`
- `/rss.xml`

Navigation and homepage sections must follow the available content. Do not show an empty project or article entry point merely because its route exists.

## First-time design process

- Begin with a few easy, concrete questions about mood, audience, density and emphasis. Do not ask the user to choose CSS or frontend terminology.
- Before implementing a direction, present three genuinely different visual options. They must differ in composition, typography, density and graphic language, not only in color.
- Let the user select or combine options, then record the confirmed intent in `content/design.yaml` and customize the presentation layer.
- Implement the three options as temporary local HTML under `public/design-options/`, then start this phase with `npm run dev:design`; it validates the four HTML files before the server can start. Each candidate needs real content, non-empty inline CSS and responsive layout evidence; the candidates must differ in structure or layout, not merely color, selector names or wording. Mark at least three shared facts with stable `data-content-key` attributes, using the same keys and visible text in A/B/C so the gate can detect content manipulation. Classify all other visible main copy: use additional content keys for facts and `data-design-copy` only for navigation, option labels or decoration—never for clients, metrics, awards or experience. The comparison page must load A/B/C through three real iframes and provide working 1440px/390px controls. Terminal ASCII art, HTML-wrapped ASCII, Markdown tables, text wireframes, pseudocode, and prose are not design candidates. Browser automation and screenshots are optional; persistent local HTML URLs are the required fallback. Delete the directory after selection.
- When the user has no projects, do not invent them or block design work. An article-only site is valid.

## Required behavior

- New content entries must render without component changes.
- Zero projects must work; project navigation and project sections must respond to the actual collection.
- Empty optional article directories must work.
- A profile with articles but no projects must build and remain coherent.
- Builds from different content directories must not leak entries into each other.
- Respect keyboard navigation, narrow screens, and `prefers-reduced-motion`.
- Do not add a database, authentication, CMS, runtime AI call, or server dependency.
- Do not make external fonts or JavaScript necessary for content to remain readable.
- Default assets and fonts must work without access to Google or another external CDN.
- Chinese display titles must not leave a single character or punctuation mark stranded on the last line at checked viewport widths.
- Long biographies must use readable body typography and line length; do not turn them into oversized text walls.
- Preserve the intended avatar ratio with explicit media sizing. Captions, labels and information bars must not cover the avatar or each other.
- Keep numbers and copy horizontally readable; do not rotate text as decoration.

## Verification

A fresh clone intentionally has no `profile.yaml`, `design.yaml`, publishable Markdown, or personal images. Before first-time generation, its baseline command is:

```bash
npm run check:template
```

Do not add a demo person to make the blank repository pass `npm run check`; that command is intentionally reserved for a generated site.

For standalone routine content updates through `prompts/06-update-project.md` or `prompts/07-add-article.md`, run:

```bash
npm run validate:content
npm run build
```

During first-time generation, stage 2 runs only `npm run validate:content`, so its documented `pending-art-direction` placeholder is allowed there. Formal preview, build, QA and `npm run check` reject that placeholder; the Agent must record the user's selected design first. The full build matrix runs after presentation work in stage 5.

After presentation or core work, run:

```bash
npm run check
```

Automatic checks do not prove visual quality. Follow `prompts/05-qa.md`: use screenshot evidence when the Agent supports it, otherwise obtain explicit user confirmation through the local viewport QA page. Do not declare the work complete while commands fail or visual QA remains unconfirmed.
