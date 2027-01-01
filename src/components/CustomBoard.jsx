import { Link, useLocation, useNavigate } from "react-router";
import { useEffect, useMemo, useState } from "react";
import "../styles/CustomBoard.css";
import {
    buildInviteUrl,
    encodeCustomBoardCode,
    generateRandomSeed,
    getBoardSizeConfig,
} from "../utils/boardCode.js";
import { fetchAllCharacterPools } from "../utils/boardEngine.js";

function entryKey(item) {
    return `${item.type}:${item.id}`;
}

function CustomCharTile({ char, isPicked, disabled, onToggle }) {
    const [imgSrc, setImgSrc] = useState(char.img || char.fallbackImg || "");

    return (
        <button
            type="button"
            className={`custom-char-tile ${isPicked ? "is-picked" : ""}`}
            onClick={onToggle}
            disabled={disabled && !isPicked}
            aria-pressed={isPicked}
            title={char.name}
        >
            <div className="custom-char-img-wrap">
                {imgSrc ? (
                    <img
                        src={imgSrc}
                        alt={char.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() => {
                            if (char.fallbackImg && imgSrc !== char.fallbackImg) {
                                setImgSrc(char.fallbackImg);
                            } else {
                                setImgSrc("");
                            }
                        }}
                    />
                ) : (
                    <div className="custom-img-fallback">?</div>
                )}
                {isPicked && <span className="picked-check">✓</span>}
                <div className="custom-char-nameplate">
                    <span className="custom-char-name">{char.name}</span>
                </div>
            </div>
        </button>
    );
}

function CustomBoard() {
    const location = useLocation();
    const navigate = useNavigate();

    const state = location.state || {};
    const selected = useMemo(
        () => (Array.isArray(state.selected) ? state.selected : []),
        [state.selected]
    );
    const boardSize = state.boardSize || "medium";
    const sizeConfig = getBoardSizeConfig(boardSize);

    const [activeKey, setActiveKey] = useState(() =>
        selected.length > 0 ? entryKey(selected[0]) : ""
    );
    const [poolsByKey, setPoolsByKey] = useState(() => new Map());
    const [picksByKey, setPicksByKey] = useState(() => new Map()); // entryKey -> Set<number> (indices)
    const [filterText, setFilterText] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [generatedCode, setGeneratedCode] = useState("");
    const [copiedWhat, setCopiedWhat] = useState(""); // "link" | "code" | ""

    // Recommended equal split per anime/game
    const recommendedByKey = useMemo(() => {
        const map = new Map();
        if (selected.length === 0) return map;
        const base = Math.floor(sizeConfig.count / selected.length);
        const rem = sizeConfig.count % selected.length;
        selected.forEach((item, idx) => {
            map.set(entryKey(item), base + (idx < rem ? 1 : 0));
        });
        return map;
    }, [selected, sizeConfig.count]);

    useEffect(() => {
        if (selected.length === 0) {
            setLoading(false);
            return;
        }

        const controller = new AbortController();
        setLoading(true);
        setError("");

        fetchAllCharacterPools(selected, { allCharacters: true, signal: controller.signal })
            .then(({ animePools, gamePools, tvPools }) => {
                if (controller.signal.aborted) return;
                const map = new Map();
                for (const item of selected) {
                    const list =
                        item.type === "game"
                            ? gamePools.get(item.id) || []
                            : item.type === "cartoon" || item.type === "show"
                              ? tvPools.get(item.id) || []
                              : animePools.get(item.id) || [];
                    map.set(entryKey(item), list);
                }
                setPoolsByKey(map);
            })
            .catch((err) => {
                if (err.name === "AbortError") return;
                setError(err.message || "Failed to load character lists.");
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            });

        return () => controller.abort();
    }, [selected]);

    const totalPicked = useMemo(() => {
        let sum = 0;
        for (const set of picksByKey.values()) sum += set.size;
        return sum;
    }, [picksByKey]);

    const pickedNames = useMemo(() => {
        const names = new Set();
        for (const [key, idxSet] of picksByKey.entries()) {
            const list = poolsByKey.get(key) || [];
            for (const idx of idxSet) {
                const c = list[idx];
                if (c?.name) names.add(c.name.trim().toLowerCase());
            }
        }
        return names;
    }, [picksByKey, poolsByKey]);

    const spotsRemaining = sizeConfig.count - totalPicked;
    const isFull = spotsRemaining <= 0;

    const activeItem = selected.find((item) => entryKey(item) === activeKey) || selected[0];
    const activeChars = useMemo(() => {
        const list = poolsByKey.get(activeKey) || [];
        const q = filterText.trim().toLowerCase();
        return list
            .map((char, index) => ({ char, index }))
            .filter(({ char }) => !q || char.name.toLowerCase().includes(q));
    }, [poolsByKey, activeKey, filterText]);

    const toggleCharacter = (key, charIndex, charName) => {
        setGeneratedCode("");
        setCopiedWhat("");

        setPicksByKey((prev) => {
            const next = new Map(prev);
            const currentSet = new Set(next.get(key) || []);

            if (currentSet.has(charIndex)) {
                currentSet.delete(charIndex);
            } else {
                if (totalPicked >= sizeConfig.count) return prev;
                const normName = (charName || "").trim().toLowerCase();
                if (pickedNames.has(normName)) return prev;
                currentSet.add(charIndex);
            }

            if (currentSet.size === 0) next.delete(key);
            else next.set(key, currentSet);
            return next;
        });
    };

    const handleAutoFill = () => {
        if (spotsRemaining <= 0) return;
        setGeneratedCode("");
        setCopiedWhat("");

        const next = new Map();
        const usedNames = new Set(pickedNames);
        let count = totalPicked;

        for (const [k, s] of picksByKey.entries()) {
            next.set(k, new Set(s));
        }

        // Pass 1: fill each tab up to its recommended count
        for (const item of selected) {
            if (count >= sizeConfig.count) break;
            const key = entryKey(item);
            const rec = recommendedByKey.get(key) || 0;
            const set = next.get(key) || new Set();
            const list = poolsByKey.get(key) || [];

            for (let i = 0; i < list.length && set.size < rec && count < sizeConfig.count; i++) {
                if (set.has(i)) continue;
                const normName = list[i].name.trim().toLowerCase();
                if (usedNames.has(normName)) continue;
                set.add(i);
                usedNames.add(normName);
                count++;
            }
            if (set.size > 0) next.set(key, set);
        }

        // Pass 2: if still spots remaining, fill from any tab with remaining characters
        if (count < sizeConfig.count) {
            for (const item of selected) {
                if (count >= sizeConfig.count) break;
                const key = entryKey(item);
                const set = next.get(key) || new Set();
                const list = poolsByKey.get(key) || [];

                for (let i = 0; i < list.length && count < sizeConfig.count; i++) {
                    if (set.has(i)) continue;
                    const normName = list[i].name.trim().toLowerCase();
                    if (usedNames.has(normName)) continue;
                    set.add(i);
                    usedNames.add(normName);
                    count++;
                }
                if (set.size > 0) next.set(key, set);
            }
        }

        setPicksByKey(next);
    };

    const handleClearAll = () => {
        setPicksByKey(new Map());
        setGeneratedCode("");
        setCopiedWhat("");
    };

    const handleGenerateCode = () => {
        if (totalPicked !== sizeConfig.count) return;
        const customPicks = [];
        for (const item of selected) {
            const key = entryKey(item);
            const set = picksByKey.get(key);
            if (!set || set.size === 0) continue;
            customPicks.push({
                type: item.type,
                id: item.id,
                indices: [...set].sort((a, b) => a - b),
            });
        }

        const code = encodeCustomBoardCode(customPicks, {
            size: boardSize,
            seed: generateRandomSeed(),
        });
        setGeneratedCode(code);
        setCopiedWhat("");
    };

    const handleCopy = async (kind) => {
        if (!generatedCode) return;
        const text = kind === "link" ? buildInviteUrl(generatedCode) : generatedCode;
        try {
            await navigator.clipboard.writeText(text);
            setCopiedWhat(kind);
            setTimeout(() => setCopiedWhat(""), 2000);
        } catch {
            // Ignore clipboard failure
        }
    };

    if (selected.length === 0) {
        return (
            <div id="custom-board-page" className="custom-empty-page">
                <div className="custom-empty-box">
                    <h2>No anime or games selected</h2>
                    <p>Pick your anime and video games first before building a custom board.</p>
                    <Link to="/create" className="primary-btn btn-link">
                        ← Back to Create Game
                    </Link>
                </div>
            </div>
        );
    }

    const activeSet = picksByKey.get(activeKey) || new Set();
    const activeRec = recommendedByKey.get(activeKey) || 0;

    return (
        <div id="custom-board-page">
            <header id="custom-header">
                <div className="custom-header-left">
                    <Link to="/create" className="nav-btn">
                        ← Back
                    </Link>
                    <Link to="/" className="brand-link">
                        Guess Who?<span className="title-star">*</span>
                    </Link>
                </div>

                <div className="custom-progress-text">
                    <span className="custom-progress-fraction">
                        <strong>{totalPicked}</strong>/{sizeConfig.count}
                    </span>
                    <span className={isFull ? "spots-done" : "spots-left"}>
                        {isFull ? "ready" : `${spotsRemaining} left`}
                    </span>
                </div>

                <div className="custom-header-actions">
                    <button
                        type="button"
                        onClick={handleAutoFill}
                        disabled={loading || isFull}
                        title="Automatically fill the remaining spots evenly across your selected shows/games"
                    >
                        Auto-Fill Remaining
                    </button>
                    {totalPicked > 0 && (
                        <button type="button" className="text-btn" onClick={handleClearAll}>
                            Clear
                        </button>
                    )}
                    <button
                        type="button"
                        className="primary-btn"
                        disabled={loading || !isFull}
                        onClick={handleGenerateCode}
                    >
                        Generate Code
                    </button>
                </div>
            </header>

            <div className="custom-tabs-bar" role="tablist">
                {selected.map((item) => {
                    const key = entryKey(item);
                    const pickedCount = picksByKey.get(key)?.size || 0;
                    const recCount = recommendedByKey.get(key) || 0;
                    const isActive = key === activeKey;
                    const hitRec = pickedCount >= recCount && recCount > 0;

                    return (
                        <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            className={`source-tab ${isActive ? "active" : ""}`}
                            onClick={() => {
                                setActiveKey(key);
                                setFilterText("");
                            }}
                        >
                            {item.img && <img src={item.img} alt={item.title} />}
                            <span
                                className={`search-kind-dot ${item.type === "game" ? "dot-game" : "dot-anime"}`}
                            />
                            <span className="source-tab-title">{item.title}</span>
                            <span className={`source-tab-count ${hitRec ? "hit-rec" : ""}`}>
                                {pickedCount}/{recCount}
                            </span>
                        </button>
                    );
                })}
            </div>

            <main id="custom-main">
                {error && <div className="status-banner error">{error}</div>}

                {loading ? (
                    <div className="custom-loading">Loading all available characters...</div>
                ) : (
                    <>
                        <div className="custom-toolbar">
                            <div className="custom-toolbar-info">
                                <h2>{activeItem?.title}</h2>
                                <span
                                    className={`rec-inline ${activeSet.size >= activeRec && activeRec > 0 ? "is-met" : ""}`}
                                >
                                    {activeSet.size} / {activeRec} recommended
                                </span>
                            </div>
                            <input
                                type="text"
                                className="char-filter-input"
                                placeholder="Filter characters..."
                                value={filterText}
                                onChange={(e) => setFilterText(e.target.value)}
                            />
                        </div>

                        {activeChars.length === 0 ? (
                            <div className="custom-loading">
                                {filterText
                                    ? "No characters match your filter."
                                    : "No characters available for this entry."}
                            </div>
                        ) : (
                            <div className="custom-char-grid">
                                {activeChars.map(({ char, index }) => {
                                    const isPicked = activeSet.has(index);
                                    const duplicateNameElsewhere =
                                        !isPicked &&
                                        pickedNames.has(char.name.trim().toLowerCase());
                                    return (
                                        <CustomCharTile
                                            key={`${activeKey}-${index}`}
                                            char={char}
                                            isPicked={isPicked}
                                            disabled={isFull || duplicateNameElsewhere}
                                            onToggle={() =>
                                                toggleCharacter(activeKey, index, char.name)
                                            }
                                        />
                                    );
                                })}
                            </div>
                        )}
                    </>
                )}
            </main>

            {generatedCode && (
                <div className="custom-modal-backdrop" role="dialog" aria-modal="true">
                    <div className="custom-modal">
                        <h2>Board Ready</h2>
                        <p>Share code to start playing.</p>
                        <code className="custom-code-box">{generatedCode}</code>
                        <div className="custom-modal-actions">
                            <button
                                type="button"
                                className="yellow-btn"
                                onClick={() => handleCopy("link")}
                            >
                                {copiedWhat === "link" ? "Link Copied!" : "Copy Link"}
                            </button>
                            <button type="button" onClick={() => handleCopy("code")}>
                                {copiedWhat === "code" ? "Copied!" : "Copy Code"}
                            </button>
                        </div>
                        <button
                            type="button"
                            className="primary-btn"
                            onClick={() =>
                                navigate(`/play?code=${encodeURIComponent(generatedCode)}`)
                            }
                        >
                            Play Board →
                        </button>
                        <button
                            type="button"
                            className="text-btn"
                            onClick={() => setGeneratedCode("")}
                        >
                            Keep Editing
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

export default CustomBoard;
