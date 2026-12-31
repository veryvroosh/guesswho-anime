import process from "node:process";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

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
                            message: "Set IGDB_CLIENT_ID and IGDB_CLIENT_SECRET in .env.local to search all IGDB games.",
                        });
                    }

                    if (url.pathname === "/api/igdb/search") {
                        const q = (url.searchParams.get("q") || "").trim().replace(/"/g, '\\"');
                        if (!q) return sendJson(res, 200, { games: [] });

                        const games = await queryIgdb(
                            "games",
                            `search "${q}"; fields id, name, cover.image_id, total_rating_count, first_release_date; where game_type = (0, 8, 9, 10) & version_parent = null & cover != null; limit 15;`
                        );

                        return sendJson(res, 200, { games });
                    }

                    if (url.pathname === "/api/igdb/characters") {
                        const rawIds = (url.searchParams.get("ids") || "")
                            .split(",")
                            .map((s) => parseInt(s, 10))
                            .filter((n) => Number.isFinite(n) && n > 0)
                            .slice(0, 32);

                        if (rawIds.length === 0) {
                            return sendJson(res, 200, { characters: [] });
                        }

                        const characters = await queryIgdb(
                            "characters",
                            `fields id, name, games, mug_shot.image_id; where games = (${rawIds.join(",")}) & mug_shot != null; limit 500;`
                        );

                        return sendJson(res, 200, { characters });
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
