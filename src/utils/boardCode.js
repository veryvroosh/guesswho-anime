const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const BASE = ALPHABET.length;

export const MAX_ANIMES = 24;
export const BOARD_SIZE = 24;

export function encodeNumber(num) {
    let n = Math.floor(Number(num));
    if (!Number.isFinite(n) || n < 0) {
        throw new Error(`Invalid anime ID: ${num}`);
    }
    if (n === 0) return "0";

    let str = "";
    while (n > 0) {
        str = ALPHABET[n % BASE] + str;
        n = Math.floor(n / BASE);
    }
    return str;
}

export function decodeNumber(chunk) {
    if (!chunk) {
        throw new Error("Empty code segment");
    }

    let num = 0;
    for (let i = 0; i < chunk.length; i++) {
        const idx = ALPHABET.indexOf(chunk[i]);
        if (idx === -1) {
            throw new Error(`Invalid character "${chunk[i]}" in code`);
        }
        num = num * BASE + idx;
    }

    if (!Number.isSafeInteger(num) || num <= 0) {
        throw new Error(`Invalid anime ID in segment "${chunk}"`);
    }

    return num;
}

export function encodeAnimeIds(ids) {
    const uniqueIds = [...new Set(ids.map((id) => parseInt(id, 10)).filter((n) => Number.isFinite(n) && n > 0))];
    if (uniqueIds.length === 0) return "";
    return uniqueIds.slice(0, MAX_ANIMES).map(encodeNumber).join("-");
}

export function decodeAnimeIds(rawCode) {
    const trimmed = rawCode.trim();
    if (!trimmed) {
        throw new Error("Please enter a board code.");
    }

    const chunks = trimmed.split("-").filter(Boolean);
    if (chunks.length === 0) {
        throw new Error("Invalid board code.");
    }

    const decoded = chunks.map((chunk) => String(decodeNumber(chunk)));
    const unique = [...new Set(decoded)];

    if (unique.length > MAX_ANIMES) {
        throw new Error(`Board code has too many animes (max ${MAX_ANIMES}).`);
    }

    return unique;
}
