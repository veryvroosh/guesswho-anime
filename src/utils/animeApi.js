import { BOARD_SIZE } from "./boardCode.js";

const ANILIST_URL = "https://graphql.anilist.co";
const REQUEST_TIMEOUT_MS = 12000;

const SEARCH_QUERY = `
query ($search: String) {
  Page(perPage: 12) {
    media(search: $search, type: ANIME, sort: [POPULARITY_DESC]) {
      id
      idMal
      title {
        english
        romaji
      }
      coverImage {
        large
        medium
      }
      favourites
    }
  }
}
`;

const CHARACTERS_QUERY = `
query ($ids: [Int]) {
  Page(perPage: 24) {
    media(idMal_in: $ids, type: ANIME) {
      idMal
      characters(sort: [FAVOURITES_DESC], perPage: 25) {
        nodes {
          id
          name {
            full
          }
          image {
            large
            medium
          }
          favourites
        }
      }
    }
  }
}
`;

function createCombinedSignal(externalSignal, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(
        () => controller.abort(new Error("Request timed out. Please try again.")),
        timeoutMs
    );

    const onExternalAbort = () => {
        clearTimeout(timer);
        controller.abort(externalSignal.reason || new DOMException("Aborted", "AbortError"));
    };

    if (externalSignal) {
        if (externalSignal.aborted) {
            onExternalAbort();
        } else {
            externalSignal.addEventListener("abort", onExternalAbort, { once: true });
        }
    }

    return {
        signal: controller.signal,
        cleanup: () => {
            clearTimeout(timer);
            externalSignal?.removeEventListener("abort", onExternalAbort);
        },
    };
}

async function postAniList(query, variables, { signal } = {}) {
    const { signal: combinedSignal, cleanup } = createCombinedSignal(signal, REQUEST_TIMEOUT_MS);

    try {
        const res = await fetch(ANILIST_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
            },
            body: JSON.stringify({ query, variables }),
            signal: combinedSignal,
        });

        if (res.status === 429) {
            throw new Error("AniList API rate limit reached. Wait a few seconds and try again.");
        }

        if (!res.ok) {
            throw new Error(`AniList API error (${res.status})`);
        }

        const json = await res.json();
        if (json.errors?.length) {
            throw new Error(json.errors[0].message || "AniList API error");
        }

        return json.data;
    } catch (err) {
        if (signal?.aborted) {
            throw new DOMException("Aborted", "AbortError");
        }
        if (combinedSignal.aborted && combinedSignal.reason instanceof Error) {
            throw combinedSignal.reason;
        }
        throw err;
    } finally {
        cleanup();
    }
}

export function shuffleArray(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

export async function searchAnime(query, { signal } = {}) {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const data = await postAniList(SEARCH_QUERY, { search: trimmed }, { signal });
    const media = data?.Page?.media || [];

    return media
        .filter((item) => item.idMal != null)
        .slice(0, 9)
        .map((item) => ({
            id: String(item.idMal),
            title: item.title?.english || item.title?.romaji || "Untitled",
            img: item.coverImage?.large || item.coverImage?.medium || "",
        }));
}

export async function fetchBoardCharacters(animeIds, { boardSize = BOARD_SIZE, signal } = {}) {
    const numericIds = animeIds.map((id) => parseInt(id, 10)).filter((n) => Number.isFinite(n));
    if (numericIds.length === 0) return [];

    const data = await postAniList(CHARACTERS_QUERY, { ids: numericIds }, { signal });
    const mediaList = data?.Page?.media || [];

    // Preserve exact order of animeIds so both players deterministically get the exact same 24 characters
    const byMalId = new Map(mediaList.map((m) => [m.idMal, m]));
    const perAnimeLists = numericIds.map((malId) => {
        const nodes = byMalId.get(malId)?.characters?.nodes || [];
        return nodes.map((char) => ({
            id: char.id,
            name: char.name?.full || "Unknown",
            img: char.image?.large || char.image?.medium || "",
            favorites: char.favourites || 0,
        }));
    });

    const count = numericIds.length;
    const baseQuota = Math.floor(boardSize / count);
    const remainder = boardSize % count;

    const picked = [];
    const seenIds = new Set();
    const leftovers = [];

    perAnimeLists.forEach((list, idx) => {
        const quota = baseQuota + (idx < remainder ? 1 : 0);
        let taken = 0;

        for (const char of list) {
            if (seenIds.has(char.id)) continue;
            if (taken < quota) {
                seenIds.add(char.id);
                picked.push(char);
                taken++;
            } else {
                leftovers.push(char);
            }
        }
    });

    if (picked.length < boardSize && leftovers.length > 0) {
        leftovers.sort((a, b) => b.favorites - a.favorites);
        for (const char of leftovers) {
            if (picked.length >= boardSize) break;
            if (seenIds.has(char.id)) continue;
            seenIds.add(char.id);
            picked.push(char);
        }
    }

    return shuffleArray(picked);
}
