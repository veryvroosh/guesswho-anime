import { buildWikiSlugs, fetchWikiCharactersForGame } from "./igdbHandler.js";

function buildShowWikiBases(showName) {
    const seen = new Set();
    const out = [];
    const add = (u) => {
        if (!u || seen.has(u)) return;
        seen.add(u);
        out.push(u);
    };

    // Handle hyphenated Fandom slugs too (e.g. "The Boys" -> the-boys.fandom.com)
    const clean = (showName || "").replace(/\s*\([^)]*\)\s*/g, "").split(":")[0].trim();
    const hyphenSlug = clean
        .toLowerCase()
        .replace(/['’]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

    for (const slug of buildWikiSlugs(showName)) {
        add(`https://${slug}.fandom.com`);
        add(`https://${slug}.wiki.gg`);
    }
    if (hyphenSlug.includes("-") && hyphenSlug.length <= 28) {
        add(`https://${hyphenSlug}.fandom.com`);
    }

    return out.slice(0, 8);
}

async function fetchTvMazeCast(showId) {
    const [showRes, castRes] = await Promise.all([
        fetch(`https://api.tvmaze.com/shows/${showId}`, { signal: AbortSignal.timeout(7000) }),
        fetch(`https://api.tvmaze.com/shows/${showId}/cast`, { signal: AbortSignal.timeout(7000) }),
    ]);

    const show = showRes.ok ? await showRes.json() : null;
    const cast = castRes.ok ? await castRes.json() : [];

    // Strictly use character.image (in-character portraits, NEVER actor person.image!)
    const seen = new Set();
    const tvChars = [];
    for (let i = 0; i < (Array.isArray(cast) ? cast.length : 0); i++) {
        const entry = cast[i];
        const ch = entry?.character;
        const img = ch?.image?.original || ch?.image?.medium || "";
        if (!ch?.name || !img || seen.has(ch.id)) continue;
        seen.add(ch.id);
        tvChars.push({
            id: `tvmaze-${ch.id}`,
            name: ch.name.trim(),
            img,
            fallbackImg: ch.image?.medium || img,
            // Preserve billing order as descending popularity score
            favorites: Math.max(10, 500 - i * 15),
            scoreType: "uniform",
        });
    }

    return { showName: show?.name || "", tvChars };
}

function normalizeCharName(name) {
    return (name || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .trim()
        .replace(/\s+/g, " ");
}

function boostMainCastCharacters(wikiChars, tvChars) {
    if (!wikiChars.length || !tvChars.length) return wikiChars;

    // Build lookup of TVMaze main-cast billing rank (0 = #1 lead, 1 = #2 lead, ...)
    const rankByExact = new Map();
    const rankByFirstWord = new Map();

    tvChars.forEach((c, idx) => {
        const norm = normalizeCharName(c.name);
        if (!norm) return;
        if (!rankByExact.has(norm)) rankByExact.set(norm, idx);
        const first = norm.split(" ")[0];
        if (first && first.length >= 4 && !rankByFirstWord.has(first)) {
            rankByFirstWord.set(first, idx);
        }
    });

    const maxWikiLen = Math.max(10000, ...wikiChars.map((c) => c.favorites || 0));

    return wikiChars
        .map((c) => {
            const norm = normalizeCharName(c.name);
            let billingRank = rankByExact.get(norm);
            if (billingRank === undefined) {
                const first = norm.split(" ")[0];
                if (first && rankByFirstWord.has(first)) {
                    billingRank = rankByFirstWord.get(first);
                }
            }

            if (billingRank !== undefined) {
                // Boost main billed cast right to the top in billing order while keeping relative weight
                const castBonus = maxWikiLen * 1.4 + (tvChars.length - billingRank) * (maxWikiLen * 0.12);
                return {
                    ...c,
                    favorites: Math.round((c.favorites || 0) + castBonus),
                };
            }
            return c;
        })
        .sort((a, b) => (b.favorites - a.favorites) || a.id.localeCompare(b.id));
}

export function createTvHandler() {
    const tvCharsCache = new Map();
    const CACHE_TTL_MS = 30 * 60 * 1000;

    function sendJson(res, status, payload) {
        res.statusCode = status;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(payload));
    }

    return async function handleTvRequest(req, res) {
        const url = new URL(req.url || "/", "http://localhost");

        try {
            const rawIds = (url.searchParams.get("ids") || "")
                .split(",")
                .map((s) => parseInt(s, 10))
                .filter((n) => Number.isFinite(n) && n > 0)
                .slice(0, 32);

            if (rawIds.length === 0) {
                return sendJson(res, 200, { byShow: {} });
            }

            const now = Date.now();
            const byShow = {};
            const uncachedIds = [];

            for (const sid of rawIds) {
                const hit = tvCharsCache.get(sid);
                if (hit && hit.expiresAt > now) {
                    byShow[sid] = hit.chars;
                } else {
                    uncachedIds.push(sid);
                }
            }

            if (uncachedIds.length === 0) {
                return sendJson(res, 200, { byShow });
            }

            await Promise.all(
                uncachedIds.map(async (sid) => {
                    const { showName, tvChars } = await fetchTvMazeCast(sid);

                    let bestWiki = { chars: [], isGameSpecific: false };
                    if (showName) {
                        const bases = buildShowWikiBases(showName);
                        const wikiResults = await Promise.all(
                            bases.map((baseUrl) => fetchWikiCharactersForGame(baseUrl, showName))
                        );
                        for (const r of wikiResults) {
                            const isBetter =
                                (r.isGameSpecific && !bestWiki.isGameSpecific && r.chars.length >= 4) ||
                                (r.isGameSpecific === bestWiki.isGameSpecific &&
                                    r.chars.length > bestWiki.chars.length);
                            if (isBetter) bestWiki = r;
                        }
                    }

                    // Prefer rich Fandom wiki characters boosted by TVMaze main-cast billing order
                    // so main protagonists always sit at the top, falling back to TVMaze in-character portraits
                    const boostedWiki = boostMainCastCharacters(bestWiki.chars, tvChars);
                    const resolved =
                        boostedWiki.length >= Math.max(6, tvChars.length)
                            ? boostedWiki
                            : tvChars.length > 0
                              ? tvChars
                              : boostedWiki;

                    byShow[sid] = resolved;
                    tvCharsCache.set(sid, { chars: resolved, expiresAt: now + CACHE_TTL_MS });
                })
            );

            return sendJson(res, 200, { byShow });
        } catch (err) {
            return sendJson(res, 500, {
                error: "TV_ERROR",
                message: err.message || "Failed to fetch show characters",
            });
        }
    };
}
