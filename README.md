# Guess Who? — Anime Edition

An anime-themed **Guess Who** board game built with React, Vite, [AniList GraphQL API](https://anilist.gitbook.io/anilist-apiv2-docs/), and [Shikimori](https://shikimori.one/) official anime portraits. Pick any combination of anime and board size, generate a seeded shareable code, and play with a friend on the exact same character pool.

**Repository:** https://github.com/veryvroosh/guesswho-anime

## Features

- **Board sizes**: Small (`4×4`, 16), Medium (`6×4`, 24), and Large (`8×4`, 32) — always fits on a single PC screen without scrolling.
- **Game-style seeded codes**: Encodes board size, a random seed, selected anime IDs, and a typo checksum into grouped codes like `GW-4K9M-X7P2-R8Q3`.
- **Smart character sampling**: Uses an adaptive relative popularity pool + square-root weighted seeded sampling so boards stay recognizable without repeating the exact same top characters every game (works for both mega-popular and niche anime).
- **Official anime portraits**: Pairs AniList popularity/role metadata with Shikimori/MAL official anime character portraits instead of manga panels.
- **Interactive Guess Who play**:
  - Choose your secret character manually from the board or randomly when a game starts.
  - Highlights your chosen character card on the board (automatically hides the highlight when you toggle **Hide**).
  - Click cards to eliminate/restore, shuffle layout, reset flips, and track remaining count.

## How to Play

1. Open **Create Game**, pick a board size (**Small / Medium / Large**), search anime, and add the ones you want.
2. Click **Generate Code**, copy the `GW-...` code, and send it to your friend.
3. Both players open the board with the same code, pick (or randomize) their secret character, and click cards to eliminate characters until someone guesses right.

## Run Locally

Requires [Node.js](https://nodejs.org/) (LTS recommended).

```bash
git clone https://github.com/veryvroosh/guesswho-anime.git
cd guesswho-anime
npm install
npm run dev
```

*(On Windows PowerShell, use `npm.cmd install` and `npm.cmd run dev` if script execution policy blocks `npm`.)*

## Scripts

- `npm run dev` — Start the Vite dev server
- `npm run build` — Build for production into `dist/`
- `npm run preview` — Preview the production build
- `npm run lint` — Run ESLint
