const REQUEST_TIMEOUT_MS = 12000;

// Built-in live official roster games using their real IGDB IDs.
// Work immediately with zero API keys AND enrich IGDB with full official portraits.
export const BUILTIN_LIVE_GAMES = [
    {
        type: "game",
        id: "126459",
        title: "VALORANT",
        aliases: ["valorant", "val"],
        img: "https://media.valorant-api.com/agents/add6443a-41bd-e414-f6ad-e58d267f4e95/fullportrait.png",
        fetchCharacters: async (signal) => {
            const res = await fetchWithTimeout(
                "https://valorant-api.com/v1/agents?isPlayableCharacter=true",
                { signal }
            );
            const json = await res.json();
            return (json?.data || [])
                .filter((a) => a.displayName && (a.bustPortrait || a.fullPortrait || a.displayIcon))
                .map((a) => ({
                    id: `game-126459-${a.uuid}`,
                    name: a.displayName,
                    img: a.bustPortrait || a.fullPortrait || a.displayIcon,
                    fallbackImg: a.displayIcon || "",
                    favorites: 100,
                    role: "MAIN",
                }))
                .sort((a, b) => a.name.localeCompare(b.name));
        },
    },
    {
        type: "game",
        id: "115",
        title: "League of Legends",
        aliases: ["league of legends", "lol", "league"],
        img: "https://ddragon.leagueoflegends.com/cdn/img/champion/loading/Jinx_0.jpg",
        fetchCharacters: async (signal) => {
            const verRes = await fetchWithTimeout(
                "https://ddragon.leagueoflegends.com/api/versions.json",
                { signal }
            );
            const versions = await verRes.json();
            const latest = versions?.[0] || "16.1.1";

            const champRes = await fetchWithTimeout(
                `https://ddragon.leagueoflegends.com/cdn/${latest}/data/en_US/champion.json`,
                { signal }
            );
            const champJson = await champRes.json();
            const champs = Object.values(champJson?.data || {});

            return champs
                .map((c) => ({
                    id: `game-115-${c.id}`,
                    name: c.name,
                    img: `https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${c.id}_0.jpg`,
                    fallbackImg: `https://ddragon.leagueoflegends.com/cdn/${latest}/img/champion/${c.id}.png`,
                    favorites: 100,
                    role: "MAIN",
                }))
                .sort((a, b) => a.name.localeCompare(b.name));
        },
    },
    {
        type: "game",
        id: "125174",
        title: "Overwatch 2",
        aliases: ["overwatch", "overwatch 2", "ow", "ow2"],
        img: "https://d15f34w2p8l1cc.cloudfront.net/overwatch/3b4d0e6d04d5a795410164f0c20d426c0c704065a04d491f48e66d083a2c44d2.png",
        fetchCharacters: async (signal) => {
            const res = await fetchWithTimeout("https://overfast-api.tekrop.fr/heroes", { signal });
            const heroes = await res.json();
            return (Array.isArray(heroes) ? heroes : [])
                .filter((h) => h.name && h.portrait)
                .map((h) => ({
                    id: `game-125174-${h.key}`,
                    name: h.name,
                    img: h.portrait,
                    fallbackImg: h.portrait,
                    favorites: 100,
                    role: "MAIN",
                }))
                .sort((a, b) => a.name.localeCompare(b.name));
        },
    },
];

const BUILTIN_BY_ID = new Map(BUILTIN_LIVE_GAMES.map((g) => [g.id, g]));

function createTimeoutSignal(externalSignal, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(
        () => controller.abort(new Error("Game API request timed out. Please try again.")),
        timeoutMs
    );

    const onAbort = () => {
        clearTimeout(timer);
        controller.abort(externalSignal.reason || new DOMException("Aborted", "AbortError"));
    };

    if (externalSignal) {
        if (externalSignal.aborted) onAbort();
        else externalSignal.addEventListener("abort", onAbort, { once: true });
    }

    return {
        signal: controller.signal,
        cleanup: () => {
            clearTimeout(timer);
            externalSignal?.removeEventListener("abort", onAbort);
        },
    };
}

async function fetchWithTimeout(url, { signal, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
    const { signal: combined, cleanup } = createTimeoutSignal(signal, timeoutMs);
    try {
        const res = await fetch(url, { signal: combined });
        if (!res.ok) {
            throw new Error(`Game API error (${res.status})`);
        }
        return res;
    } catch (err) {
        if (signal?.aborted) {
            throw new DOMException("Aborted", "AbortError");
        }
        if (combined.aborted && combined.reason instanceof Error) {
            throw combined.reason;
        }
        throw err;
    } finally {
        cleanup();
    }
}

export async function checkIgdbStatus() {
    try {
        const res = await fetch("/api/igdb/status");
        if (!res.ok) return { configured: false };
        const json = await res.json();
        return { configured: Boolean(json?.configured) };
    } catch {
        return { configured: false };
    }
}

function matchBuiltinGames(query) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return BUILTIN_LIVE_GAMES.filter(
        (g) =>
            g.title.toLowerCase().includes(q) ||
            g.aliases.some((alias) => alias.includes(q) || q.includes(alias))
    ).map(({ type, id, title, img }) => ({ type, id, title, img }));
}

export async function searchGames(query, { page = 1, signal } = {}) {
    const trimmed = query.trim();
    if (!trimmed) return { results: [], hasNextPage: false, igdbConfigured: true };

    const builtinMatches = page === 1 ? matchBuiltinGames(trimmed) : [];
    const seen = new Set(builtinMatches.map((g) => g.id));
    const combined = [...builtinMatches];

    try {
        const res = await fetch(
            `/api/igdb/search?q=${encodeURIComponent(trimmed)}&page=${page}`,
            { signal }
        );

        if (res.status === 503) {
            return { results: combined, hasNextPage: false, igdbConfigured: false };
        }

        if (!res.ok) {
            const errBody = await res.json().catch(() => ({}));
            if (combined.length > 0) {
                return { results: combined, hasNextPage: false, igdbConfigured: true };
            }
            throw new Error(errBody.message || `IGDB search failed (${res.status})`);
        }

        const data = await res.json();
        const igdbGames = (data?.games || []).map((g) => ({
            type: "game",
            id: String(g.id),
            title: g.name,
            img: g.cover?.image_id
                ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${g.cover.image_id}.jpg`
                : "",
        }));

        for (const game of igdbGames) {
            if (seen.has(game.id)) continue;
            seen.add(game.id);
            combined.push(game);
        }

        return {
            results: combined,
            hasNextPage: Boolean(data?.hasNextPage),
            igdbConfigured: true,
        };
    } catch (err) {
        if (err.name === "AbortError") throw err;
        if (combined.length > 0) {
            return { results: combined, hasNextPage: false, igdbConfigured: false };
        }
        throw err;
    }
}

export async function checkGameHasCharacters(gameId) {
    const id = String(gameId);
    if (BUILTIN_BY_ID.has(id)) {
        return { ok: true, count: 30 };
    }
    try {
        const res = await fetchWithTimeout(`/api/igdb/characters?ids=${encodeURIComponent(id)}`);
        const data = await res.json();
        const list = data?.byGame?.[id] || [];
        return { ok: list.length > 0, count: list.length };
    } catch {
        return { ok: false, count: 0 };
    }
}

export async function fetchGameCharacterPools(gameIds, { signal } = {}) {
    const result = new Map();
    if (!gameIds || gameIds.length === 0) return result;

    const builtinIds = [];
    const igdbIds = [];

    for (const rawId of gameIds) {
        const id = String(rawId);
        if (BUILTIN_BY_ID.has(id)) {
            builtinIds.push(id);
        } else {
            igdbIds.push(id);
        }
    }

    const tasks = builtinIds.map(async (id) => {
        const adapter = BUILTIN_BY_ID.get(id);
        const chars = await adapter.fetchCharacters(signal);
        result.set(id, chars);
    });

    if (igdbIds.length > 0) {
        tasks.push(
            (async () => {
                const res = await fetchWithTimeout(
                    `/api/igdb/characters?ids=${encodeURIComponent(igdbIds.join(","))}`,
                    { signal }
                );
                const data = await res.json();
                const byGame = data?.byGame || {};

                for (const id of igdbIds) {
                    const rawList = byGame[id] || byGame[String(id)] || [];
                    const matching = rawList
                        .filter((c) => c?.name && c?.img)
                        .map((c) => ({
                            id: `game-${id}-${c.id}`,
                            name: c.name,
                            img: c.img,
                            fallbackImg: c.fallbackImg || c.img,
                            favorites: c.favorites || 100,
                            scoreType: c.scoreType || "uniform",
                            role: "MAIN",
                        }))
                        .sort((a, b) => (b.favorites - a.favorites) || a.id.localeCompare(b.id));

                    result.set(id, matching);
                }
            })()
        );
    }

    await Promise.all(tasks);
    return result;
}
