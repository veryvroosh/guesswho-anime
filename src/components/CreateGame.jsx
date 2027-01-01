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
import { checkTvHasCharacters, searchTv } from "../utils/tvApi.js";

const SIZE_LIST = [BOARD_SIZES.small, BOARD_SIZES.medium, BOARD_SIZES.large];

const TAB_CONFIG = [
    {
        key: "anime",
        label: "Anime",
        placeholder: "Search anime...",
        emptyPrompt: "Search for an anime to add it to your board.",
        resultsTitle: "Anime Results",
        noun: "anime",
    },
    {
        key: "game",
        label: "Games",
        placeholder: "Search video games...",
        emptyPrompt: "Search for a video game to add it to your board.",
        resultsTitle: "Video Game Results",
        noun: "video games",
    },
    {
        key: "cartoon",
        label: "Cartoons",
        placeholder: "Search cartoons...",
        emptyPrompt: "Search for a cartoon to add it to your board.",
        resultsTitle: "Cartoon Results",
        noun: "cartoons",
    },
    {
        key: "show",
        label: "Shows",
        placeholder: "Search shows...",
        emptyPrompt: "Search for a show to add it to your board.",
        resultsTitle: "TV Show Results",
        noun: "shows",
    },
];

const TAB_BY_KEY = Object.fromEntries(TAB_CONFIG.map((t) => [t.key, t]));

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
    const [activeTab, setActiveTab] = useState("anime"); // "anime" | "game" | "cartoon" | "show"
    const [tabs, setTabs] = useState(() => ({
        anime: createEmptyTabState(),
        game: createEmptyTabState(),
        cartoon: createEmptyTabState(),
        show: createEmptyTabState(),
    }));

    const [selected, setSelected] = useState([]);
    const [boardSize, setBoardSize] = useState("medium");
    const [igdbConfigured, setIgdbConfigured] = useState(true);
    const [checkingKeys, setCheckingKeys] = useState(() => new Set());
    const [unavailableKeys, setUnavailableKeys] = useState(() => new Set());
    const [code, setCode] = useState("");
    const [copiedWhat, setCopiedWhat] = useState(""); // "link" | "code" | ""
    const [showBuildPrompt, setShowBuildPrompt] = useState(false);

    const abortRef = useRef({ anime: null, game: null, cartoon: null, show: null });
    const searchInputRef = useRef(null);

    useEffect(() => {
        checkIgdbStatus().then(({ configured }) => setIgdbConfigured(configured));
        const controllers = abortRef.current;
        return () => {
            controllers.anime?.abort();
            controllers.game?.abort();
            controllers.cartoon?.abort();
            controllers.show?.abort();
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
            } else if (tabKey === "cartoon" || tabKey === "show") {
                const { results: tvResults, hasNextPage: more } = await searchTv(trimmed, tabKey, {
                    signal: controller.signal,
                });
                updateTab(tabKey, { results: tvResults, hasNextPage: more });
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
                error: err.message || `Failed to search ${TAB_BY_KEY[tabKey].noun}.`,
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

        if (item.type === "game" || item.type === "cartoon" || item.type === "show") {
            setCheckingKeys((prev) => new Set(prev).add(key));
            const { ok } =
                item.type === "game"
                    ? await checkGameHasCharacters(item.id)
                    : await checkTvHasCharacters(item.id);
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

    const tabMeta = TAB_BY_KEY[activeTab];
    const isGameTab = activeTab === "game";

    return (
        <div id="createpage">
            <header id="create-header">
                <Link to="/" className="brand-link">
                    Guess Who?<span className="title-star">*</span>
                </Link>

                <div className="unified-search-group">
                    <div className="mode-switcher" role="tablist" aria-label="Search category">
                        {TAB_CONFIG.map((t) => (
                            <button
                                key={t.key}
                                type="button"
                                role="tab"
                                aria-selected={activeTab === t.key}
                                className={`mode-tab ${activeTab === t.key ? "active" : ""}`}
                                onClick={() => handleTabSwitch(t.key)}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>

                    <form className="search-form" onSubmit={handleSearch}>
                        <input
                            ref={searchInputRef}
                            type="text"
                            placeholder={tabMeta.placeholder}
                            value={current.query}
                            onChange={(e) => updateTab(activeTab, { query: e.target.value })}
                            aria-label={tabMeta.placeholder}
                        />
                        <button
                            type="submit"
                            className="search-submit-anime"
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
                    <div className="empty-state">Searching {tabMeta.noun}...</div>
                ) : current.results.length === 0 ? (
                    <div className="empty-state">
                        {current.hasSearched
                            ? `No ${tabMeta.noun} found. Try a different title.`
                            : tabMeta.emptyPrompt}
                    </div>
                ) : (
                    <>
                        <div className="results-section-header">
                            <span>
                                {tabMeta.resultsTitle} ({current.results.length})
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
                                    {s.cols}×{s.rows}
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
                    {selected.length > 0 && (
                        <button type="button" className="text-btn" onClick={handleClearAll}>
                            Clear
                        </button>
                    )}
                </div>

                <div id="selected-div">
                    {selected.length === 0 ? (
                        <p className="selected-empty-msg">
                            Add at least 1 title to generate a board code.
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
                        <h2>Board Mode</h2>
                        <div className="build-mode-grid">
                            <button
                                type="button"
                                className="build-mode-card build-mode-random"
                                onClick={handleRandomBoard}
                            >
                                <strong>Random</strong>
                                <span>Auto-pick characters</span>
                            </button>
                            <button
                                type="button"
                                className="build-mode-card build-mode-custom"
                                onClick={handleCustomBoard}
                            >
                                <strong>Custom</strong>
                                <span>Pick characters yourself</span>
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
