// Crockford Base32 (no confusing I, L, O, U) for clean game-like codes: GW-XXXX-XXXX-...
const B32_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_VERSION_V1 = 1; // Anime-only legacy GW codes
const CODE_VERSION_V2 = 2; // Mixed Anime + Video Game random GW codes
const CODE_VERSION_V3 = 3; // Custom hand-picked character GW codes

export const BOARD_SIZES = {
    small: { key: "small", codeId: 0, label: "Small", cols: 4, rows: 4, count: 16 },
    medium: { key: "medium", codeId: 1, label: "Medium", cols: 6, rows: 4, count: 24 },
    large: { key: "large", codeId: 2, label: "Large", cols: 8, rows: 4, count: 32 },
};

const SIZE_BY_CODE_ID = Object.values(BOARD_SIZES).reduce((acc, s) => {
    acc[s.codeId] = s;
    return acc;
}, {});

export function getBoardSizeConfig(sizeKey = "medium") {
    return BOARD_SIZES[sizeKey] || BOARD_SIZES.medium;
}

export function createSeededRng(seed) {
    let state = (seed >>> 0) || 1;
    return function nextRandom() {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function generateRandomSeed() {
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
        const buf = new Uint16Array(1);
        crypto.getRandomValues(buf);
        return buf[0];
    }
    return Math.floor(Math.random() * 65536);
}

function encodeVarint(num, out) {
    let n = Math.floor(Number(num));
    while (n >= 0x80) {
        out.push((n % 0x80) | 0x80);
        n = Math.floor(n / 0x80);
    }
    out.push(n & 0x7f);
}

function decodeVarint(bytes, startIdx) {
    let result = 0;
    let multiplier = 1;
    let idx = startIdx;

    while (idx < bytes.length) {
        const byte = bytes[idx++];
        result += (byte & 0x7f) * multiplier;
        if ((byte & 0x80) === 0) {
            return { value: result, nextIdx: idx };
        }
        multiplier *= 128;
        if (multiplier > 2 ** 42) {
            throw new Error("Corrupted board code.");
        }
    }
    throw new Error("Incomplete board code.");
}

function computeChecksum(bytes) {
    let sum = 0x5a;
    for (const b of bytes) {
        sum = ((sum * 31) + b) & 0xff;
    }
    return sum;
}

function bytesToBase32(bytes) {
    let bits = 0;
    let value = 0;
    let output = "";

    for (const byte of bytes) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            output += B32_ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) {
        output += B32_ALPHABET[(value << (5 - bits)) & 31];
    }
    return output;
}

function base32ToBytes(str) {
    let bits = 0;
    let value = 0;
    const bytes = [];

    for (const ch of str) {
        const idx = B32_ALPHABET.indexOf(ch);
        if (idx === -1) {
            throw new Error(`Invalid character "${ch}" in board code.`);
        }
        value = (value << 5) | idx;
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 0xff);
            bits -= 8;
        }
    }
    return bytes;
}

function formatCodeGroups(raw) {
    const groups = raw.match(/.{1,4}/g) || [];
    return `GW-${groups.join("-")}`;
}

function xorMaskWithSeed(bytes, seed) {
    const rng = createSeededRng(seed ^ 0xa53c);
    return bytes.map((b) => (b ^ Math.floor(rng() * 256)) & 0xff);
}

function normalizeEntries(items, maxCount) {
    const seen = new Set();
    const out = [];

    for (const raw of items || []) {
        const entry =
            typeof raw === "object" && raw !== null
                ? { type: raw.type === "game" ? "game" : "anime", id: parseInt(raw.id, 10) }
                : { type: "anime", id: parseInt(raw, 10) };

        if (!Number.isFinite(entry.id) || entry.id <= 0) continue;
        const key = `${entry.type}:${entry.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ type: entry.type, id: String(entry.id), numericId: entry.id });
        if (out.length >= maxCount) break;
    }

    return out;
}

export function encodeBoardCode(items, { size = "medium", seed = generateRandomSeed() } = {}) {
    const sizeCfg = getBoardSizeConfig(size);
    const entries = normalizeEntries(items, sizeCfg.count);
    if (entries.length === 0) return "";

    const safeSeed = seed & 0xffff;
    const header = ((CODE_VERSION_V2 & 0x0f) << 4) | (sizeCfg.codeId & 0x0f);
    const rawBody = [header];

    // Pack type into bit 0: even = anime (id * 2), odd = game (id * 2 + 1)
    for (const entry of entries) {
        const packed = entry.numericId * 2 + (entry.type === "game" ? 1 : 0);
        encodeVarint(packed, rawBody);
    }

    const maskedBody = xorMaskWithSeed(rawBody, safeSeed);
    const payload = [(safeSeed >>> 8) & 0xff, safeSeed & 0xff, ...maskedBody];
    payload.push(computeChecksum(payload));
    return formatCodeGroups(bytesToBase32(payload));
}

/**
 * Encodes a hand-picked Custom Board into a compact GW-... code (v3).
 * customPicks: Array of { type: "anime" | "game", id: string, indices: number[] }
 */
export function encodeCustomBoardCode(
    customPicks,
    { size = "medium", seed = generateRandomSeed() } = {}
) {
    const sizeCfg = getBoardSizeConfig(size);
    const cleanPicks = [];

    for (const group of customPicks || []) {
        const numericId = parseInt(group.id, 10);
        if (!Number.isFinite(numericId) || numericId <= 0) continue;
        const type = group.type === "game" ? "game" : "anime";
        const uniqueIndices = [
            ...new Set(
                (group.indices || [])
                    .map((n) => parseInt(n, 10))
                    .filter((n) => Number.isFinite(n) && n >= 0)
            ),
        ].sort((a, b) => a - b);

        if (uniqueIndices.length === 0) continue;
        cleanPicks.push({ type, numericId, indices: uniqueIndices });
    }

    if (cleanPicks.length === 0) return "";

    const safeSeed = seed & 0xffff;
    const header = ((CODE_VERSION_V3 & 0x0f) << 4) | (sizeCfg.codeId & 0x0f);
    const rawBody = [header];

    for (const group of cleanPicks) {
        const packed = group.numericId * 2 + (group.type === "game" ? 1 : 0);
        encodeVarint(packed, rawBody);
        encodeVarint(group.indices.length, rawBody);
        for (const charIdx of group.indices) {
            encodeVarint(charIdx, rawBody);
        }
    }

    const maskedBody = xorMaskWithSeed(rawBody, safeSeed);
    const payload = [(safeSeed >>> 8) & 0xff, safeSeed & 0xff, ...maskedBody];
    payload.push(computeChecksum(payload));
    return formatCodeGroups(bytesToBase32(payload));
}

// Legacy base-62 decoder so pre-GW codes (e.g. "cTW-k") still work
const LEGACY_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

function decodeLegacyCode(trimmed) {
    const chunks = trimmed.split("-").filter(Boolean);
    if (chunks.length === 0) throw new Error("Invalid board code.");

    const ids = chunks.map((chunk) => {
        let num = 0;
        for (let i = 0; i < chunk.length; i++) {
            const idx = LEGACY_ALPHABET.indexOf(chunk[i]);
            if (idx === -1) {
                throw new Error("Invalid board code — check for typos.");
            }
            num = num * LEGACY_ALPHABET.length + idx;
        }
        if (!Number.isSafeInteger(num) || num <= 0) {
            throw new Error("Invalid board code.");
        }
        return { type: "anime", id: String(num) };
    });

    const entries = normalizeEntries(ids, BOARD_SIZES.medium.count).map(({ type, id }) => ({
        type,
        id,
    }));

    return {
        size: "medium",
        sizeConfig: BOARD_SIZES.medium,
        seed: 1337,
        entries,
        animeIds: entries.map((e) => e.id),
    };
}

export function decodeBoardCode(rawCode) {
    const trimmed = (rawCode || "").trim();
    if (!trimmed) {
        throw new Error("Please enter a board code.");
    }

    const upper = trimmed.toUpperCase();
    if (!upper.startsWith("GW-")) {
        return decodeLegacyCode(trimmed);
    }

    // Normalize common typo lookalikes (O->0, I/L->1) and strip hyphens/spaces
    const cleaned = upper
        .slice(3)
        .replace(/[\s-]/g, "")
        .replace(/O/g, "0")
        .replace(/[IL]/g, "1");

    if (cleaned.length < 6) {
        throw new Error("Board code is too short — check for missing characters.");
    }

    const bytes = base32ToBytes(cleaned);
    if (bytes.length < 5) {
        throw new Error("Invalid board code.");
    }

    const payload = bytes.slice(0, -1);
    const checksum = bytes[bytes.length - 1];
    if (computeChecksum(payload) !== checksum) {
        throw new Error("Invalid board code — check for typos.");
    }

    const seed = (payload[0] << 8) | payload[1];
    const body = xorMaskWithSeed(payload.slice(2), seed);
    const header = body[0];
    const version = (header >>> 4) & 0x0f;
    const sizeCodeId = header & 0x0f;

    if (
        (version !== CODE_VERSION_V1 &&
            version !== CODE_VERSION_V2 &&
            version !== CODE_VERSION_V3) ||
        !SIZE_BY_CODE_ID[sizeCodeId]
    ) {
        throw new Error("Unsupported board code version.");
    }

    const sizeConfig = SIZE_BY_CODE_ID[sizeCodeId];

    if (version === CODE_VERSION_V3) {
        const customPicks = [];
        let idx = 1;

        while (idx < body.length) {
            const entryRes = decodeVarint(body, idx);
            idx = entryRes.nextIdx;
            const type = entryRes.value % 2 === 1 ? "game" : "anime";
            const id = Math.floor(entryRes.value / 2);
            if (id <= 0) throw new Error("Corrupted entry in custom board code.");

            const countRes = decodeVarint(body, idx);
            idx = countRes.nextIdx;
            const pickCount = countRes.value;
            if (pickCount <= 0 || pickCount > sizeConfig.count) {
                throw new Error("Corrupted character count in custom board code.");
            }

            const indices = [];
            for (let k = 0; k < pickCount; k++) {
                const charRes = decodeVarint(body, idx);
                idx = charRes.nextIdx;
                indices.push(charRes.value);
            }

            customPicks.push({ type, id: String(id), indices });
        }

        if (customPicks.length === 0) {
            throw new Error("Custom board code has no characters.");
        }

        const entries = customPicks.map(({ type, id }) => ({ type, id }));
        return {
            mode: "custom",
            size: sizeConfig.key,
            sizeConfig,
            seed,
            entries,
            customPicks,
            animeIds: entries.filter((e) => e.type === "anime").map((e) => e.id),
        };
    }

    const decodedEntries = [];
    let idx = 1;

    while (idx < body.length) {
        const { value, nextIdx } = decodeVarint(body, idx);
        idx = nextIdx;

        if (version === CODE_VERSION_V1) {
            if (value <= 0) throw new Error("Corrupted anime ID in board code.");
            decodedEntries.push({ type: "anime", id: String(value) });
        } else {
            const type = value % 2 === 1 ? "game" : "anime";
            const id = Math.floor(value / 2);
            if (id <= 0) throw new Error("Corrupted entry in board code.");
            decodedEntries.push({ type, id: String(id) });
        }
    }

    const entries = normalizeEntries(decodedEntries, sizeConfig.count).map(({ type, id }) => ({
        type,
        id,
    }));

    if (entries.length === 0) {
        throw new Error("Board code has no anime or games selected.");
    }

    return {
        mode: "random",
        size: sizeConfig.key,
        sizeConfig,
        seed,
        entries,
        customPicks: null,
        animeIds: entries.filter((e) => e.type === "anime").map((e) => e.id),
    };
}
