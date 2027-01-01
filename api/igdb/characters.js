import process from "node:process";
import { createIgdbHandler } from "../../server/igdbHandler.js";

const handleIgdb = createIgdbHandler({
    clientId: process.env.IGDB_CLIENT_ID || "",
    clientSecret: process.env.IGDB_CLIENT_SECRET || "",
});

export default async function handler(req, res) {
    return handleIgdb(req, res, "characters");
}
