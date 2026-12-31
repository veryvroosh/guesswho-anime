import { BOARD_SIZE } from "./boardCode.js";

const JIKAN_BASE = "https://api.jikan.moe/v4";
const REQUEST_GAP_MS = 380; // Keep safely under Jikan's 3 requests/sec limit

function delay(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
        }
        const id = setTimeout(resolve, ms);
        signal?.addEventListener(
            "abort",
            () => {
                clearTimeout(id);
                reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true }
        );
    });
}

async function fetchJikanJson(url, { signal, retries = 3 } = {}) {
    for (let attempt = 0; attempt <= retries; attempt++) {
        const res = await fetch(url, { signal });

        if (res.status === 429 && attempt < retries) {
            await delay(1000 * (attempt + 1), signal);
            continue;
        }

        if (!res.ok) {
            throw new Error(`Jikan API error (${res.status})`);
        }

        const json = await res.json();
        if (!Array.isArray(json?.data)) {
            throw new Error("Unexpected response from Jikan API");
        }
        return json.data;
    }

    throw new Error("Jikan API rate limit exceeded. Please try again in a moment.");
}

export function formatCharacterName(rawName) {
    if (!rawName) return "Unknown";
    const parts = rawName.split(", ");
    return parts.length === 2 ? `${parts[1]} ${parts[0]}` : rawName;
}

export function shuffleArray(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

export async function searchAnime(query, { signal } = {}) {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const url = `${JIKAN_BASE}/anime?q=${encodeURIComponent(trimmed)}&order_by=scored_by&sort=desc&limit=15`;
    const data = await fetchJikanJson(url, { signal });

    const sorted = [...data].sort((a, b) => (b.favorites || 0) - (a.favorites || 0));

    return sorted.slice(0, 9).map((item) => ({
        id: String(item.mal_id),
        title: item.title_english || item.title,
        img: item.images?.jpg?.image_url || "",
        year: item.year || null,
    }));
}

export async function fetchBoardCharacters(animeIds, { boardSize = BOARD_SIZE, onProgress, signal } = {}) {
    const perAnimeLists = [];

    for (let i = 0; i < animeIds.length; i++) {
        if (i > 0) {
            await delay(REQUEST_GAP_MS, signal);
        }

        const id = animeIds[i];
        const url = `${JIKAN_BASE}/anime/${encodeURIComponent(id)}/characters`;
        const data = await fetchJikanJson(url, { signal });

        const sorted = [...data]
            .sort((a, b) => (b.favorites || 0) - (a.favorites || 0))
            .map((item) => ({
                id: item.character.mal_id,
                name: formatCharacterName(item.character.name),
                img: item.character.images?.jpg?.image_url || "",
                favorites: item.favorites || 0,
            }));

        perAnimeLists.push(sorted);
        onProgress?.(i + 1, animeIds.length);
    }

    // Distribute slots evenly across animes (e.g., 5 animes -> 5, 5, 5, 5, 4 = 24)
    const count = animeIds.length;
    const baseQuota = Math.floor(boardSize / count);
    const remainder = boardSize % count;

    const picked = [];
    const seenIds = new Set();
    const leftovers = [];

    perAnimeLists.forEach((list, idx) => {
        const quota = baseQuota + (idx < remainder ? 1 : 0);
        let taken = 0;

        for (const char of list) {
            if (seenIds.has(char.id)) continue;
            if (taken < quota) {
                seenIds.add(char.id);
                picked.push(char);
                taken++;
            } else {
                leftovers.push(char);
            }
        }
    });

    // Backfill if any anime had fewer unique characters than its quota
    if (picked.length < boardSize && leftovers.length > 0) {
        leftovers.sort((a, b) => b.favorites - a.favorites);
        for (const char of leftovers) {
            if (picked.length >= boardSize) break;
            if (seenIds.has(char.id)) continue;
            seenIds.add(char.id);
            picked.push(char);
        }
    }

    return shuffleArray(picked);
}
