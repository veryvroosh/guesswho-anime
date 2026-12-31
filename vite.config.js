import process from "node:process";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const WIKI_UA = "GuessWhoAnimeGames/1.0";

function cleanCharacterTitle(title) {
    return (title || "")
        .replace(/\s*\((character|ai|npc|boss|dark souls|cyberpunk 2077|god of war|elden ring|video game)\)\s*$/i, "")
        .trim();
}

function extractMediaWikiBases(websites) {
    const bases = [];
    if (!Array.isArray(websites)) return bases;
    for (const w of websites) {
        const url = w?.url || "";
        const fandomMatch = url.match(/^https?:\/\/([a-z0-9-]+\.fandom\.com)/i);
        if (fandomMatch) bases.push(`https://${fandomMatch[1]}`);
        const wikiGgMatch = url.match(/^https?:\/\/([a-z0-9-]+\.wiki\.gg)/i);
        if (wikiGgMatch) bases.push(`https://${wikiGgMatch[1]}`);
    }
    // If IGDB links a custom *.wiki domain (e.g. gta.wiki, hollowknight.wiki),
    // also derive its Fandom/wiki.gg equivalents from the hostname prefix
    for (const w of websites) {
        const url = w?.url || "";
        const customWiki = url.match(/^https?:\/\/(?:www\.)?([a-z0-9-]+)\.wiki(?:\/|$)/i);
        if (customWiki && customWiki[1].length >= 2) {
            bases.push(`https://${customWiki[1]}.wiki.gg`);
            bases.push(`https://${customWiki[1]}.fandom.com`);
        }
    }
    return bases;
}

function buildBaseAcronym(gameName) {
    const clean = (gameName || "").replace(/\s*\([^)]*\)\s*/g, "").split(":")[0].trim();
    const withoutTrailingNum = clean.replace(/\s+(i{1,3}|iv|v|vi|[0-9]+)$/i, "").trim();
    const words = withoutTrailingNum
        .replace(/[^a-zA-Z0-9\s]/g, " ")
        .trim()
        .split(/\s+/)
        .filter((w) => w.length > 0 && !/^(the|of|in|on|and|a|an)$/i.test(w));
    if (words.length < 2 || words.length > 5) return "";
    return words.map((w) => w[0]).join("").toLowerCase();
}

function buildWikiSlugs(gameName) {
    if (!gameName) return [];
    const slugs = new Set();
    const toSlug = (s) =>
        s
            .toLowerCase()
            .replace(/['’]/g, "")
            .replace(/[^a-z0-9]+/g, "");

    const cleanFull = gameName.replace(/\s*\([^)]*\)\s*/g, "").trim();
    const beforeColon = cleanFull.split(":")[0].trim();
    const noNumber = beforeColon.replace(/\s+(i{1,3}|iv|v|vi|[0-9]+)$/i, "").trim();
    const words = noNumber.split(/\s+/).filter(Boolean);
    const firstTwo = words.length >= 3 ? words.slice(0, 2).join(" ") : "";
    const acronym = buildBaseAcronym(cleanFull);

    for (const candidate of [cleanFull, beforeColon, noNumber, firstTwo]) {
        const slug = toSlug(candidate);
        if (slug.length >= 3 && slug.length <= 28) slugs.add(slug);
    }
    if (acronym.length >= 3) slugs.add(acronym);

    return [...slugs];
}

function collectCandidateWikiBases(game, parent) {
    const seen = new Set();
    const out = [];
    const add = (url) => {
        if (!url || seen.has(url)) return;
        seen.add(url);
        out.push(url);
    };

    for (const u of extractMediaWikiBases(game?.websites)) add(u);
    for (const u of extractMediaWikiBases(parent?.websites)) add(u);

    const names = [game?.name, parent?.name].filter(Boolean);
    for (const name of names) {
        for (const slug of buildWikiSlugs(name)) {
            add(`https://${slug}.wiki.gg`);
            add(`https://${slug}.fandom.com`);
            if (slug.length <= 14 && !slug.endsWith("game")) {
                add(`https://${slug}game.fandom.com`);
            }
        }
    }

    return out.slice(0, 10);
}

async function fetchMediaWikiJson(url) {
    const res = await fetch(url, {
        headers: { "User-Agent": WIKI_UA, Accept: "application/json" },
        signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("json")) return null;
    return res.json();
}

function extractSequelTokens(name) {
    const lower = (name || "").toLowerCase();
    const tokens = new Set();
    const nums = lower.match(/\b([2-9]|ii|iii|iv|v|vi)\b/g) || [];
    for (const n of nums) tokens.add(n);
    return tokens;
}

async function findCharacterCategories(baseUrl, gameName) {
    const cleanName = (gameName || "").replace(/\s*\([^)]*\)\s*/g, "").trim();
    const lowerName = cleanName.toLowerCase();
    const baseName = lowerName.split(":")[0].trim();
    const subName = lowerName.includes(":") ? lowerName.split(":")[1].trim() : "";
    const wantedSequels = extractSequelTokens(cleanName);

    // Step 1: Directly probe the most common exact game-specific category titles via categoryinfo
    // (Works even when a category page has no text and isn't indexed by MediaWiki search!)
    const directCandidates = [];
    const pushDirect = (t) => {
        if (t && !directCandidates.includes(t)) directCandidates.push(t);
    };
    if (cleanName) {
        pushDirect(`Category:${cleanName} Characters`);
        pushDirect(`Category:${cleanName} characters`);
        pushDirect(`Category:Characters in ${cleanName}`);
        pushDirect(`Category:${cleanName}: Characters`);
        pushDirect(`Category:Characters (${cleanName})`);
        if (baseName && baseName !== lowerName) {
            const titleBase = cleanName.split(":")[0].trim();
            pushDirect(`Category:${titleBase} Characters`);
            pushDirect(`Category:Characters in ${titleBase}`);
        }
        // Acronym-based category names (e.g. "Grand Theft Auto V" -> "Category:Characters in GTA V")
        const acronym = buildBaseAcronym(cleanName).toUpperCase();
        if (acronym.length >= 3) {
            const suffixMatch = cleanName.match(/\s+(i{1,3}|iv|v|vi|[0-9]+)$/i);
            const suffix = suffixMatch ? suffixMatch[1].toUpperCase() : subName ? cleanName.split(":")[1].trim() : "";
            const abbrTitle = suffix ? `${acronym} ${suffix}` : acronym;
            pushDirect(`Category:Characters in ${abbrTitle}`);
            pushDirect(`Category:${abbrTitle} Characters`);
        }
    }

    if (directCandidates.length > 0) {
        const infoJson = await fetchMediaWikiJson(
            `${baseUrl}/api.php?action=query&titles=${encodeURIComponent(directCandidates.join("|"))}&prop=categoryinfo&format=json`
        );
        const infoPages = Object.values(infoJson?.query?.pages || {})
            .filter((p) => (p.categoryinfo?.pages || 0) >= 3)
            .sort(
                (a, b) =>
                    (b.categoryinfo?.pages || 0) - (a.categoryinfo?.pages || 0) ||
                    a.title.localeCompare(b.title)
            );

        if (infoPages.length > 0) {
            return { categories: [infoPages[0].title], isGameSpecific: true };
        }
    }

    // Step 2: Search & score categories (strictly excluding other sequels / DLC / spinoffs)
    const scoreCat = (title, kind) => {
        const raw = title.replace(/^Category:/i, "");
        const t = raw.toLowerCase();
        const catSequels = extractSequelTokens(t);

        // Must actually be a character / NPC / boss category (never chapters, levels, items, etc.)
        if (kind === "char" && !t.includes("character")) {
            return { title, score: -999, kind, isGameSpecific: false };
        }
        if (kind === "npc" && !/\bnpcs?\b/.test(t)) {
            return { title, score: -999, kind, isGameSpecific: false };
        }
        if (kind === "boss" && !/\bboss(es)?\b/.test(t)) {
            return { title, score: -999, kind, isGameSpecific: false };
        }

        let score = 0;
        let isGameSpecific = false;

        if (kind === "char") score += 25;
        if (kind === "npc") score += 22;
        if (kind === "boss") score += 20;

        if (
            /minor|cut|mentioned|unseen|deceased|voice|actor|template|stub|image|quest|quote|gallery|comic|novel|anime|ost|music|soundtrack|achievement|female|male|living|dead|enemy|enemies|class|classes|list|upcoming/.test(
                t
            )
        ) {
            score -= 60;
        }

        for (const extra of [
            "legends",
            "iki island",
            "dlc",
            "expansion",
            "online",
            "mobile",
            "remake",
            "betrayal",
            "ascension",
            "chains of olympus",
            "ghost of sparta",
            "sons of sparta",
            "ragnarök",
            "ragnarok",
            "yōtei",
            "yotei",
            "silksong",
        ]) {
            if (t.includes(extra) && !lowerName.includes(extra)) {
                score -= 70;
            }
        }

        for (const s of catSequels) {
            if (!wantedSequels.has(s)) score -= 75;
        }
        for (const s of wantedSequels) {
            if (catSequels.has(s)) score += 35;
            else score -= 35;
        }

        if (lowerName && t.includes(lowerName)) {
            score += 45;
            isGameSpecific = true;
        } else if (subName && subName.length >= 4 && t.includes(subName)) {
            score += 38;
            isGameSpecific = true;
        } else if (
            baseName &&
            baseName.length >= 4 &&
            t.includes(baseName) &&
            wantedSequels.size === 0 &&
            catSequels.size === 0
        ) {
            score += 22;
            isGameSpecific = true;
        }

        if (/^(characters|npcs|bosses)$/.test(t)) {
            score += 10;
        }

        return { title, score, kind, isGameSpecific };
    };

    const byTitle = new Map();
    for (const q of [`${cleanName} Characters`, "Characters"]) {
        const catJson = await fetchMediaWikiJson(
            `${baseUrl}/api.php?action=query&list=search&srnamespace=14&srsearch=${encodeURIComponent(q)}&srlimit=15&format=json`
        );
        for (const s of catJson?.query?.search || []) {
            if (byTitle.has(s.title)) continue;
            const entry = scoreCat(s.title, "char");
            if (entry.score >= 15) byTitle.set(s.title, entry);
        }
    }

    const charCats = [...byTitle.values()].sort((a, b) => b.score - a.score);
    if (charCats.length > 0) {
        // Verify top candidates actually have >= 3 pages (skip empty stub categories like "DS Characters")
        const topTitles = charCats.slice(0, 6).map((c) => c.title);
        const verifyJson = await fetchMediaWikiJson(
            `${baseUrl}/api.php?action=query&titles=${encodeURIComponent(topTitles.join("|"))}&prop=categoryinfo&format=json`
        );
        const countByTitle = new Map(
            Object.values(verifyJson?.query?.pages || {}).map((p) => [
                p.title,
                p.categoryinfo?.pages || 0,
            ])
        );

        const nonEmpty = charCats.filter((c) => (countByTitle.get(c.title) || 0) >= 3);
        const bestSpecific = nonEmpty.find((c) => c.isGameSpecific && c.score >= 40);
        if (bestSpecific) {
            return { categories: [bestSpecific.title], isGameSpecific: true };
        }
        if (nonEmpty.length > 0 && nonEmpty[0].score >= 25) {
            return { categories: [nonEmpty[0].title], isGameSpecific: nonEmpty[0].isGameSpecific };
        }
    }

    // Step 3: Check generic Category:Characters directly via categoryinfo
    const genericInfo = await fetchMediaWikiJson(
        `${baseUrl}/api.php?action=query&titles=Category:Characters&prop=categoryinfo&format=json`
    );
    const genericPages = Object.values(genericInfo?.query?.pages || {})[0]?.categoryinfo?.pages || 0;
    if (genericPages >= 3) {
        return { categories: ["Category:Characters"], isGameSpecific: false };
    }

    // Step 4: Fallback for wikis that split characters into NPCs + Bosses (e.g. Hollow Knight)
    const [npcRes, bossRes] = await Promise.all([
        fetchMediaWikiJson(
            `${baseUrl}/api.php?action=query&list=allcategories&acprefix=NPC&aclimit=15&format=json`
        ),
        fetchMediaWikiJson(
            `${baseUrl}/api.php?action=query&list=allcategories&acprefix=Boss&aclimit=15&format=json`
        ),
    ]);

    const pickBest = (list, kind) => {
        const items = (list || [])
            .map((c) => scoreCat(`Category:${c["*"]}`, kind))
            .filter((x) => x.score >= 18)
            .sort((a, b) => b.score - a.score);
        return items[0] || null;
    };

    const fallbackCats = [];
    const bestNpc = pickBest(npcRes?.query?.allcategories, "npc");
    const bestBoss = pickBest(bossRes?.query?.allcategories, "boss");
    if (bestNpc) fallbackCats.push(bestNpc.title);
    if (bestBoss) fallbackCats.push(bestBoss.title);

    return {
        categories: fallbackCats.length > 0 ? fallbackCats : ["Category:Characters"],
        isGameSpecific: Boolean(bestNpc?.isGameSpecific || bestBoss?.isGameSpecific),
    };
}

async function fetchWikiCharactersForGame(baseUrl, gameName) {
    try {
        const { categories, isGameSpecific } = await findCharacterCategories(baseUrl, gameName);

        // Scan category members with byte lengths across selected categories
        const pageMap = new Map();
        for (const cat of categories) {
            let gcmcontinue = "";
            for (let round = 0; round < 2; round++) {
                const url = `${baseUrl}/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent(cat)}&gcmlimit=500&gcmnamespace=0&prop=info&format=json${gcmcontinue ? `&gcmcontinue=${encodeURIComponent(gcmcontinue)}` : ""}`;
                const json = await fetchMediaWikiJson(url);
                if (json?.query?.pages) {
                    for (const p of Object.values(json.query.pages)) {
                        if (p.pageid && !pageMap.has(p.pageid)) {
                            pageMap.set(p.pageid, p);
                        }
                    }
                }
                gcmcontinue = json?.continue?.gcmcontinue || "";
                if (!gcmcontinue) break;
            }
        }

        const allPages = [...pageMap.values()];
        if (allPages.length === 0) return { chars: [], isGameSpecific: false };

        const topCandidates = allPages
            .filter((p) => p.title && !/^(list of|category:|characters|npcs?|bosses)/i.test(p.title))
            .sort((a, b) => (b.length || 0) - (a.length || 0) || (a.pageid || 0) - (b.pageid || 0))
            .slice(0, 120);

        if (topCandidates.length === 0) return { chars: [], isGameSpecific: false };

        // 3. Fetch portraits + templates in parallel batches of 50 (MediaWiki limit per call)
        const detailPages = {};
        const batches = [];
        for (let i = 0; i < topCandidates.length; i += 50) {
            const slice = topCandidates.slice(i, i + 50);
            const pageIds = slice.map((p) => p.pageid).join("|");
            batches.push(
                fetchMediaWikiJson(
                    `${baseUrl}/api.php?action=query&pageids=${pageIds}&prop=pageimages|templates&piprop=thumbnail|original&pithumbsize=450&tllimit=500&format=json`
                )
            );
        }
        const batchResults = await Promise.all(batches);
        for (const bj of batchResults) {
            Object.assign(detailPages, bj?.query?.pages || {});
        }

        const isCharTemplate = (t) =>
            /infobox|character|npc|charbox|boss|person|playable|companion/i.test(t || "");

        const enriched = topCandidates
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

        const chars = filtered.map((c) => ({
            id: c.id,
            name: c.name,
            img: c.img,
            fallbackImg: c.fallbackImg,
            favorites: c.favorites,
            scoreType: c.scoreType,
        }));

        return { chars, isGameSpecific };
    } catch {
        return { chars: [], isGameSpecific: false };
    }
}

function igdbProxyPlugin(env) {
    const clientId = env.IGDB_CLIENT_ID || "";
    const clientSecret = env.IGDB_CLIENT_SECRET || "";
    let cachedToken = null;
    let tokenExpiresAt = 0;
    const gameCharsCache = new Map(); // gid -> { chars, expiresAt }
    const CACHE_TTL_MS = 30 * 60 * 1000;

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

                        const now = Date.now();
                        const byGame = {};
                        const uncachedIds = [];

                        for (const gid of rawIds) {
                            const hit = gameCharsCache.get(gid);
                            if (hit && hit.expiresAt > now) {
                                byGame[gid] = hit.chars;
                            } else {
                                uncachedIds.push(gid);
                            }
                        }

                        if (uncachedIds.length === 0) {
                            return sendJson(res, 200, { byGame });
                        }

                        // 1. Fetch game metadata (name, parent_game, wiki websites)
                        const gamesMeta = await queryIgdb(
                            "games",
                            `fields id, name, parent_game, websites.url; where id = (${uncachedIds.join(",")}); limit 32;`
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
                        const allLookupIds = [...new Set([...uncachedIds, ...parentIds])];
                        const igdbCharsPromise = queryIgdb(
                            "characters",
                            `fields id, name, games, mug_shot.image_id; where games = (${allLookupIds.join(",")}) & mug_shot != null; limit 500;`
                        ).catch(() => []);

                        const wikiPromises = uncachedIds.map(async (gid) => {
                            const game = metaById.get(gid);
                            const parent = game?.parent_game ? metaById.get(game.parent_game) : null;
                            const candidateBases = collectCandidateWikiBases(game, parent);
                            if (candidateBases.length === 0) return [gid, []];

                            const wikiGameName = parent?.name || game?.name || "";
                            const results = await Promise.all(
                                candidateBases.map((baseUrl) =>
                                    fetchWikiCharactersForGame(baseUrl, wikiGameName)
                                )
                            );
                            let best = { chars: [], isGameSpecific: false };
                            for (const r of results) {
                                const isBetter =
                                    (r.isGameSpecific && !best.isGameSpecific && r.chars.length >= 3) ||
                                    (r.isGameSpecific === best.isGameSpecific &&
                                        r.chars.length > best.chars.length);
                                if (isBetter) best = r;
                            }
                            return [gid, best.chars];
                        });

                        const [igdbChars, wikiEntries] = await Promise.all([
                            igdbCharsPromise,
                            Promise.all(wikiPromises),
                        ]);

                        const wikiByGame = new Map(wikiEntries);

                        for (const gid of uncachedIds) {
                            const wikiList = wikiByGame.get(gid) || [];
                            let resolved;
                            if (wikiList.length >= 3) {
                                resolved = wikiList;
                            } else {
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

                                resolved = wikiList.length >= igdbList.length ? wikiList : igdbList;
                            }

                            byGame[gid] = resolved;
                            gameCharsCache.set(gid, { chars: resolved, expiresAt: now + CACHE_TTL_MS });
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
