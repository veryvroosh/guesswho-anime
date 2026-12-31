import { createSeededRng } from "./boardCode.js";
import {
    buildRelevantPool,
    fetchAnimeCharacterPools,
    shuffleArray,
    weightedSampleWithoutReplacement,
} from "./animeApi.js";
import { fetchGameCharacterPools } from "./gameApi.js";

/**
 * Unified seeded board builder for mixed Anime + Video Game boards.
 * - Fetches all selected anime and game character pools in parallel.
 * - Divides boardSize equally across all selected entries (distributing remainder
 *   fairly via the board code's seeded PRNG).
 * - Uses adaptive relevance-weighted sampling for anime and seeded random sampling
 *   for video games so both players get the exact same character pool from one code.
 */
export async function fetchMixedBoardCharacters(entries, { boardSize = 24, seed = 1337, signal } = {}) {
    if (!entries || entries.length === 0) return [];

    const animeIds = entries.filter((e) => e.type === "anime").map((e) => e.id);
    const gameIds = entries.filter((e) => e.type === "game").map((e) => e.id);

    const [animePools, gamePools] = await Promise.all([
        fetchAnimeCharacterPools(animeIds, { signal }),
        fetchGameCharacterPools(gameIds, { signal }),
    ]);

    const rng = createSeededRng(seed);

    const count = entries.length;
    const baseQuota = Math.floor(boardSize / count);
    const remainder = boardSize % count;

    const bonusOrder = shuffleArray(
        entries.map((_, i) => i),
        rng
    );
    const bonusSet = new Set(bonusOrder.slice(0, remainder));

    const picked = [];
    const seenIds = new Set();
    const seenNames = new Set();
    const leftoverPools = [];

    entries.forEach((entry, idx) => {
        const quota = baseQuota + (bonusSet.has(idx) ? 1 : 0);
        const rawList =
            entry.type === "game"
                ? gamePools.get(entry.id) || []
                : animePools.get(entry.id) || [];

        const available = rawList.filter((c) => {
            const normName = c.name.trim().toLowerCase();
            return !seenIds.has(c.id) && !seenNames.has(normName);
        });

        let selected;
        let pool;

        const hasWeightedScores =
            available.length > 1 &&
            available[0].favorites !== available[available.length - 1].favorites;

        if (entry.type === "anime" || hasWeightedScores) {
            pool = buildRelevantPool(available, quota);
            selected = weightedSampleWithoutReplacement(pool, quota, rng);
        } else {
            // Uniform rosters (e.g. Valorant agents, LoL champions, Overwatch heroes)
            pool = available;
            selected = shuffleArray(pool, rng).slice(0, quota);
        }

        for (const char of selected) {
            seenIds.add(char.id);
            seenNames.add(char.name.trim().toLowerCase());
            picked.push(char);
        }

        const selectedSet = new Set(selected.map((c) => c.id));
        for (const char of pool) {
            if (!selectedSet.has(char.id)) {
                leftoverPools.push(char);
            }
        }
    });

    // Backfill if any entry had fewer unique characters than its quota
    if (picked.length < boardSize && leftoverPools.length > 0) {
        const uniqueLeftovers = leftoverPools.filter(
            (c) => !seenIds.has(c.id) && !seenNames.has(c.name.trim().toLowerCase())
        );
        const extra = weightedSampleWithoutReplacement(
            uniqueLeftovers,
            boardSize - picked.length,
            rng
        );
        for (const char of extra) {
            seenIds.add(char.id);
            seenNames.add(char.name.trim().toLowerCase());
            picked.push(char);
        }
    }

    // Shuffle visual grid positions independently per player (exact same character set!)
    return shuffleArray(picked);
}
