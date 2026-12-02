# Practice Desk

A CTET Paper I practice website built with Next.js, Tailwind CSS, and Supabase. The library indexes the two supplied Bengali and non-Bengali PDF archives. Papers open for attempts once the question text, scoring rules, translations, and explanations are reviewed.

## Run locally

1. Run `npm ci`.
2. Copy `.env.example` to `.env.local`. Use the Supabase project URL and its **publishable key**. Set `SITE_URL` to `http://localhost:3000` for local development.
3. Apply the SQL files in `supabase/migrations/` in order to the CTET project.
4. [Enable Google sign-in](https://supabase.com/docs/guides/auth/social-login/auth-google) in Supabase. Add the Supabase Google provider callback URL to the Google OAuth client and `http://localhost:3000/auth/callback` to the Supabase redirect allow list. Enter the Google client secret in Supabase, not in this repository.
5. Run `npm run dev` and open `http://localhost:3000`. `npm run check` validates the types and ready editions; `npm run build` builds the website.

The public landing page includes an interactive example. Library, attempt, and dashboard pages require Google sign-in. PostgreSQL rejects late answers; Supabase Cron also finalizes expired exams if the tab is closed. Answer keys and explanations for an active Exam are kept off the client.

## Process the archive

Keep the two PDF folders at the repository root. Raw PDFs and extraction drafts are ignored by Git.

The July 2013 Set A combined editions use the matching Adda247 main booklet alongside the supplied Bengali supplement. To render that main booklet locally, save the PDF linked in its catalog entry as `content-work/external-sources/ctet-jul13-adda-paper1.pdf`. The separately linked Adda247 key is a review reference, not a CBSE key.

```sh
python -m pip install -r scripts/requirements.txt
python scripts/catalog.py --write
python scripts/extract_sources.py
```

The extraction step creates draft question slots, PDF page references, and matched official keys in `content-work/`. Unresolved codes and missing keys remain visibly unresolved. Verify OMR layout, passage ranges, diagrams, option numbering, and CBT printed question numbers against the original pages. Some source pages need OCR or manual transcription. The extracted key is evidence to review, not permission to publish an answer.

For example, `python scripts/render_source.py 2023-01-09-english-i-bengali-ii 2` saves local crops for Q2, including any continuation on the next PDF page. For a scan without a detected page reference, use `--page` and, if needed, `--source`.
Use `python scripts/extract_sources.py --printed-text` to also stage embedded text with page and font information. Check legacy Bengali font output against rendered evidence; extracted glyphs are often not valid Bengali text.

The March 2026 re-exam booklets share questions but have different question and option orders. The importer checks each version against its source PDF and final key before reusing translations and notes. To regenerate those eight editions:

```sh
python scripts/march_2026.py data/editorial/march-2026-core.json --english data/editorial/march-2026-english.json --write
```

The February 7, 2026 editions derive from the reviewed Set S. The importer matches printed questions and option order, verifies passage wording and question links, and compares the resulting scores with each set's final key:

```sh
python scripts/february_2026.py 07 --variant english-i-bengali-ii --write
python scripts/february_2026.py 07 --variant bengali-i --write
```

The February 8 editions derive from the reviewed Set B. `data/editorial/feb2026-08-matches.json` records the manually checked matches where PDF extraction misses an option label or picks up a footer.

```sh
python scripts/february_2026.py 08 --variant english-i-bengali-ii --write
python scripts/february_2026.py 08 --variant bengali-i --write
```

Run `python scripts/february_2026.py 08` without `--write` to stage candidate matches for all sections in `content-work/`.

Place a reviewed edition in `data/papers/<catalog-id>.json`. It can use shared passages and source metadata, like the February 2014 Bengali edition. Use the original printed question numbers. A full paper needs English/Bengali explanations, and its English questions need Bengali translations. A standalone Bengali supplement needs Bengali explanations only. Every explanation identifies why each option fits or does not fit and adds a short topic note. Record the actual model and reasoning effort for independently solved answers; if the effort is unavailable, disclose that.

Run `npm run check` before publishing, then use `npm run --silent content:sql` to generate edition inserts for a migration. Retain the previous question file as `<catalog-id>.<revision>.json` when replacing it so past attempts can still be reviewed. The app uses a content hash as the revision; published scoring rows are never overwritten.
