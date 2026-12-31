# Guess Who? — Anime Edition

An anime-themed **Guess Who** board game built with React, Vite, and the [AniList GraphQL API](https://anilist.gitbook.io/anilist-apiv2-docs/). Pick any combination of anime to generate a 24-character board from their most popular characters, then share the short board code with a friend so both players get the exact same character pool.

**Repository:** https://github.com/veryvroosh/guesswho-anime

## Features

- **Multi-anime board builder**: Search anime via AniList and select up to 24 shows for a single board.
- **Shareable board codes**: Selected MyAnimeList IDs are encoded into a compact base-62 code (e.g. `k-4i6-13n`) with one-click copy and direct play.
- **Interactive Guess Who board**:
  - Click any character card to eliminate or restore them.
  - Automatic secret character assignment with **Hide/Show** and **Reroll** controls.
  - **Shuffle**, **Reset Board**, and live remaining-character counter.
- **Fast & duplicate safe**: Fetches all selected anime characters in a single batched AniList query, deduplicates characters across related series, and distributes all 24 slots evenly even when the number of anime doesn't divide 24.

## How to Play

1. Open **Create Game**, search for anime titles, and add the ones you want.
2. Click **Generate Code**, copy the code, and send it to your friend.
3. Click **Play Board** (and have your friend open **Play With Code** and paste the code).
4. Each player gets a random secret character from the same 24-character board. Take turns asking yes/no questions and click cards to eliminate characters until someone guesses right!

## Run Locally

Requires [Node.js](https://nodejs.org/) (LTS recommended).

```bash
git clone https://github.com/veryvroosh/guesswho-anime.git
cd guesswho-anime
npm install
npm run dev
```

*(On Windows PowerShell, if `npm` scripts are blocked by execution policy, use `npm.cmd install` and `npm.cmd run dev`.)*

Then open the local URL printed by Vite (usually `http://localhost:5173`).

## Scripts

- `npm run dev` — Start the Vite dev server
- `npm run build` — Build for production into `dist/`
- `npm run preview` — Preview the production build
- `npm run lint` — Run ESLint

## Tech Stack

- React 19 + React Router 7
- Vite 7
- [AniList GraphQL API](https://anilist.gitbook.io/anilist-apiv2-docs/)
