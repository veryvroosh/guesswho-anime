import process from "node:process";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const WIKI_UA = "GuessWhoAnimeGames/1.0";

function cleanCharacterTitle(title) {
    return (title || "")
        .replace(/\s*\((character|ai|npc|boss|dark souls|cyberpunk 2077|god of war|elden ring|video game)\)\s*$/i, "")
        .trim();
}

function extractMediaWikiBase(websites) {
    if (!Array.isArray(websites)) return null;
    for (const w of websites) {
        const url = w?.url || "";
        const fandomMatch = url.match(/^https?:\/\/([a-z0-9-]+\.fandom\.com)/i);
        if (fandomMatch) return `https://${fandomMatch[1]}`;
    }
    for (const w of websites) {
        const url = w?.url || "";
        const wikiGgMatch = url.match(/^https?:\/\/([a-z0-9-]+\.wiki\.gg)/i);
        if (wikiGgMatch) return `https://${wikiGgMatch[1]}`;
    }
    return null;
}

async function fetchMediaWikiJson(url) {
    const res = await fetch(url, {
        headers: { "User-Agent": WIKI_UA, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return res.json();
}

async function fetchWikiCharactersForGame(baseUrl, gameName) {
    try {
        // 1. Find best Characters category on the wiki
        const searchTerms = [`${gameName} Characters`, "Characters"];
        let bestCat = null;
        let bestScore = -999;

        for (const term of searchTerms) {
            const catJson = await fetchMediaWikiJson(
                `${baseUrl}/api.php?action=query&list=search&srnamespace=14&srsearch=${encodeURIComponent(term)}&srlimit=12&format=json`
            );
            const candidates = (catJson?.query?.search || []).map((s) => s.title);
            for (const title of candidates) {
                const lower = title.toLowerCase();
                let score = 0;
                if (lower.includes("character")) score += 25;
                if (lower.endsWith("characters")) score += 15;
                if (lower.includes(gameName.toLowerCase())) score += 20;
                if (/minor|cut|mentioned|unseen|deceased|voice|actor|template|stub|image|quest|quote|gallery|dlc|comic|novel|anime/.test(lower)) {
                    score -= 35;
                }
                if (score > bestScore) {
                    bestScore = score;
                    bestCat = title;
                }
            }
            if (bestScore >= 40) break;
        }

        if (!bestCat) bestCat = "Category:Characters";

        // 2. Scan up to 1000 category members with byte lengths (2 fast requests max)
        const allPages = [];
        let gcmcontinue = "";
        for (let round = 0; round < 2; round++) {
            const url = `${baseUrl}/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent(bestCat)}&gcmlimit=500&gcmnamespace=0&prop=info&format=json${gcmcontinue ? `&gcmcontinue=${encodeURIComponent(gcmcontinue)}` : ""}`;
            const json = await fetchMediaWikiJson(url);
            if (json?.query?.pages) {
                allPages.push(...Object.values(json.query.pages));
            }
            gcmcontinue = json?.continue?.gcmcontinue || "";
            if (!gcmcontinue) break;
        }

        if (allPages.length === 0) return [];

        const top45 = allPages
            .filter((p) => p.title && !/^(list of|category:|characters|npc)/i.test(p.title))
            .sort((a, b) => (b.length || 0) - (a.length || 0))
            .slice(0, 45);

        if (top45.length === 0) return [];

        // 3. Fetch portraits + templates for the top 45 most prominent pages in ONE request
        const pageIds = top45.map((p) => p.pageid).join("|");
        const detailJson = await fetchMediaWikiJson(
            `${baseUrl}/api.php?action=query&pageids=${pageIds}&prop=pageimages|templates&piprop=thumbnail|original&pithumbsize=450&tllimit=500&format=json`
        );
        const detailPages = detailJson?.query?.pages || {};

        const isCharTemplate = (t) =>
            /infobox|character|npc|charbox|boss|person|playable|companion/i.test(t || "");

        const enriched = top45
            .map((p) => {
                const dp = detailPages[p.pageid];
                const img = dp?.thumbnail?.source || dp?.original?.source || "";
                if (!img) return null;
                const templates = (dp?.templates || []).map((t) => t.title || "");
                const hasCharTemplate = templates.some(isCharTemplate);
                return {
                    id: `wiki-${p.pageid}`,
                    name: cleanCharacterTitle(p.title),
                    img,
                    fallbackImg: dp?.original?.source || img,
                    favorites: p.length || 100,
                    scoreType: "wiki",
                    hasCharTemplate,
                };
            })
            .filter(Boolean);

        // Filter out non-character lore/group pages (e.g. "Lords", "Lords of Cinder")
        // whenever the wiki uses character/boss infobox templates
        const withTemplate = enriched.filter((c) => c.hasCharTemplate);
        const filtered =
            withTemplate.length >= Math.min(8, Math.ceil(enriched.length * 0.4))
                ? withTemplate
                : enriched;

        return filtered.map((c) => ({
            id: c.id,
            name: c.name,
            img: c.img,
            fallbackImg: c.fallbackImg,
            favorites: c.favorites,
            scoreType: c.scoreType,
        }));
    } catch {
        return [];
    }
}

function igdbProxyPlugin(env) {
    const clientId = env.IGDB_CLIENT_ID || "";
    const clientSecret = env.IGDB_CLIENT_SECRET || "";
    let cachedToken = null;
    let tokenExpiresAt = 0;

    async function getAccessToken() {
        if (!clientId || !clientSecret) {
            throw new Error("IGDB credentials not configured");
        }
        if (cachedToken && Date.now() < tokenExpiresAt - 60_000) {
            return cachedToken;
        }

        const params = new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: "client_credentials",
        });

        const res = await fetch("https://id.twitch.tv/oauth2/token", {
            method: "POST",
            body: params,
        });

        if (!res.ok) {
            throw new Error(`Twitch OAuth failed (${res.status})`);
        }

        const data = await res.json();
        cachedToken = data.access_token;
        tokenExpiresAt = Date.now() + (data.expires_in || 3600) * 1000;
        return cachedToken;
    }

    async function queryIgdb(endpoint, body) {
        const token = await getAccessToken();
        const res = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
            method: "POST",
            headers: {
                "Client-ID": clientId,
                Authorization: `Bearer ${token}`,
                Accept: "application/json",
            },
            body,
        });

        if (!res.ok) {
            const text = await res.text();
            throw new Error(`IGDB ${endpoint} error (${res.status}): ${text.slice(0, 120)}`);
        }

        return res.json();
    }

    function sendJson(res, status, payload) {
        res.statusCode = status;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(payload));
    }

    return {
        name: "igdb-proxy",
        configureServer(server) {
            server.middlewares.use(async (req, res, next) => {
                if (!req.url?.startsWith("/api/igdb/")) {
                    return next();
                }

                const url = new URL(req.url, "http://localhost");

                try {
                    if (url.pathname === "/api/igdb/status") {
                        return sendJson(res, 200, {
                            configured: Boolean(clientId && clientSecret),
                        });
                    }

                    if (!clientId || !clientSecret) {
                        return sendJson(res, 503, {
                            error: "IGDB_NOT_CONFIGURED",
                            message:
                                "Set IGDB_CLIENT_ID and IGDB_CLIENT_SECRET in .env.local to search all IGDB games.",
                        });
                    }

                    if (url.pathname === "/api/igdb/search") {
                        const q = (url.searchParams.get("q") || "").trim().replace(/"/g, '\\"');
                        const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1);
                        const pageSize = 30;
                        const offset = (page - 1) * pageSize;

                        if (!q) return sendJson(res, 200, { games: [], hasNextPage: false });

                        // Primary: substring match sorted by popularity (total_rating_count desc)
                        const popularMatches = await queryIgdb(
                            "games",
                            `fields id, name, cover.image_id, total_rating_count, first_release_date; where name ~ *"${q}"* & game_type = (0, 8, 9, 10) & version_parent = null & cover != null; sort total_rating_count desc; limit ${pageSize + 1}; offset ${offset};`
                        );

                        const hasNextPage = popularMatches.length > pageSize;
                        const slice = popularMatches.slice(0, pageSize);
                        const byId = new Map(slice.map((g) => [g.id, g]));

                        // Fallback on page 1: IGDB full-text search if substring found fewer than 6 results
                        if (page === 1 && byId.size < 6) {
                            const textMatches = await queryIgdb(
                                "games",
                                `search "${q}"; fields id, name, cover.image_id, total_rating_count, first_release_date; where game_type = (0, 8, 9, 10) & version_parent = null & cover != null; limit 30;`
                            );
                            for (const g of textMatches) {
                                if (!byId.has(g.id)) byId.set(g.id, g);
                            }
                        }

                        const games = [...byId.values()].sort(
                            (a, b) => (b.total_rating_count || 0) - (a.total_rating_count || 0)
                        );

                        return sendJson(res, 200, { games, hasNextPage });
                    }

                    if (url.pathname === "/api/igdb/characters") {
                        const rawIds = (url.searchParams.get("ids") || "")
                            .split(",")
                            .map((s) => parseInt(s, 10))
                            .filter((n) => Number.isFinite(n) && n > 0)
                            .slice(0, 32);

                        if (rawIds.length === 0) {
                            return sendJson(res, 200, { byGame: {} });
                        }

                        // 1. Fetch game metadata (name, parent_game, wiki websites)
                        const gamesMeta = await queryIgdb(
                            "games",
                            `fields id, name, parent_game, websites.url; where id = (${rawIds.join(",")}); limit 32;`
                        );
                        const metaById = new Map(gamesMeta.map((g) => [g.id, g]));

                        // Also fetch parent games (e.g. Dark Souls: Remastered -> Dark Souls)
                        const parentIds = [
                            ...new Set(
                                gamesMeta
                                    .map((g) => g.parent_game)
                                    .filter((pid) => pid && !metaById.has(pid))
                            ),
                        ];
                        if (parentIds.length > 0) {
                            const parentMeta = await queryIgdb(
                                "games",
                                `fields id, name, websites.url; where id = (${parentIds.join(",")}); limit 32;`
                            );
                            for (const p of parentMeta) metaById.set(p.id, p);
                        }

                        // 2. Fetch IGDB native characters for all game IDs + parent IDs in parallel with Wiki lookups
                        const allLookupIds = [...new Set([...rawIds, ...parentIds])];
                        const igdbCharsPromise = queryIgdb(
                            "characters",
                            `fields id, name, games, mug_shot.image_id; where games = (${allLookupIds.join(",")}) & mug_shot != null; limit 500;`
                        ).catch(() => []);

                        const wikiPromises = rawIds.map(async (gid) => {
                            const game = metaById.get(gid);
                            const parent = game?.parent_game ? metaById.get(game.parent_game) : null;
                            const wikiBase =
                                extractMediaWikiBase(game?.websites) ||
                                extractMediaWikiBase(parent?.websites);
                            if (!wikiBase) return [gid, []];

                            const wikiGameName = parent?.name || game?.name || "";
                            const chars = await fetchWikiCharactersForGame(wikiBase, wikiGameName);
                            return [gid, chars];
                        });

                        const [igdbChars, wikiEntries] = await Promise.all([
                            igdbCharsPromise,
                            Promise.all(wikiPromises),
                        ]);

                        const wikiByGame = new Map(wikiEntries);
                        const byGame = {};

                        for (const gid of rawIds) {
                            const wikiList = wikiByGame.get(gid) || [];
                            if (wikiList.length >= 4) {
                                byGame[gid] = wikiList;
                                continue;
                            }

                            const parentId = metaById.get(gid)?.parent_game;
                            const igdbList = igdbChars
                                .filter(
                                    (c) =>
                                        Array.isArray(c.games) &&
                                        (c.games.includes(gid) ||
                                            (parentId && c.games.includes(parentId))) &&
                                        c.mug_shot?.image_id
                                )
                                .map((c) => ({
                                    id: `igdb-${c.id}`,
                                    name: c.name,
                                    img: `https://images.igdb.com/igdb/image/upload/t_720p/${c.mug_shot.image_id}.jpg`,
                                    fallbackImg: `https://images.igdb.com/igdb/image/upload/t_cover_big/${c.mug_shot.image_id}.jpg`,
                                    favorites: 100,
                                }));

                            byGame[gid] = wikiList.length >= igdbList.length ? wikiList : igdbList;
                        }

                        return sendJson(res, 200, { byGame });
                    }

                    return sendJson(res, 404, { error: "Unknown IGDB proxy route" });
                } catch (err) {
                    return sendJson(res, 500, {
                        error: "IGDB_ERROR",
                        message: err.message || "Failed to contact IGDB API",
                    });
                }
            });
        },
    };
}

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), "");
    return {
        plugins: [react(), igdbProxyPlugin(env)],
    };
});
