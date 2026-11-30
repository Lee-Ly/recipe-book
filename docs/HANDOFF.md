# Recipe Book: handoff (2026-11-30)

Read this first, then `../CLAUDE.md` (all build rules). The product document (PRD) is the Claude Doc
"Recipe Book – PRD": https://claude.ai/artifact/5WedFys6kA5v7px5RWozob

## What it is
A personal recipe book website, used mainly from a phone, Hebrew right-to-left by default (English recipes are the
exception). The owner pastes a link or recipe text, reviews the extracted recipe and saves it.
Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, Supabase storage, Gemini for extraction.

## How the owner works
- Reviews page by page and sends numbered changes. Do exactly those changes.
- Check every change at phone width, then update the PRD and `CLAUDE.md`.
- The Gemini mockup is a layout reference only; the owner's explicit decisions win.
- Styles are shared (`src/components/ui.ts`, `globals.css`), never per page.
- Never ask for passwords or secret keys in chat. The owner edits secret files and host settings personally.

## Where it stands
Built, committed and pushed to `main`:
- Home, recipe, new/edit, categories and tags pages; timers and Awake; per-recipe share links.
- Friends' view-only password (`/access`), password window over the site, `noindex`. It is currently OFF.
- Pan converter (owner's pan list with cm²) and servings converter (2, 4, 6, 8, 10), seasoning rule.
- Better import: pages without recipe data, three Gemini models with a 48 s time limit, a stronger no-AI parser.

Not deployed yet. The Vercel account problem is solved (reported by the owner on 2026-11-30), so deploying is next.

## Next step: deploy on Vercel
1. Vercel: Add New > Project > import the `recipe-book` repository.
2. Under Environment Variables, import `.env.vercel`. That file is only on the owner's computer (git-ignored), so the
   owner does this. Do NOT add the Supabase integration (the database already exists).
3. Deploy. `vercel.json` pins region `fra1`. If Vercel cannot match the commit author to a GitHub account, the owner
   checks that the commit email is verified on GitHub.
4. Test on the phone: log in, import a recipe, add to the home screen.
5. Turn on friends' access on the Friends' Access page and choose a password.
6. The owner saves the site password in a password manager, then deletes `.env.vercel`.

## Open items
- Decide on a domain name (recommended before sharing the link widely).
- Photo resizing: Vercel rejects uploads over about 4.5 MB.
- Check the converter and the automatic unit conversions on more real recipes (Gemini's are estimates).
- Possible page for editing the pan list.
- Review remaining design differences, the login window and the share page; decide on translating English labels.
- Old recipes may have wrong cook times (granola includes preparation time).
- Gemini is sometimes overloaded (HTTP 503); a paid plan is an option if it keeps happening.

## Not in GitHub
`.env.local` and `.env.vercel` (secrets) and `data/` (an old local backup). Recipes and photos are in the owner's
Supabase project. Without Supabase settings the app uses local files, which is fine for testing.
