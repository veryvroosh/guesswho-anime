import { createSeededRng } from "./boardCode.js";
import {
    buildRelevantPool,
    fetchAnimeCharacterPools,
    shuffleArray,
    weightedSampleWithoutReplacement,
} from "./animeApi.js";
import { fetchGameCharacterPools } from "./gameApi.js";
import { fetchTvCharacterPools } from "./tvApi.js";

/**
 * Unified seeded board builder for mixed Anime + Video Game boards.
 * - Fetches all selected anime and game character pools in parallel.
 * - Divides boardSize equally across all selected entries (distributing remainder
 *   fairly via the board code's seeded PRNG).
 * - Uses adaptive relevance-weighted sampling for anime and seeded random sampling
 *   for video games so both players get the exact same character pool from one code.
 */
function buildWikiRelevantPool(characters, quota) {
    if (characters.length === 0) return [];
    const topLen = Math.max(1, characters[0]?.favorites || 1);
    const minPool = Math.min(characters.length, Math.max(quota + 4, 12));
    const maxPool = Math.min(characters.length, Math.max(quota * 2, 22));

    const pool = [];
    for (let i = 0; i < characters.length && pool.length < maxPool; i++) {
        const char = characters[i];
        if (i < minPool || char.favorites >= topLen * 0.25) {
            pool.push(char);
        }
    }
    return pool;
}

function sampleWikiWeighted(pool, count, rng) {
    if (count <= 0 || pool.length === 0) return [];
    if (pool.length <= count) return [...pool];

    const remaining = pool.map((char) => ({
        char,
        // Stronger popularity weighting for wiki article lengths so main characters dominate
        weight: Math.pow(Math.max(char.favorites, 1), 1.25),
    }));

    const chosen = [];
    for (let k = 0; k < count && remaining.length > 0; k++) {
        let totalWeight = 0;
        for (const entry of remaining) totalWeight += entry.weight;

        let target = rng() * totalWeight;
        let pickIdx = remaining.length - 1;
        for (let i = 0; i < remaining.length; i++) {
            target -= remaining[i].weight;
            if (target <= 0) {
                pickIdx = i;
                break;
            }
        }
        chosen.push(remaining[pickIdx].char);
        remaining.splice(pickIdx, 1);
    }
    return chosen;
}

export async function fetchAllCharacterPools(entries, { allCharacters = false, signal } = {}) {
    if (!entries || entries.length === 0) {
        return { animePools: new Map(), gamePools: new Map(), tvPools: new Map() };
    }
    const animeIds = entries.filter((e) => e.type === "anime").map((e) => e.id);
    const gameIds = entries.filter((e) => e.type === "game").map((e) => e.id);
    const tvIds = entries
        .filter((e) => e.type === "cartoon" || e.type === "show")
        .map((e) => e.id);

    const [animePools, gamePools, tvPools] = await Promise.all([
        fetchAnimeCharacterPools(animeIds, { allCharacters, signal }),
        fetchGameCharacterPools(gameIds, { signal }),
        fetchTvCharacterPools(tvIds, { signal }),
    ]);

    return { animePools, gamePools, tvPools };
}

function getPoolForEntry(entry, pools) {
    if (entry.type === "game") return pools.gamePools.get(entry.id) || [];
    if (entry.type === "cartoon" || entry.type === "show") {
        return pools.tvPools.get(entry.id) || [];
    }
    return pools.animePools.get(entry.id) || [];
}

export async function fetchMixedBoardCharacters(
    entries,
    { boardSize = 24, seed = 1337, customPicks = null, signal } = {}
) {
    if (!entries || entries.length === 0) return [];

    const isCustom = Array.isArray(customPicks) && customPicks.length > 0;
    const pools = await fetchAllCharacterPools(entries, {
        allCharacters: isCustom,
        signal,
    });
    const rng = createSeededRng(seed);

    // Custom Board (v3/v4/v5): pick the exact character indices encoded in the code
    if (isCustom) {
        const picked = [];
        const seenIds = new Set();

        for (const group of customPicks) {
            const rawList = getPoolForEntry(group, pools);

            for (const charIdx of group.indices || []) {
                const char = rawList[charIdx];
                if (!char || seenIds.has(char.id)) continue;
                seenIds.add(char.id);
                picked.push(char);
                if (picked.length >= boardSize) break;
            }
            if (picked.length >= boardSize) break;
        }

        return shuffleArray(picked, rng);
    }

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
        const rawList = getPoolForEntry(entry, pools);

        const available = rawList.filter((c) => {
            const normName = c.name.trim().toLowerCase();
            return !seenIds.has(c.id) && !seenNames.has(normName);
        });

        let selected;
        let pool;

        if (entry.type === "anime") {
            pool = buildRelevantPool(available, quota);
            selected = weightedSampleWithoutReplacement(pool, quota, rng);
        } else if (available[0]?.scoreType === "wiki") {
            pool = buildWikiRelevantPool(available, quota);
            selected = sampleWikiWeighted(pool, quota, rng);
        } else {
            // Uniform rosters (e.g. Valorant agents, LoL champions, Overwatch heroes, IGDB mugshots)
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

    // Deterministic initial board layout from the code seed (players can still click Shuffle locally)
    return shuffleArray(picked, rng);
}
