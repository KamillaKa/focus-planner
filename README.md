# Focus Planner

A small productivity app that combines a Pomodoro timer with a daily task list. It is a static site built with Vite, TypeScript, HTML and CSS, and it keeps your tasks, timer and preferences in `localStorage`.

## Features

- Timestamp-based focus and break timer that stays accurate if a tab is throttled or the page is reloaded mid-session
- Start, pause and reset, with a long break after every four completed focus sessions (the interval is adjustable)
- Daily count of completed focus sessions, reset at local midnight
- Customizable focus, short-break and long-break lengths, with validation
- Add, complete, edit, delete and clear tasks
- Keyboard shortcuts: <kbd>Space</kbd> starts or pauses, <kbd>R</kbd> resets (when you are not typing)
- Calm light and dark themes that follow `prefers-color-scheme`
- Designed to work well from a narrow phone screen up to a desktop

## Run locally

You need Node.js 20 or later.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173/focus-planner/`).

Other scripts:

```bash
npm run test      # unit tests for timer math, validation and storage parsing
npm run build     # typecheck and production build
npm run preview   # serve the production build locally
```

The preview server also uses the `/focus-planner/` base path.

## GitHub Pages

The project is set up for GitHub Pages at `/focus-planner/`. After Pages is enabled (Settings → Pages → Source: GitHub Actions), pushes to `main` build the site and deploy it.

This repository is private. GitHub Pages for private repositories requires a paid GitHub plan. The repository visibility is left unchanged.

A ready-to-use workflow is in `docs/deploy-workflow.yml`. It could not be added under `.github/workflows/` from this environment, because the GitHub token lacks the `workflow` scope. To enable Pages later, copy that file to `.github/workflows/deploy.yml` (or paste it in the Actions tab), then set Settings → Pages → Source to GitHub Actions.
