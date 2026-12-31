// Crockford Base32 (no confusing I, L, O, U) for clean game-like codes: GW-XXXX-XXXX-...
const B32_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_VERSION = 1;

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
    let n = num >>> 0;
    while (n >= 0x80) {
        out.push((n & 0x7f) | 0x80);
        n >>>= 7;
    }
    out.push(n);
}

function decodeVarint(bytes, startIdx) {
    let result = 0;
    let shift = 0;
    let idx = startIdx;

    while (idx < bytes.length) {
        const byte = bytes[idx++];
        result += (byte & 0x7f) * 2 ** shift;
        if ((byte & 0x80) === 0) {
            return { value: result, nextIdx: idx };
        }
        shift += 7;
        if (shift > 35) {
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

export function encodeBoardCode(ids, { size = "medium", seed = generateRandomSeed() } = {}) {
    const sizeCfg = getBoardSizeConfig(size);
    const uniqueIds = [
        ...new Set(
            ids
                .map((id) => parseInt(id, 10))
                .filter((n) => Number.isFinite(n) && n > 0)
        ),
    ].slice(0, sizeCfg.count);

    if (uniqueIds.length === 0) return "";

    const safeSeed = seed & 0xffff;
    const header = ((CODE_VERSION & 0x0f) << 4) | (sizeCfg.codeId & 0x0f);
    const rawBody = [header];

    for (const id of uniqueIds) {
        encodeVarint(id, rawBody);
    }

    const maskedBody = xorMaskWithSeed(rawBody, safeSeed);
    const payload = [(safeSeed >>> 8) & 0xff, safeSeed & 0xff, ...maskedBody];
    payload.push(computeChecksum(payload));
    return formatCodeGroups(bytesToBase32(payload));
}

// Legacy base-62 decoder so any older shared codes (e.g. "cTW-k") still work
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
        return String(num);
    });

    const unique = [...new Set(ids)];
    return {
        size: "medium",
        sizeConfig: BOARD_SIZES.medium,
        seed: 1337,
        animeIds: unique.slice(0, BOARD_SIZES.medium.count),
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

    if (version !== CODE_VERSION || !SIZE_BY_CODE_ID[sizeCodeId]) {
        throw new Error("Unsupported board code version.");
    }

    const sizeConfig = SIZE_BY_CODE_ID[sizeCodeId];

    const ids = [];
    let idx = 1;
    while (idx < body.length) {
        const { value, nextIdx } = decodeVarint(body, idx);
        idx = nextIdx;
        if (value <= 0) {
            throw new Error("Corrupted anime ID in board code.");
        }
        ids.push(String(value));
    }

    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length === 0) {
        throw new Error("Board code has no anime selected.");
    }
    if (uniqueIds.length > sizeConfig.count) {
        throw new Error(`Board code has too many animes for ${sizeConfig.label} size.`);
    }

    return {
        size: sizeConfig.key,
        sizeConfig,
        seed,
        animeIds: uniqueIds,
    };
}
