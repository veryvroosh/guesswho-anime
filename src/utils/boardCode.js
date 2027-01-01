// Compact v4 bit-packed URL-safe Base64 codes (`GW.<base64url>`)
// Full backward compatibility for v1/v2/v3 Crockford Base32 (`GW-XXXX-...`) and legacy base-62 codes.
const B32_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const B64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const CODE_VERSION_V1 = 1;
const CODE_VERSION_V2 = 2;
const CODE_VERSION_V3 = 3;
const CODE_VERSION_V4 = 4;
const CODE_VERSION_V5 = 5; // 4 media types: anime (0), game (1), cartoon (2), show (3)

const TYPE_TO_CODE = { anime: 0, game: 1, cartoon: 2, show: 3 };
const CODE_TO_TYPE = ["anime", "game", "cartoon", "show"];

function normalizeType(t) {
    return Object.prototype.hasOwnProperty.call(TYPE_TO_CODE, t) ? t : "anime";
}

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

export function buildInviteUrl(code) {
    if (!code) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/play?code=${encodeURIComponent(code)}`;
}

export function extractCodeFromInput(rawInput) {
    const trimmed = (rawInput || "").trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes("?code=")) {
        try {
            const url = new URL(trimmed.startsWith("http") ? trimmed : `http://local/${trimmed.replace(/^\/+/, "")}`);
            const fromParam = url.searchParams.get("code");
            if (fromParam) return fromParam.trim();
        } catch {
            // Fall through to raw trimmed string
        }
    }
    return trimmed;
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
        return buf[0] & 0x0fff;
    }
    return Math.floor(Math.random() * 4096);
}

// --- Bitstream helpers for ultra-compact v4 codes ---
class BitWriter {
    constructor() {
        this.bytes = [];
        this.cur = 0;
        this.bitCount = 0;
    }

    write(value, bits) {
        for (let i = bits - 1; i >= 0; i--) {
            this.cur = (this.cur << 1) | ((value >>> i) & 1);
            this.bitCount++;
            if (this.bitCount === 8) {
                this.bytes.push(this.cur);
                this.cur = 0;
                this.bitCount = 0;
            }
        }
    }

    finish() {
        if (this.bitCount > 0) {
            this.bytes.push(this.cur << (8 - this.bitCount));
            this.cur = 0;
            this.bitCount = 0;
        }
        return this.bytes;
    }
}

class BitReader {
    constructor(bytes) {
        this.bytes = bytes;
        this.byteIdx = 0;
        this.bitIdx = 0;
    }

    read(bits) {
        let val = 0;
        for (let i = 0; i < bits; i++) {
            if (this.byteIdx >= this.bytes.length) {
                throw new Error("Incomplete board code.");
            }
            const bit = (this.bytes[this.byteIdx] >>> (7 - this.bitIdx)) & 1;
            val = val * 2 + bit;
            this.bitIdx++;
            if (this.bitIdx === 8) {
                this.bitIdx = 0;
                this.byteIdx++;
            }
        }
        return val;
    }
}

function bytesToBase64Url(bytes) {
    let out = "";
    let i = 0;
    while (i < bytes.length) {
        const b0 = bytes[i++];
        const has1 = i < bytes.length;
        const b1 = has1 ? bytes[i++] : 0;
        const has2 = i < bytes.length;
        const b2 = has2 ? bytes[i++] : 0;

        const triple = (b0 << 16) | (b1 << 8) | b2;
        out += B64URL_ALPHABET[(triple >>> 18) & 63];
        out += B64URL_ALPHABET[(triple >>> 12) & 63];
        if (has1) out += B64URL_ALPHABET[(triple >>> 6) & 63];
        if (has2) out += B64URL_ALPHABET[triple & 63];
    }
    return out;
}

function base64UrlToBytes(str) {
    const bytes = [];
    let buffer = 0;
    let bits = 0;

    for (const ch of str) {
        const idx = B64URL_ALPHABET.indexOf(ch);
        if (idx === -1) {
            throw new Error(`Invalid character "${ch}" in board code.`);
        }
        buffer = (buffer << 6) | idx;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            bytes.push((buffer >>> bits) & 0xff);
        }
    }
    return bytes;
}

function computeChecksum(bytes) {
    let sum = 0x5a;
    for (const b of bytes) {
        sum = ((sum * 31) + b) & 0xff;
    }
    return sum;
}

function xorMaskWithSeed(bytes, seed) {
    const rng = createSeededRng(seed ^ 0xa53c);
    return bytes.map((b) => (b ^ Math.floor(rng() * 256)) & 0xff);
}

function writeCompactId(writer, id) {
    if (id < 262144) {
        writer.write(0, 1); // 18-bit ID (covers almost all MAL & IGDB IDs)
        writer.write(id, 18);
    } else {
        writer.write(1, 1); // 24-bit ID (up to 16.7M)
        writer.write(id, 24);
    }
}

function readCompactId(reader) {
    const isLarge = reader.read(1);
    return reader.read(isLarge ? 24 : 18);
}

function normalizeEntries(items, maxCount) {
    const seen = new Set();
    const out = [];

    for (const raw of items || []) {
        const entry =
            typeof raw === "object" && raw !== null
                ? { type: normalizeType(raw.type), id: parseInt(raw.id, 10) }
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

function packCompactCode(rawBody, seed, version = CODE_VERSION_V5) {
    const safeSeed = seed & 0x0fff;
    const maskedBody = xorMaskWithSeed(rawBody, safeSeed);
    // Prefix with 12-bit seed packed into first 2 bytes (high 4 bits = version marker)
    const lead0 = ((version & 0x0f) << 4) | ((safeSeed >>> 8) & 0x0f);
    const lead1 = safeSeed & 0xff;
    const payload = [lead0, lead1, ...maskedBody];
    payload.push(computeChecksum(payload));
    return `GW.${bytesToBase64Url(payload)}`;
}

export function encodeBoardCode(items, { size = "medium", seed = generateRandomSeed() } = {}) {
    const sizeCfg = getBoardSizeConfig(size);
    const entries = normalizeEntries(items, sizeCfg.count);
    if (entries.length === 0) return "";

    const writer = new BitWriter();
    writer.write(sizeCfg.codeId, 2);
    writer.write(0, 1); // mode 0 = random
    writer.write(entries.length - 1, 5); // 1..32 entries

    for (const entry of entries) {
        writer.write(TYPE_TO_CODE[entry.type], 2);
        writeCompactId(writer, entry.numericId);
    }

    return packCompactCode(writer.finish(), seed, CODE_VERSION_V5);
}

/**
 * Encodes a hand-picked Custom Board into a compact URL-safe v5 code (`GW.<base64url>`).
 * Uses delta-encoded sorted indices with adaptive bit-widths (~2-3 bits per character).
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
        const type = normalizeType(group.type);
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

    const writer = new BitWriter();
    writer.write(sizeCfg.codeId, 2);
    writer.write(1, 1); // mode 1 = custom
    writer.write(cleanPicks.length - 1, 5);

    for (const group of cleanPicks) {
        writer.write(TYPE_TO_CODE[group.type], 2);
        writeCompactId(writer, group.numericId);
        writer.write(group.indices.length - 1, 5); // 1..32 picks

        // Delta-encode sorted indices: first value is index[0], subsequent are (index[i] - index[i-1] - 1)
        const deltas = [];
        for (let i = 0; i < group.indices.length; i++) {
            deltas.push(i === 0 ? group.indices[0] : group.indices[i] - group.indices[i - 1] - 1);
        }

        const maxDelta = Math.max(0, ...deltas);
        const bitsPerDelta = Math.min(8, Math.max(1, Math.ceil(Math.log2(maxDelta + 1))));
        writer.write(bitsPerDelta - 1, 3); // 1..8 bits per delta

        for (const d of deltas) {
            writer.write(d, bitsPerDelta);
        }
    }

    return packCompactCode(writer.finish(), seed, CODE_VERSION_V5);
}

function decodeV4Code(trimmed) {
    const encoded = trimmed.slice(3).replace(/\s/g, "");
    if (encoded.length < 4) {
        throw new Error("Board code is too short — check for missing characters.");
    }

    const bytes = base64UrlToBytes(encoded);
    if (bytes.length < 4) {
        throw new Error("Invalid board code.");
    }

    const payload = bytes.slice(0, -1);
    const checksum = bytes[bytes.length - 1];
    if (computeChecksum(payload) !== checksum) {
        throw new Error("Invalid board code — check for typos.");
    }

    const version = (payload[0] >>> 4) & 0x0f;
    if (version !== CODE_VERSION_V4 && version !== CODE_VERSION_V5) {
        throw new Error("Unsupported board code version.");
    }

    const typeBits = version === CODE_VERSION_V5 ? 2 : 1;
    const seed = ((payload[0] & 0x0f) << 8) | payload[1];
    const body = xorMaskWithSeed(payload.slice(2), seed);
    const reader = new BitReader(body);

    const sizeCodeId = reader.read(2);
    const sizeConfig = SIZE_BY_CODE_ID[sizeCodeId];
    if (!sizeConfig) throw new Error("Invalid board size in code.");

    const isCustom = reader.read(1) === 1;
    const entryCount = reader.read(5) + 1;

    if (!isCustom) {
        const rawEntries = [];
        for (let i = 0; i < entryCount; i++) {
            const typeCode = reader.read(typeBits);
            const type = CODE_TO_TYPE[typeCode] || "anime";
            const id = readCompactId(reader);
            if (id <= 0) throw new Error("Corrupted entry in board code.");
            rawEntries.push({ type, id: String(id) });
        }
        const entries = normalizeEntries(rawEntries, sizeConfig.count).map(({ type, id }) => ({
            type,
            id,
        }));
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

    const customPicks = [];
    for (let i = 0; i < entryCount; i++) {
        const typeCode = reader.read(typeBits);
        const type = CODE_TO_TYPE[typeCode] || "anime";
        const id = readCompactId(reader);
        if (id <= 0) throw new Error("Corrupted entry in custom board code.");

        const pickCount = reader.read(5) + 1;
        const bitsPerDelta = reader.read(3) + 1;
        const indices = [];
        let acc = 0;

        for (let k = 0; k < pickCount; k++) {
            const d = reader.read(bitsPerDelta);
            acc = k === 0 ? d : acc + 1 + d;
            indices.push(acc);
        }

        customPicks.push({ type, id: String(id), indices });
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

// --- Legacy decoders (v1/v2/v3 GW-XXXX-... and pre-GW base-62) ---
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
        if (multiplier > 2 ** 42) throw new Error("Corrupted board code.");
    }
    throw new Error("Incomplete board code.");
}

function base32ToBytes(str) {
    let bits = 0;
    let value = 0;
    const bytes = [];

    for (const ch of str) {
        const idx = B32_ALPHABET.indexOf(ch);
        if (idx === -1) throw new Error(`Invalid character "${ch}" in board code.`);
        value = (value << 5) | idx;
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 0xff);
            bits -= 8;
        }
    }
    return bytes;
}

const LEGACY_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

function decodeLegacyBase62(trimmed) {
    const chunks = trimmed.split("-").filter(Boolean);
    if (chunks.length === 0) throw new Error("Invalid board code.");

    const ids = chunks.map((chunk) => {
        let num = 0;
        for (let i = 0; i < chunk.length; i++) {
            const idx = LEGACY_ALPHABET.indexOf(chunk[i]);
            if (idx === -1) throw new Error("Invalid board code — check for typos.");
            num = num * LEGACY_ALPHABET.length + idx;
        }
        if (!Number.isSafeInteger(num) || num <= 0) throw new Error("Invalid board code.");
        return { type: "anime", id: String(num) };
    });

    const entries = normalizeEntries(ids, BOARD_SIZES.medium.count).map(({ type, id }) => ({
        type,
        id,
    }));

    return {
        mode: "random",
        size: "medium",
        sizeConfig: BOARD_SIZES.medium,
        seed: 1337,
        entries,
        customPicks: null,
        animeIds: entries.map((e) => e.id),
    };
}

function decodeBase32GwCode(upper) {
    const cleaned = upper
        .slice(3)
        .replace(/[\s-]/g, "")
        .replace(/O/g, "0")
        .replace(/[IL]/g, "1");

    if (cleaned.length < 6) {
        throw new Error("Board code is too short — check for missing characters.");
    }

    const bytes = base32ToBytes(cleaned);
    if (bytes.length < 5) throw new Error("Invalid board code.");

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

            const countRes = decodeVarint(body, idx);
            idx = countRes.nextIdx;
            const indices = [];
            for (let k = 0; k < countRes.value; k++) {
                const charRes = decodeVarint(body, idx);
                idx = charRes.nextIdx;
                indices.push(charRes.value);
            }
            customPicks.push({ type, id: String(id), indices });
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
            decodedEntries.push({ type: "anime", id: String(value) });
        } else {
            const type = value % 2 === 1 ? "game" : "anime";
            decodedEntries.push({ type, id: String(Math.floor(value / 2)) });
        }
    }

    const entries = normalizeEntries(decodedEntries, sizeConfig.count).map(({ type, id }) => ({
        type,
        id,
    }));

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

export function decodeBoardCode(rawCode) {
    const extracted = extractCodeFromInput(rawCode);
    if (!extracted) {
        throw new Error("Please enter a board code or invite link.");
    }

    if (extracted.startsWith("GW.") || extracted.startsWith("gw.")) {
        return decodeV4Code(extracted);
    }

    const upper = extracted.toUpperCase();
    if (upper.startsWith("GW-")) {
        return decodeBase32GwCode(upper);
    }

    return decodeLegacyBase62(extracted);
}
