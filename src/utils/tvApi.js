const REQUEST_TIMEOUT_MS = 12000;

function createTimeoutSignal(externalSignal, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(
        () => controller.abort(new Error("Show API request timed out. Please try again.")),
        timeoutMs
    );

    const onAbort = () => {
        clearTimeout(timer);
        controller.abort(externalSignal.reason || new DOMException("Aborted", "AbortError"));
    };

    if (externalSignal) {
        if (externalSignal.aborted) onAbort();
        else externalSignal.addEventListener("abort", onAbort, { once: true });
    }

    return {
        signal: controller.signal,
        cleanup: () => {
            clearTimeout(timer);
            externalSignal?.removeEventListener("abort", onAbort);
        },
    };
}

async function fetchWithTimeout(url, { signal, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
    const { signal: combined, cleanup } = createTimeoutSignal(signal, timeoutMs);
    try {
        const res = await fetch(url, { signal: combined });
        if (!res.ok) throw new Error(`TVMaze API error (${res.status})`);
        return res;
    } catch (err) {
        if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
        if (combined.aborted && combined.reason instanceof Error) throw combined.reason;
        throw err;
    } finally {
        cleanup();
    }
}

/**
 * Searches TVMaze for either Cartoons ("cartoon") or live-action TV Shows ("show").
 */
export async function searchTv(query, kind = "show", { signal } = {}) {
    const trimmed = query.trim();
    if (!trimmed) return { results: [], hasNextPage: false };

    const res = await fetchWithTimeout(
        `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(trimmed)}`,
        { signal }
    );
    const raw = await res.json();

    const filtered = (Array.isArray(raw) ? raw : [])
        .map((item) => item?.show)
        .filter((show) => {
            if (!show?.id || !show?.name) return false;
            const isAnimation = show.type === "Animation";
            const isJapanese = show.language === "Japanese";

            if (kind === "cartoon") {
                return isAnimation && !isJapanese;
            }
            // Live-action scripted TV shows (exclude Talk Shows, Documentaries, Variety, News, Animation)
            return show.type === "Scripted" && !isAnimation;
        })
        .sort((a, b) => (b.weight || 0) - (a.weight || 0))
        .map((show) => ({
            type: kind,
            id: String(show.id),
            title: show.name,
            img: show.image?.medium || show.image?.original || "",
        }));

    return { results: filtered, hasNextPage: false };
}

export async function checkTvHasCharacters(showId) {
    const id = String(showId);
    try {
        const res = await fetchWithTimeout(`/api/tv/characters?ids=${encodeURIComponent(id)}`);
        const data = await res.json();
        const list = data?.byShow?.[id] || [];
        return { ok: list.length > 0, count: list.length };
    } catch {
        return { ok: false, count: 0 };
    }
}

export async function fetchTvCharacterPools(showIds, { signal } = {}) {
    const result = new Map();
    if (!showIds || showIds.length === 0) return result;

    const uniqueIds = [...new Set(showIds.map((id) => String(id)))];
    const res = await fetchWithTimeout(
        `/api/tv/characters?ids=${encodeURIComponent(uniqueIds.join(","))}`,
        { signal }
    );
    const data = await res.json();
    const byShow = data?.byShow || {};

    for (const id of uniqueIds) {
        const rawList = byShow[id] || [];
        const list = rawList
            .filter((c) => c?.name && c?.img)
            .map((c) => ({
                id: `tv-${id}-${c.id}`,
                name: c.name,
                img: c.img,
                fallbackImg: c.fallbackImg || c.img,
                favorites: c.favorites || 100,
                scoreType: c.scoreType || "uniform",
                role: "MAIN",
            }))
            .sort((a, b) => (b.favorites - a.favorites) || a.id.localeCompare(b.id));

        result.set(id, list);
    }

    return result;
}
