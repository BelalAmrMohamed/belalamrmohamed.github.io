# Belal Amr Mohamed — Portfolio Website

Personal portfolio and CMS for **Belal Amr Mohamed**, full-stack and mobile app developer based in Beni Suef, Egypt.

Live site: [belal-amr.vercel.app](https://belal-amr.vercel.app/)

## Architecture

- **Frontend:** Static HTML, CSS, and vanilla ES modules served from `public/` (deployed on Vercel with `cleanUrls`).
- **Backend & CMS:** Supabase Postgres, Auth, Storage, and RLS policies under `supabase/migrations/` (with rollbacks in `supabase/rollbacks/`).
- **Admin Dashboard:** `/admin` manages projects, media assets, YouTube sync, testimonials, site settings, and AI extra instructions.
- **Serverless API (`api/`):**
  - `POST /api/ai-agent/chat` — portfolio AI assistant backed by published Supabase data and HMAC-hashed daily quotas.
  - `GET /api/youtube/sync` — daily Vercel cron syncing connected YouTube videos.
  - `POST /api/deploy/rebuild` — admin-authenticated Vercel deploy hook trigger.
- **Static Detail Pages & Sitemap:** `scripts/build-item-pages.mjs` generates `public/<category>/<slug>/index.html` for every published work item (with real Open Graph/canonical tags) and regenerates `public/sitemap.xml`.

## Local Development

```bash
npm install
npm run vercel       # full local dev with /api routes (recommended)
npm run dev:static   # static-only preview of public/ on port 8080
```

## Scripts

- `npm run build` — regenerate static work-detail pages and `public/sitemap.xml`.
- `npm test` — run unit tests (`node --test tests/*.test.mjs`).
- `npm run seo:check` — run SEO checks against `BASE_URL` (defaults to production).
- `npm run map` — refresh `PROJECT_STRUCTURE.md`.

## Contact

- Email: belalamrofficial@gmail.com
- GitHub: [@BelalAmrMohamed](https://github.com/BelalAmrMohamed)
- LinkedIn: [linkedin.com/in/belalamrmohamed](https://www.linkedin.com/in/belalamrmohamed/)
