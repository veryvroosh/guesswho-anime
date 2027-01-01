import process from "node:process";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { createIgdbHandler } from "./server/igdbHandler.js";
import { createTvHandler } from "./server/tvHandler.js";

function apiProxyPlugin(env) {
    const handleIgdb = createIgdbHandler({
        clientId: env.IGDB_CLIENT_ID || "",
        clientSecret: env.IGDB_CLIENT_SECRET || "",
    });
    const handleTv = createTvHandler();

    return {
        name: "guesswho-api-proxy",
        configureServer(server) {
            server.middlewares.use(async (req, res, next) => {
                if (req.url?.startsWith("/api/igdb/")) {
                    return handleIgdb(req, res);
                }
                if (req.url?.startsWith("/api/tv/")) {
                    return handleTv(req, res);
                }
                return next();
            });
        },
    };
}

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), "");
    return {
        plugins: [react(), apiProxyPlugin(env)],
    };
});
