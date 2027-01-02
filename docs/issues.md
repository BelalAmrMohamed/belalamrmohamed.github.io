# Project Issues and Follow-up Work

## What is this file
`docs/issues.md` is were I draft my notes/ideas on updated that I'm currently doing, or things I found while testing the pages. These are mostly either fixes or new features ideas. These are drafts that changes constantly, not actual plans that are ready to be implemented. 

Issues in here have to be studies and tested well, then turned into a plan, before actually implementing it.

## Patches

### UI Components Pages (E.G., `/ui-components/ai-agent-rich-input`)
The page is wider than the top bar, which makes some text sometimes appear on the left and right of the top bar, which is weird looking.

### Works Pages
The works pages have many missing features or issues, the works pages are: `/websites`, `/apps-tools`, `/ui-components`, `/graphic-designs`, & `/vidoes.

* Show the slug and category of each project in its showcase.

### Admin Page
* **Top bar**: The "work" dropdown should display the items horizontally similar to the main page's top bar.
* **Select and Reorder Modes**: 
  * Implement select mode instead of showing `project-select` always.
  * Implement reorder mode instead of showing `drag-handle` always.
* **Redesign Project List `#projectList`**: Redesign the project list, give the thumbnail more space.
* **Implement Project Showcase**: Clicking a project should show its showcase, the same showcase used in the different works pages, e.g., `/ui-components`, `/graphic-designs`, etc.
* Redesign the `dashboard-card editor-section` and the edit, some important info are hard.

### Home Page's "Works" Section
* It shows the category of the item, but doesn't show its type (e.g., `UI Component`, `Graphic Design`, etc.).

---

## New Features

### AI Agent: Bring the AI Agent from the basmagi-quiz to here. 

### Portfolio UX & Conversion
* **Surface an availability badge:** [chat.js](api/ai-agent/chat.js#L362) already documents `availability_status` (`open | limited | unavailable`) and `availability_note` in `portfolio_settings`, so displaying a subtle status pill near your hero CTA or Contact section turns that existing data into immediate client-conversion value.
* **Add outcomes & stack to Experience/Case Studies:** Your About section has strong real projects (`Basmagi Quiz`, `Al-Seerah`, `Rofoof Al-Masajid`, `Mr. Amr Mohamed`). Adding concise metrics/impact (users, platforms, stack badges, problem → solution → result) makes them stand out much more on freelance platforms and recruiter scans.

---

### AI Assistant & Upcoming Telegram Bot ([issues.md](docs/issues.md))
* **Include `work_type`, `slug`, `android_url`, and `android_lite_url` in AI context:** [chat.js](api/ai-agent/chat.js#L317-L356) currently omits those fields, so the assistant can't link visitors to internal portfolio detail pages or Android APK downloads.
* **Expose all published projects to `/show_project`:** [ai-agent-bootstrap.js](public/js/ai-agent-bootstrap.js#L29-L39) reads `window.BELAL_PORTFOLIO_PROJECTS`, which [portfolio.js](public/js/portfolio.js#L273) filters to `status === 'featured'` only. So `/show_project` misses non-featured published work even though the server knows about it.
* **Localize AI error messages:** [chat.js](api/ai-agent/chat.js#L151) and [chat.js](api/ai-agent/chat.js#L235) return Arabic-only error strings on an English (`lang="en"`) site; matching the user's message language (like the system prompt instructs) keeps the experience cohesive.
* **Before building the Telegram bot:** Factor `loadPortfolioContext()` and your AI provider/quota helpers out of [chat.js](api/ai-agent/chat.js) into shared server modules so both web chat and the Telegram webhook reuse the same prompt, tools, and rate-limiting.

### Telegram Bot
* This AI model will be connected to a Telegram bot.
* It should have access to the same information, tools, and capabilities as the model used on the main website.
* I have created the Telegram bot:
* Name: Belal Amr (AI)
* Link: t.me/BelalAmrBot
* The `TELEGRAM_BOT_TOKEN` has been correctly configured in `.env.local` as well as in Vercel, and it is accessible across all environments.
* It is designed to function as a full-fledged Telegram chat, supporting the following features:
* Voice messages
* Message replies
* Sending files to the user.
* Chat context (for each chat on its own).
* It is also capable of handling multiple users simultaneously.