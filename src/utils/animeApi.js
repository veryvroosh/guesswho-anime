import { createSeededRng } from "./boardCode.js";

const ANILIST_URL = "https://graphql.anilist.co";
const SHIKIMORI_URL = "https://shikimori.one/api/graphql";
const REQUEST_TIMEOUT_MS = 12000;

const SEARCH_QUERY = `
query ($search: String, $page: Int, $perPage: Int) {
  Page(page: $page, perPage: $perPage) {
    pageInfo {
      hasNextPage
    }
    media(search: $search, type: ANIME, sort: [POPULARITY_DESC]) {
      id
      idMal
      title {
        english
        romaji
      }
      coverImage {
        large
        medium
      }
      favourites
    }
  }
}
`;

const ANILIST_CHARACTERS_QUERY = `
query ($ids: [Int], $charPage: Int) {
  Page(perPage: 32) {
    media(idMal_in: $ids, type: ANIME) {
      idMal
      title {
        english
        romaji
      }
      characters(sort: [FAVOURITES_DESC], page: $charPage, perPage: 25) {
        pageInfo {
          hasNextPage
        }
        edges {
          role
          node {
            id
            name {
              full
              native
              alternative
            }
            image {
              large
              medium
            }
            favourites
          }
        }
      }
    }
  }
}
`;

const SHIKIMORI_PORTRAITS_QUERY = `
query ($ids: String) {
  animes(ids: $ids, limit: 32) {
    malId
    characterRoles {
      rolesEn
      character {
        id
        name
        japanese
        poster {
          originalUrl
          mainUrl
        }
      }
    }
  }
}
`;

function createCombinedSignal(externalSignal, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(
        () => controller.abort(new Error("Request timed out. Please try again.")),
        timeoutMs
    );

    const onExternalAbort = () => {
        clearTimeout(timer);
        controller.abort(externalSignal.reason || new DOMException("Aborted", "AbortError"));
    };

    if (externalSignal) {
        if (externalSignal.aborted) {
            onExternalAbort();
        } else {
            externalSignal.addEventListener("abort", onExternalAbort, { once: true });
        }
    }

    return {
        signal: controller.signal,
        cleanup: () => {
            clearTimeout(timer);
            externalSignal?.removeEventListener("abort", onExternalAbort);
        },
    };
}

async function postGraphQL(url, query, variables, { signal, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
    const { signal: combinedSignal, cleanup } = createCombinedSignal(signal, timeoutMs);

    try {
        const res = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
            },
            body: JSON.stringify({ query, variables }),
            signal: combinedSignal,
        });

        if (res.status === 429) {
            throw new Error("API rate limit reached. Wait a few seconds and try again.");
        }

        if (!res.ok) {
            throw new Error(`API error (${res.status})`);
        }

        const json = await res.json();
        if (json.errors?.length) {
            throw new Error(json.errors[0].message || "API error");
        }

        return json.data;
    } catch (err) {
        if (signal?.aborted) {
            throw new DOMException("Aborted", "AbortError");
        }
        if (combinedSignal.aborted && combinedSignal.reason instanceof Error) {
            throw combinedSignal.reason;
        }
        throw err;
    } finally {
        cleanup();
    }
}

export function shuffleArray(items, rng = Math.random) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function normalizeLatinName(str) {
    if (!str) return "";
    return str
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/ou/g, "o")
        .replace(/uu/g, "u")
        .replace(/oo/g, "o")
        .replace(/[^a-z0-9\s]/g, " ")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .sort()
        .join(" ");
}

function normalizeJapaneseName(str) {
    if (!str) return "";
    return str.replace(/[\s・·\u3000\-_.()（）]/g, "").trim();
}

function buildShikimoriPortraitIndex(shikiAnimes) {
    const byAnime = new Map();

    for (const anime of shikiAnimes || []) {
        const malId = parseInt(anime.malId, 10);
        if (!Number.isFinite(malId)) continue;

        const byJp = new Map();
        const byLatin = new Map();
        const bySingleToken = new Map();

        for (const roleEntry of anime.characterRoles || []) {
            const c = roleEntry?.character;
            const imgUrl = c?.poster?.originalUrl || c?.poster?.mainUrl || "";
            if (!c || !imgUrl || imgUrl.includes("missing_original")) continue;

            const jpKey = normalizeJapaneseName(c.japanese);
            if (jpKey && !byJp.has(jpKey)) {
                byJp.set(jpKey, imgUrl);
            }

            const latinKey = normalizeLatinName(c.name);
            if (latinKey && !byLatin.has(latinKey)) {
                byLatin.set(latinKey, imgUrl);
            }

            // Also track single-word names (e.g. "Tsunade", "Jiraiya") for fallback matching
            const tokens = latinKey.split(" ").filter(Boolean);
            if (tokens.length === 1 && !bySingleToken.has(tokens[0])) {
                bySingleToken.set(tokens[0], imgUrl);
            }
        }

        byAnime.set(malId, { byJp, byLatin, bySingleToken });
    }

    return byAnime;
}

function resolveOfficialPortrait(node, portraitIdx) {
    const fallback = node.image?.large || node.image?.medium || "";
    if (!portraitIdx) return { img: fallback, fallbackImg: fallback };

    const jpKey = normalizeJapaneseName(node.name?.native);
    if (jpKey && portraitIdx.byJp.has(jpKey)) {
        return { img: portraitIdx.byJp.get(jpKey), fallbackImg: fallback };
    }

    const fullKey = normalizeLatinName(node.name?.full);
    if (fullKey && portraitIdx.byLatin.has(fullKey)) {
        return { img: portraitIdx.byLatin.get(fullKey), fallbackImg: fallback };
    }

    for (const alt of node.name?.alternative || []) {
        const altKey = normalizeLatinName(alt);
        if (altKey && portraitIdx.byLatin.has(altKey)) {
            return { img: portraitIdx.byLatin.get(altKey), fallbackImg: fallback };
        }
    }

    for (const token of fullKey.split(" ")) {
        if (token.length >= 4 && portraitIdx.bySingleToken.has(token)) {
            return { img: portraitIdx.bySingleToken.get(token), fallbackImg: fallback };
        }
    }

    return { img: fallback, fallbackImg: fallback };
}

/**
 * Adaptive relevance-weighted sampling (deterministic per board seed):
 * 1. Prefer MAIN + SUPPORTING characters; only dip into BACKGROUND if needed.
 * 2. Build a relevant candidate pool relative to that anime's own #1 character
 *    (so a niche 200-fav anime and a 50k-fav shonen scale identically):
 *    - Always include MAIN characters and anyone with >= 5% of topFav.
 *    - Guarantee a minimum variety pool of max(quota * 2, 12), capped at max(quota * 3, 25).
 * 3. Sample without replacement using sqrt-compressed popularity weights so
 *    recognizable characters appear often without making every board identical.
 */
export function buildRelevantPool(characters, quota) {
    if (characters.length === 0) return [];

    const nonBackground = characters.filter((c) => c.role !== "BACKGROUND");
    const source = nonBackground.length >= quota ? nonBackground : characters;

    const topFav = Math.max(1, source[0]?.favorites || 1);
    const minPoolSize = Math.min(source.length, Math.max(quota * 2, 12));
    const maxPoolSize = Math.min(source.length, Math.max(quota * 3, 25));

    const pool = [];
    for (let i = 0; i < source.length && pool.length < maxPoolSize; i++) {
        const char = source[i];
        const isRelevant =
            i < minPoolSize ||
            char.role === "MAIN" ||
            char.favorites >= topFav * 0.05;

        if (isRelevant) {
            pool.push(char);
        }
    }

    return pool;
}

export function weightedSampleWithoutReplacement(pool, count, rng) {
    if (count <= 0 || pool.length === 0) return [];
    if (pool.length <= count) return [...pool];

    const topFav = Math.max(1, ...pool.map((c) => c.favorites));
    const floor = topFav * 0.05;

    const remaining = pool.map((char) => {
        const roleBoost = char.role === "MAIN" ? 1.25 : 1.0;
        const weight = Math.sqrt(Math.max(char.favorites, 1) + floor) * roleBoost;
        return { char, weight };
    });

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

export async function searchAnime(query, { page = 1, perPage = 30, signal } = {}) {
    const trimmed = query.trim();
    if (!trimmed) return { results: [], hasNextPage: false };

    const data = await postGraphQL(
        ANILIST_URL,
        SEARCH_QUERY,
        { search: trimmed, page, perPage },
        { signal }
    );
    const media = data?.Page?.media || [];
    const hasNextPage = Boolean(data?.Page?.pageInfo?.hasNextPage);

    const results = media
        .filter((item) => item.idMal != null)
        .map((item) => ({
            type: "anime",
            id: String(item.idMal),
            title: item.title?.english || item.title?.romaji || "Untitled",
            img: item.coverImage?.large || item.coverImage?.medium || "",
        }));

    return { results, hasNextPage };
}

export async function fetchAnimeCharacterPools(animeIds, { allCharacters = false, signal } = {}) {
    const numericIds = animeIds.map((id) => parseInt(id, 10)).filter((n) => Number.isFinite(n));
    if (numericIds.length === 0) return new Map();

    // Fetch page 1 of AniList + Shikimori official MAL anime portraits in parallel
    const [firstPageData, shikiData] = await Promise.all([
        postGraphQL(
            ANILIST_URL,
            ANILIST_CHARACTERS_QUERY,
            { ids: numericIds, charPage: 1 },
            { signal }
        ),
        postGraphQL(
            SHIKIMORI_URL,
            SHIKIMORI_PORTRAITS_QUERY,
            { ids: numericIds.join(",") },
            { signal, timeoutMs: 8000 }
        ).catch(() => null),
    ]);

    const edgesByMalId = new Map();
    const needsMoreIds = [];

    for (const m of firstPageData?.Page?.media || []) {
        edgesByMalId.set(m.idMal, [...(m.characters?.edges || [])]);
        if (allCharacters && m.characters?.pageInfo?.hasNextPage) {
            needsMoreIds.push(m.idMal);
        }
    }

    // When building/loading a Custom Board, paginate up to 4 pages (up to 100 chars per anime)
    if (allCharacters && needsMoreIds.length > 0) {
        let remainingIds = needsMoreIds;
        for (let charPage = 2; charPage <= 4 && remainingIds.length > 0; charPage++) {
            const pageData = await postGraphQL(
                ANILIST_URL,
                ANILIST_CHARACTERS_QUERY,
                { ids: remainingIds, charPage },
                { signal }
            );
            const nextRemaining = [];
            for (const m of pageData?.Page?.media || []) {
                const existing = edgesByMalId.get(m.idMal) || [];
                existing.push(...(m.characters?.edges || []));
                edgesByMalId.set(m.idMal, existing);
                if (m.characters?.pageInfo?.hasNextPage) {
                    nextRemaining.push(m.idMal);
                }
            }
            remainingIds = nextRemaining;
        }
    }

    const shikiPortraits = buildShikimoriPortraitIndex(shikiData?.animes);
    const result = new Map();

    for (const malId of numericIds) {
        const edges = edgesByMalId.get(malId) || [];
        const portraitIdx = shikiPortraits.get(malId);
        const seenCharIds = new Set();

        const rawChars = edges
            .map((edge) => {
                const node = edge?.node;
                if (!node || seenCharIds.has(node.id)) return null;
                seenCharIds.add(node.id);
                const { img, fallbackImg } = resolveOfficialPortrait(node, portraitIdx);
                return {
                    id: `anime-${node.id}`,
                    name: node.name?.full || "Unknown",
                    img,
                    fallbackImg,
                    favorites: node.favourites || 0,
                    role: edge.role || "SUPPORTING",
                };
            })
            .filter(Boolean)
            .sort((a, b) => (b.favorites - a.favorites) || a.id.localeCompare(b.id));

        result.set(String(malId), rawChars);
    }

    return result;
}

export async function fetchBoardCharacters(animeIds, { boardSize = 24, seed = 1337, signal } = {}) {
    const numericIds = animeIds.map((id) => parseInt(id, 10)).filter((n) => Number.isFinite(n));
    if (numericIds.length === 0) return [];

    // Fetch AniList popularity/roles + Shikimori official MAL anime portraits in parallel
    const [alData, shikiData] = await Promise.all([
        postGraphQL(ANILIST_URL, ANILIST_CHARACTERS_QUERY, { ids: numericIds }, { signal }),
        postGraphQL(
            SHIKIMORI_URL,
            SHIKIMORI_PORTRAITS_QUERY,
            { ids: numericIds.join(",") },
            { signal, timeoutMs: 8000 }
        ).catch(() => null), // Gracefully fall back to AniList images if Shikimori is unreachable
    ]);

    const alByMalId = new Map((alData?.Page?.media || []).map((m) => [m.idMal, m]));
    const shikiPortraits = buildShikimoriPortraitIndex(shikiData?.animes);

    // Deterministic PRNG driven by the board code's seed
    const rng = createSeededRng(seed);

    // Divide boardSize equally; distribute remainder slots fairly via seeded shuffle
    const count = numericIds.length;
    const baseQuota = Math.floor(boardSize / count);
    const remainder = boardSize % count;

    const bonusOrder = shuffleArray(
        numericIds.map((_, i) => i),
        rng
    );
    const bonusSet = new Set(bonusOrder.slice(0, remainder));

    const picked = [];
    const seenIds = new Set();
    const leftoverPools = [];

    numericIds.forEach((malId, idx) => {
        const quota = baseQuota + (bonusSet.has(idx) ? 1 : 0);
        const media = alByMalId.get(malId);
        const portraitIdx = shikiPortraits.get(malId);

        const rawChars = (media?.characters?.edges || [])
            .map((edge) => {
                const node = edge?.node;
                if (!node) return null;
                const { img, fallbackImg } = resolveOfficialPortrait(node, portraitIdx);
                return {
                    id: node.id,
                    name: node.name?.full || "Unknown",
                    img,
                    fallbackImg,
                    favorites: node.favourites || 0,
                    role: edge.role || "SUPPORTING",
                };
            })
            .filter(Boolean)
            .sort((a, b) => (b.favorites - a.favorites) || (a.id - b.id));

        // Deduplicate against already-picked characters (e.g. if two seasons of the same anime are picked)
        const available = rawChars.filter((c) => !seenIds.has(c.id));
        const pool = buildRelevantPool(available, quota);
        const selected = weightedSampleWithoutReplacement(pool, quota, rng);

        for (const char of selected) {
            seenIds.add(char.id);
            picked.push(char);
        }

        // Keep unselected characters from the relevant pool in case another anime comes up short
        const selectedSet = new Set(selected.map((c) => c.id));
        for (const char of pool) {
            if (!selectedSet.has(char.id)) {
                leftoverPools.push(char);
            }
        }
    });

    // Backfill if any anime had fewer unique characters than its quota
    if (picked.length < boardSize && leftoverPools.length > 0) {
        const uniqueLeftovers = leftoverPools.filter((c) => !seenIds.has(c.id));
        const extra = weightedSampleWithoutReplacement(
            uniqueLeftovers,
            boardSize - picked.length,
            rng
        );
        for (const char of extra) {
            if (!seenIds.has(char.id)) {
                seenIds.add(char.id);
                picked.push(char);
            }
        }
    }

    // Each player shuffles the layout independently for their own board (same exact character set!)
    return shuffleArray(picked);
}
