import process from "node:process";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { createIgdbHandler } from "./server/igdbHandler.js";

function igdbProxyPlugin(env) {
    const handleIgdb = createIgdbHandler({
        clientId: env.IGDB_CLIENT_ID || "",
        clientSecret: env.IGDB_CLIENT_SECRET || "",
    });

    return {
        name: "igdb-proxy",
        configureServer(server) {
            server.middlewares.use(async (req, res, next) => {
                if (!req.url?.startsWith("/api/igdb/")) {
                    return next();
                }
                return handleIgdb(req, res);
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
