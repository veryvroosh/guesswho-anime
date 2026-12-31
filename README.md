# Guess Who? — Anime & Games Edition

A multiplayer **Guess Who** board generator built with React & Vite. Mix **anime** (AniList + Shikimori official anime portraits) and **video games** (IGDB + built-in official live rosters) into a single board, share one seeded code, and play with a friend on the exact same character pool.

**Repository:** https://github.com/veryvroosh/guesswho-anime

## Features

- **Mix Anime & Video Games**: Dual search bars on `/create` with TickTick-style `Anime` and `Game` tags in your selected list.
- **Board sizes**: Small (`4×4`, 16), Medium (`6×4`, 24), and Large (`8×4`, 32) — auto-fitted to a single PC screen without scrolling.
- **Seeded reproducible codes**: `GW-...` Crockford Base32 codes embed board size, a 16-bit seed, mixed Anime/Game IDs, and a typo checksum so both players get the exact same character pool.
- **Smart character sampling**: Adaptive relative popularity pool + square-root weighted seeded sampling for anime, and seeded roster sampling for video games.
- **Official character portraits**: Uses Shikimori/MAL official anime portraits for anime, official live APIs for **VALORANT**, **League of Legends**, and **Overwatch 2** (zero keys needed), plus **IGDB** for 250,000+ other video games.
- **Interactive Guess Who play**: Start-of-game pick/random secret character prompt, highlighted `★ YOUR PICK` card (auto-hidden when toggled to **Hide**), click-to-eliminate cards, shuffle, and reset flips.

## Run Locally

Requires [Node.js](https://nodejs.org/) (LTS recommended).

```bash
git clone https://github.com/veryvroosh/guesswho-anime.git
cd guesswho-anime
npm install
npm run dev
```

*(On Windows PowerShell, use `npm.cmd install` and `npm.cmd run dev` if script execution policy blocks `npm`.)*

### Optional: Enable All 250,000+ Video Games (IGDB)

**VALORANT**, **League of Legends**, and **Overwatch 2** work immediately with zero setup. To search any video game via IGDB:

1. Create a free app at https://dev.twitch.tv/console/apps (requires a free Twitch account with 2FA).
2. Copy `.env.example` to `.env.local` and paste your `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET`.
3. Restart `npm.cmd run dev`.
