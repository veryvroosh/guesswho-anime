import { createTvHandler } from "../../server/tvHandler.js";

const handleTv = createTvHandler();

export default async function handler(req, res) {
    return handleTv(req, res);
}
