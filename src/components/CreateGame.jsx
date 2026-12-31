import { Link, useNavigate } from "react-router";
import { useEffect, useRef, useState } from "react";
import "../styles/CreatePage.css";
import {
    BOARD_SIZES,
    buildInviteUrl,
    encodeBoardCode,
    generateRandomSeed,
    getBoardSizeConfig,
} from "../utils/boardCode.js";
import { searchAnime } from "../utils/animeApi.js";
import { checkGameHasCharacters, checkIgdbStatus, searchGames } from "../utils/gameApi.js";

const SIZE_LIST = [BOARD_SIZES.small, BOARD_SIZES.medium, BOARD_SIZES.large];

const QUICK_TEST_PRESET = [
    {
        type: "anime",
        id: "49596",
        title: "BLUE LOCK",
        img: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx137822-U8naszP96vzC.png",
    },
    {
        type: "anime",
        id: "37521",
        title: "Vinland Saga",
        img: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx101348-2fhDFPCuMNiz.jpg",
    },
    {
        type: "anime",
        id: "16498",
        title: "Attack on Titan",
        img: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx16498-buvcRTBx4NSm.jpg",
    },
    {
        type: "anime",
        id: "61990",
        title: "Cyberpunk: Edgerunners 2",
        img: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx195539-4LdfmKIHzuxr.png",
    },
];

function createEmptyTabState() {
    return {
        query: "",
        activeQuery: "",
        results: [],
        page: 1,
        hasNextPage: false,
        hasSearched: false,
        loading: false,
        loadingMore: false,
        error: "",
    };
}

function entryKey(item) {
    return `${item.type}:${item.id}`;
}

function TypeTag({ type }) {
    const isGame = type === "game";
    return (
        <span className={`media-tag ${isGame ? "tag-game" : "tag-anime"}`}>
            <span className="tag-dot" />
            {isGame ? "Game" : "Anime"}
        </span>
    );
}

function ResultCard({ item, isSelected, isChecking, isUnavailable, disabled, onSelect }) {
    let label = "Add";
    if (isSelected) label = "Added";
    else if (isChecking) label = "Checking characters...";
    else if (isUnavailable) label = "No characters found";

    return (
        <div
            className={`anime-card ${isSelected ? "is-selected" : ""} ${isUnavailable ? "is-unavailable" : ""}`}
        >
            <div className="anime-name-img">
                {item.img ? (
                    <img src={item.img} alt={item.title} loading="lazy" />
                ) : (
                    <div className="img-fallback">No image</div>
                )}
                <div className="anime-info-col">
                    <TypeTag type={item.type} />
                    <div className="anime-title">{item.title}</div>
                </div>
            </div>
            <button
                type="button"
                className={isUnavailable ? "unavailable-btn" : ""}
                onClick={onSelect}
                disabled={isSelected || isChecking || isUnavailable || disabled}
            >
                {label}
            </button>
        </div>
    );
}

function SelectedCard({ item, onRemove }) {
    return (
        <div className="selected-card">
            <div className="selected-card-info">
                {item.img && <img src={item.img} alt={item.title} />}
                <div className="selected-card-text">
                    <span className="selected-card-title" title={item.title}>
                        {item.title}
                    </span>
                    <TypeTag type={item.type} />
                </div>
            </div>
            <button
                type="button"
                className="remove-btn"
                onClick={onRemove}
                aria-label={`Remove ${item.title}`}
                title="Remove"
            >
                ×
            </button>
        </div>
    );
}

function CreateGame() {
    const navigate = useNavigate();
    const [activeTab, setActiveTab] = useState("anime"); // "anime" | "game"
    const [tabs, setTabs] = useState(() => ({
        anime: createEmptyTabState(),
        game: createEmptyTabState(),
    }));

    const [selected, setSelected] = useState([]);
    const [boardSize, setBoardSize] = useState("medium");
    const [igdbConfigured, setIgdbConfigured] = useState(true);
    const [checkingKeys, setCheckingKeys] = useState(() => new Set());
    const [unavailableKeys, setUnavailableKeys] = useState(() => new Set());
    const [code, setCode] = useState("");
    const [copiedWhat, setCopiedWhat] = useState(""); // "link" | "code" | ""
    const [showBuildPrompt, setShowBuildPrompt] = useState(false);

    const abortRef = useRef({ anime: null, game: null });
    const searchInputRef = useRef(null);

    useEffect(() => {
        checkIgdbStatus().then(({ configured }) => setIgdbConfigured(configured));
        const controllers = abortRef.current;
        return () => {
            controllers.anime?.abort();
            controllers.game?.abort();
        };
    }, []);

    const current = tabs[activeTab];
    const sizeConfig = getBoardSizeConfig(boardSize);
    const selectedKeys = new Set(selected.map(entryKey));
    const overLimit = selected.length > sizeConfig.count;

    const updateTab = (tabKey, patch) => {
        setTabs((prev) => ({
            ...prev,
            [tabKey]: {
                ...prev[tabKey],
                ...(typeof patch === "function" ? patch(prev[tabKey]) : patch),
            },
        }));
    };

    const handleTabSwitch = (nextTab) => {
        setActiveTab(nextTab);
        searchInputRef.current?.focus();
    };

    const handleSearch = async (e) => {
        e?.preventDefault();
        const tabKey = activeTab;
        const trimmed = tabs[tabKey].query.trim();
        if (!trimmed) return;

        abortRef.current[tabKey]?.abort();
        const controller = new AbortController();
        abortRef.current[tabKey] = controller;

        updateTab(tabKey, {
            loading: true,
            error: "",
            hasSearched: true,
            activeQuery: trimmed,
            page: 1,
            hasNextPage: false,
        });

        try {
            if (tabKey === "game") {
                const {
                    results: gameResults,
                    hasNextPage: more,
                    igdbConfigured: configured,
                } = await searchGames(trimmed, { page: 1, signal: controller.signal });
                setIgdbConfigured(configured);
                updateTab(tabKey, { results: gameResults, hasNextPage: more });
            } else {
                const { results: animeResults, hasNextPage: more } = await searchAnime(trimmed, {
                    page: 1,
                    signal: controller.signal,
                });
                updateTab(tabKey, { results: animeResults, hasNextPage: more });
            }
        } catch (err) {
            if (err.name === "AbortError") return;
            updateTab(tabKey, {
                error: err.message || `Failed to search ${tabKey === "game" ? "video games" : "anime"}.`,
                results: [],
            });
        } finally {
            if (!controller.signal.aborted) {
                updateTab(tabKey, { loading: false });
            }
        }
    };

    const handleLoadMore = async () => {
        const tabKey = activeTab;
        const tab = tabs[tabKey];
        if (!tab.hasNextPage || tab.loadingMore || !tab.activeQuery) return;

        const nextPage = tab.page + 1;
        updateTab(tabKey, { loadingMore: true, error: "" });

        try {
            const res =
                tabKey === "game"
                    ? await searchGames(tab.activeQuery, { page: nextPage })
                    : await searchAnime(tab.activeQuery, { page: nextPage });

            updateTab(tabKey, (prev) => {
                const seen = new Set(prev.results.map(entryKey));
                const fresh = res.results.filter((item) => !seen.has(entryKey(item)));
                return {
                    results: [...prev.results, ...fresh],
                    page: nextPage,
                    hasNextPage: res.hasNextPage,
                };
            });
        } catch (err) {
            updateTab(tabKey, { error: err.message || "Failed to load more results." });
        } finally {
            updateTab(tabKey, { loadingMore: false });
        }
    };

    const handleSelect = async (item) => {
        const key = entryKey(item);
        if (
            selectedKeys.has(key) ||
            selected.length >= sizeConfig.count ||
            checkingKeys.has(key) ||
            unavailableKeys.has(key)
        ) {
            return;
        }

        if (item.type === "game") {
            setCheckingKeys((prev) => new Set(prev).add(key));
            const { ok } = await checkGameHasCharacters(item.id);
            setCheckingKeys((prev) => {
                const next = new Set(prev);
                next.delete(key);
                return next;
            });

            if (!ok) {
                setUnavailableKeys((prev) => new Set(prev).add(key));
                return;
            }
        }

        setSelected((prev) => {
            if (prev.some((x) => entryKey(x) === key) || prev.length >= sizeConfig.count) {
                return prev;
            }
            return [...prev, item];
        });
        setCode("");
        setCopiedWhat("");
    };

    const handleRemove = (item) => {
        const target = entryKey(item);
        setSelected((prev) => prev.filter((x) => entryKey(x) !== target));
        setCode("");
        setCopiedWhat("");
    };

    const handleClearAll = () => {
        setSelected([]);
        setCode("");
        setCopiedWhat("");
    };

    const handleQuickTestPreset = () => {
        setSelected((prev) => {
            const existing = new Set(prev.map(entryKey));
            const additions = QUICK_TEST_PRESET.filter((a) => !existing.has(entryKey(a)));
            return [...prev, ...additions].slice(0, sizeConfig.count);
        });
        setCode("");
        setCopiedWhat("");
    };

    const handleSizeChange = (nextSize) => {
        setBoardSize(nextSize);
        setCode("");
        setCopiedWhat("");
    };

    const handleRandomBoard = () => {
        if (selected.length === 0 || overLimit) return;
        const generated = encodeBoardCode(selected, {
            size: boardSize,
            seed: generateRandomSeed(),
        });
        setCode(generated);
        setCopiedWhat("");
        setShowBuildPrompt(false);
    };

    const handleCustomBoard = () => {
        if (selected.length === 0 || overLimit) return;
        setShowBuildPrompt(false);
        navigate("/custom", { state: { selected, boardSize } });
    };

    const handleCopy = async (kind) => {
        if (!code) return;
        const text = kind === "link" ? buildInviteUrl(code) : code;
        try {
            await navigator.clipboard.writeText(text);
            setCopiedWhat(kind);
            setTimeout(() => setCopiedWhat(""), 2000);
        } catch {
            updateTab(activeTab, {
                error: "Could not copy automatically — select and copy manually.",
            });
        }
    };

    const handlePlayNow = () => {
        if (selected.length === 0 || overLimit) return;
        const boardCode =
            code ||
            encodeBoardCode(selected, {
                size: boardSize,
                seed: generateRandomSeed(),
            });
        if (!boardCode) return;
        navigate(`/play?code=${encodeURIComponent(boardCode)}`);
    };

    const isGameTab = activeTab === "game";

    return (
        <div id="createpage">
            <header id="create-header">
                <Link to="/" className="brand-link">
                    Guess Who? <span>Anime &amp; Games</span>
                </Link>

                <div className="unified-search-group">
                    <div className="mode-switcher" role="tablist" aria-label="Search category">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={!isGameTab}
                            className={`mode-tab mode-tab-anime ${!isGameTab ? "active" : ""}`}
                            onClick={() => handleTabSwitch("anime")}
                        >
                            <span className="search-kind-dot dot-anime" />
                            Anime
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={isGameTab}
                            className={`mode-tab mode-tab-game ${isGameTab ? "active" : ""}`}
                            onClick={() => handleTabSwitch("game")}
                        >
                            <span className="search-kind-dot dot-game" />
                            Games
                        </button>
                    </div>

                    <form
                        className={`search-form ${isGameTab ? "search-game" : "search-anime"}`}
                        onSubmit={handleSearch}
                    >
                        <input
                            ref={searchInputRef}
                            type="text"
                            placeholder={isGameTab ? "Search video games..." : "Search anime..."}
                            value={current.query}
                            onChange={(e) => updateTab(activeTab, { query: e.target.value })}
                            aria-label={isGameTab ? "Search video games" : "Search anime"}
                        />
                        <button
                            type="submit"
                            className={isGameTab ? "search-submit-game" : "search-submit-anime"}
                            disabled={current.loading || !current.query.trim()}
                        >
                            {current.loading ? "Searching..." : "Search"}
                        </button>
                    </form>
                </div>

                <Link to="/play" className="nav-btn">
                    Play Board
                </Link>
            </header>

            <main id="search-results-section">
                {current.error && <div className="status-banner error">{current.error}</div>}

                {isGameTab && !igdbConfigured && (
                    <div className="status-banner info">
                        Built-in live games work out of the box:{" "}
                        <strong>VALORANT</strong>, <strong>League of Legends</strong>, and{" "}
                        <strong>Overwatch 2</strong>. Add free Twitch/IGDB keys to{" "}
                        <code>.env.local</code> (see <code>.env.example</code>) to search all
                        250,000+ video games.
                    </div>
                )}

                {current.loading ? (
                    <div className="empty-state">
                        Searching {isGameTab ? "video games" : "anime"}...
                    </div>
                ) : current.results.length === 0 ? (
                    <div className="empty-state">
                        {current.hasSearched
                            ? `No ${isGameTab ? "video games" : "anime"} found. Try a different title.`
                            : isGameTab
                              ? "Search for any video game above and add it to your board."
                              : "Search for any anime above — or switch to Games to mix both on one board!"}
                    </div>
                ) : (
                    <>
                        <div className="results-section-header">
                            <TypeTag type={activeTab} />
                            <span>
                                {isGameTab ? "Video Game Results" : "Anime Results"} (
                                {current.results.length})
                            </span>
                        </div>
                        <div id="search-results">
                            {current.results.map((item) => {
                                const key = entryKey(item);
                                return (
                                    <ResultCard
                                        key={key}
                                        item={item}
                                        isSelected={selectedKeys.has(key)}
                                        isChecking={checkingKeys.has(key)}
                                        isUnavailable={unavailableKeys.has(key)}
                                        disabled={selected.length >= sizeConfig.count}
                                        onSelect={() => handleSelect(item)}
                                    />
                                );
                            })}
                        </div>
                        {current.hasNextPage && (
                            <div className="load-more-wrap">
                                <button
                                    type="button"
                                    className="load-more-btn"
                                    onClick={handleLoadMore}
                                    disabled={current.loadingMore}
                                >
                                    {current.loadingMore ? "Loading more..." : "Load More Results"}
                                </button>
                            </div>
                        )}
                    </>
                )}
            </main>

            <aside id="selected-animes">
                <div className="size-picker-section">
                    <span className="section-label">Board Size</span>
                    <div className="size-options" role="radiogroup" aria-label="Board size">
                        {SIZE_LIST.map((s) => (
                            <button
                                key={s.key}
                                type="button"
                                className={`size-option ${boardSize === s.key ? "active" : ""}`}
                                onClick={() => handleSizeChange(s.key)}
                                aria-pressed={boardSize === s.key}
                            >
                                <strong>{s.label}</strong>
                                <span>
                                    {s.cols}×{s.rows} ({s.count})
                                </span>
                            </button>
                        ))}
                    </div>
                    {overLimit && (
                        <p className="split-hint warn">
                            Remove {selected.length - sizeConfig.count} item(s) to fit{" "}
                            {sizeConfig.label}
                        </p>
                    )}
                </div>

                <div className="selected-header">
                    <h2>
                        Selected ({selected.length}/{sizeConfig.count})
                    </h2>
                    <div className="selected-header-actions">
                        <button
                            type="button"
                            className="preset-btn"
                            onClick={handleQuickTestPreset}
                            title="Add Blue Lock, Vinland Saga, Attack on Titan, and Cyberpunk: Edgerunners 2"
                        >
                            ⚡ Quick Test
                        </button>
                        {selected.length > 0 && (
                            <button type="button" className="text-btn" onClick={handleClearAll}>
                                Clear
                            </button>
                        )}
                    </div>
                </div>

                <div id="selected-div">
                    {selected.length === 0 ? (
                        <p className="muted-text">
                            Add at least 1 anime or video game to generate a board code.
                        </p>
                    ) : (
                        selected.map((item) => (
                            <SelectedCard
                                key={entryKey(item)}
                                item={item}
                                onRemove={() => handleRemove(item)}
                            />
                        ))
                    )}
                </div>

                <div id="create-code-div">
                    <button
                        type="button"
                        className="primary-btn"
                        onClick={() => setShowBuildPrompt(true)}
                        disabled={selected.length === 0 || overLimit}
                    >
                        {code ? "Build New Board" : "Create Board"}
                    </button>

                    {code && (
                        <div className="code-output-box">
                            <span className="code-label">Send the invite link or code to your friend:</span>
                            <code className="code-value">{code}</code>
                            <div className="code-actions">
                                <button type="button" onClick={() => handleCopy("link")}>
                                    {copiedWhat === "link" ? "Link Copied!" : "Copy Invite Link"}
                                </button>
                                <button type="button" onClick={() => handleCopy("code")}>
                                    {copiedWhat === "code" ? "Copied!" : "Copy Code"}
                                </button>
                            </div>
                            <button type="button" className="primary-btn" onClick={handlePlayNow}>
                                Play Board →
                            </button>
                        </div>
                    )}
                </div>
            </aside>

            {showBuildPrompt && (
                <div
                    className="build-modal-backdrop"
                    role="dialog"
                    aria-modal="true"
                    onClick={() => setShowBuildPrompt(false)}
                >
                    <div className="build-modal" onClick={(e) => e.stopPropagation()}>
                        <h2>Choose Board Mode</h2>
                        <p>
                            How do you want to build your {sizeConfig.label.toLowerCase()} (
                            {sizeConfig.count}-character) board?
                        </p>
                        <div className="build-mode-grid">
                            <button
                                type="button"
                                className="build-mode-card"
                                onClick={handleRandomBoard}
                            >
                                <strong>🎲 Random Board</strong>
                                <span>
                                    Auto-picks popular characters evenly with a shareable seed code.
                                </span>
                            </button>
                            <button
                                type="button"
                                className="build-mode-card build-mode-custom"
                                onClick={handleCustomBoard}
                            >
                                <strong>✨ Custom Board</strong>
                                <span>
                                    Browse every character from your picks and hand-choose the exact
                                    board.
                                </span>
                            </button>
                        </div>
                        <button
                            type="button"
                            className="text-btn"
                            onClick={() => setShowBuildPrompt(false)}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

export default CreateGame;
