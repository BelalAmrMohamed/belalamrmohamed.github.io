<p align="center">
  <a href="https://belal-amr.vercel.app/">
    <img src="public/images/thumbnail.jpg" alt="Belal Amr — Software Developer" width="100%">
  </a>
</p>

<h1 align="center">Belal Amr Mohamed</h1>

<p align="center">
  Full-stack web and mobile app developer from Beni Suef, Egypt, and Artificial Intelligence student at Minya National University.
  <br>
  I build digital products from the interface and database to AI integrations and deployment.
</p>

<p align="center">
  <a href="README.md">العربية</a> · English
</p>

<p align="center">
  <a href="https://belal-amr.vercel.app/"><img src="https://img.shields.io/website?url=https%3A%2F%2Fbelal-amr.vercel.app%2F&label=LIVE%20DEMO&style=for-the-badge" alt="Live demo"></a>
  <a href="mailto:belalamrofficial@gmail.com"><img src="https://img.shields.io/badge/Contact%20me-Say%20hello-EA4335?style=for-the-badge&logo=gmail&logoColor=white" alt="Contact me by email"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-8.3.4-181717?style=for-the-badge&logo=github" alt="Project version 8.3.4">
  <a href="LICENSE.txt"><img src="https://img.shields.io/badge/license-Custom%20terms-59636e?style=for-the-badge" alt="License terms"></a>
  <img src="https://img.shields.io/github/stars/BelalAmrMohamed/belalamrmohamed.github.io?style=for-the-badge&logo=github" alt="GitHub stars">
  <img src="https://img.shields.io/github/last-commit/BelalAmrMohamed/belalamrmohamed.github.io/main?style=for-the-badge&logo=github" alt="Last commit">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white" alt="HTML5">
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white" alt="CSS3">
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript">
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase">
  <img src="https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel">
</p>

## About this project

More than a résumé, this is a bilingual portfolio, a custom content management system, and an installable web experience for showcasing websites, apps, UI components, and AI-powered projects. It helps potential clients understand what I can deliver while giving recruiters and developers a practical look at how I build and ship products.

## Highlights

- **Portfolio AI assistant:** A chat experience grounded in published portfolio content, served through a backend API with daily usage limits.
- **MCP integration:** A public read-only server for AI clients to explore work and components, plus an authenticated admin server for management tasks.
- **Custom CMS:** Manage projects, media, UI components, testimonials, site settings, and assistant instructions.
- **Arabic and English:** Localized interface with right-to-left layout support.
- **PWA experience:** Installable web app with an app manifest and service worker for a more resilient offline experience.
- **Search-friendly pages:** Generated pages for published work, Open Graph and canonical metadata, structured data, and a sitemap.
- **Automated updates:** Scheduled YouTube sync and regenerated work pages after publishing.
- **Browsable showcase:** Websites, apps, tools, visual design, UI components, and videos.

## Architecture

```mermaid
flowchart LR
    V["Visitors"] --> W["Static portfolio<br/>HTML · CSS · JavaScript"]
    A["Administrator"] --> W
    M["MCP clients"] --> API["Vercel functions<br/>AI · MCP · sync · deploy"]
    W --> API
    W --> DB["Supabase<br/>Postgres · Auth · Storage"]
    API --> DB
    API --> AI["AI providers"]
    CRON["Vercel Cron"] --> API
    API --> P["Generated work pages and sitemap"]
```

## Featured projects

<table>
  <tr>
    <td width="50%" valign="top">
      <h3><a href="https://basmagi-quiz.vercel.app/">Basmagi Quiz</a></h3>
      An educational platform for interactive quizzes and lessons, with sign-in, admin dashboards, Gemini, and an MCP server that helps draft quizzes for human review.
    </td>
    <td width="50%" valign="top">
      <h3><a href="https://al-seerah.vercel.app/">Al-Seerah</a></h3>
      A story-led learning experience covering 30 stations from the Prophet's life, available on the web and Android.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3><a href="https://rofoof-almasajid.vercel.app/">Rofoof Al-Masajid</a></h3>
      A community catalog of books in mosque libraries across Egypt.
    </td>
    <td width="50%" valign="top">
      <h3><a href="https://mr-amr-mohamed.vercel.app/">Mr. Amr Mohamed</a></h3>
      A website for an English teacher, with an AI assistant and a content-management dashboard.
    </td>
  </tr>
</table>

## Live screenshots

<p align="center">
  <a href="public/screenshots/readme-ar.png"><img src="public/screenshots/readme-ar.png" alt="Portfolio homepage in Arabic" width="49%"></a>
  <a href="public/screenshots/readme-en.png"><img src="public/screenshots/readme-en.png" alt="Portfolio homepage in English" width="49%"></a>
</p>

## Run locally

The API routes require the Vercel CLI and the environment variables needed by the backend services.

```bash
npm install
npm run vercel       # website and API routes through Vercel CLI
npm run dev:static   # static frontend preview only
```

## Project commands

| Command | Description |
| --- | --- |
| `npm run build` | Generate work detail pages and the sitemap. |
| `npm test` | Run the Node.js test suite. |
| `npm run seo:check` | Run SEO checks; set `BASE_URL` to choose the target site. |
| `npm run map` | Refresh the project structure map. |

## Contact

- **Email:** [belalamrofficial@gmail.com](mailto:belalamrofficial@gmail.com)
- **LinkedIn:** [linkedin.com/in/belalamrmohamed](https://www.linkedin.com/in/belalamrmohamed/)
- **GitHub:** [@BelalAmrMohamed](https://github.com/BelalAmrMohamed)
- **Mostaql:** [My Mostaql profile](https://mostaql.com/u/BelalAmrMohamed/portfolio)
- **Upwork:** [My Upwork profile](https://www.upwork.com/freelancers/~0169eeff3e0d6045d8)
- **Telegram:** [@BelalAmrMohamed](https://t.me/BelalAmrMohamed)
- **WhatsApp:** [Message me on WhatsApp](https://wa.me/201118482193)

<p align="center">
  <a href="https://belal-amr.vercel.app/">Explore the live portfolio</a> ·
  <a href="mailto:belalamrofficial@gmail.com">Have a project or opportunity? Get in touch</a>
</p>
