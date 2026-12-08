# Focus Planner

A productivity web application designed to support concentration, time management, and daily task organization. The application combines a customizable Pomodoro timer with a task planner, helping users structure their work sessions and breaks.

## Live Demo

[Try Focus Planner](https://kamillaka.github.io/focus-planner/)

## Features

- Pomodoro-style focus and break timer
- Customizable focus, short break, and long break durations
- Start, pause, reset-current-phase, and hard-reset timer controls
- Automatic transitions between focus and break sessions
- Automatic long breaks after a configurable number of focus sessions
- Focus and break completion dialogs that continue after confirmation or five seconds
- Daily completed focus session tracking
- Add, edit, complete, and delete tasks
- Clear completed tasks
- Audio notification when a timer ends
- Keyboard shortcuts for timer controls
- Automatic light and dark themes based on system preferences
- Persistent tasks, timer state, and preferences
- Responsive layout

## Technologies

- HTML5
- CSS3
- TypeScript
- Vite
- Web Storage API (localStorage)
- Web Audio API
- SVG
- Vitest
- GitHub Actions
- GitHub Pages

## Technical Implementation

The timer uses timestamp-based calculations instead of relying solely on interval-based countdowns. This helps maintain timer accuracy when the browser tab is inactive or the page is reloaded during a session.

The application uses TypeScript to manage timer logic, application state, task management, and dynamic interface updates.

Audio notifications are generated programmatically using the Web Audio API. Application data and user preferences are stored locally without requiring a backend or external database.

## Getting Started

### Prerequisites

- Node.js 22.12 or newer within a supported release
- npm

### Installation

Clone the repository:

```bash
git clone https://github.com/kamillaka/focus-planner.git
cd focus-planner
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open the local URL displayed in the terminal.

### Production Build

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

## Testing

The project uses Vitest for unit testing. Tests cover timer calculations, input validation, and storage parsing.

Run the tests:

```bash
npm test
```

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| Space | Start or pause the timer |
| R | Reset the timer |

Use **Hard reset** to return to the beginning of a focus session and clear today’s completed focus count.

Keyboard shortcuts are disabled while typing in input fields.

## Deployment

The application is hosted on GitHub Pages. GitHub Actions automatically builds and deploys the application when changes are pushed to the main branch.

## Data Storage

Tasks, timer state, and preferences are stored locally in the user's browser using localStorage.

Clearing browser storage will remove the saved data.

## Future Improvements

- Weekly and monthly productivity statistics
- Task categories and priorities
- Custom notification sounds
- Additional theme customization
- Focus session history
- Calendar integration