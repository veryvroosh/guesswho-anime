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

                    // Prefer rich Fandom wiki characters (popularity-ranked by article length, 40-120 chars!)
                    // Fall back to TVMaze in-character portraits (never actors!) if no wiki found
                    const resolved =
                        bestWiki.chars.length >= Math.max(6, tvChars.length)
                            ? bestWiki.chars
                            : tvChars.length > 0
                              ? tvChars
                              : bestWiki.chars;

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
