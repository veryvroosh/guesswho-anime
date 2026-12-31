import { Link, useNavigate } from "react-router";
import { useEffect, useRef, useState } from "react";
import "../styles/CreatePage.css";
import {
    BOARD_SIZES,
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

function SearchBar({ variant, placeholder, value, onChange, onSubmit, loading }) {
    const isGame = variant === "game";
    return (
        <form
            className={`search-form ${isGame ? "search-game" : "search-anime"}`}
            onSubmit={(e) => {
                e.preventDefault();
                onSubmit();
            }}
        >
            <span className={`search-kind-dot ${isGame ? "dot-game" : "dot-anime"}`} />
            <input
                type="text"
                placeholder={placeholder}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                aria-label={placeholder}
            />
            <button type="submit" disabled={loading || !value.trim()}>
                {loading ? "..." : "Search"}
            </button>
        </form>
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
    const [results, setResults] = useState([]);
    const [resultsType, setResultsType] = useState("anime");
    const [selected, setSelected] = useState([]);
    const [boardSize, setBoardSize] = useState("medium");

    const [animeQuery, setAnimeQuery] = useState("");
    const [gameQuery, setGameQuery] = useState("");
    const [activeQuery, setActiveQuery] = useState("");
    const [page, setPage] = useState(1);
    const [hasNextPage, setHasNextPage] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [loadingType, setLoadingType] = useState(null); // "anime" | "game" | null
    const [igdbConfigured, setIgdbConfigured] = useState(true);

    const [checkingKeys, setCheckingKeys] = useState(() => new Set());
    const [unavailableKeys, setUnavailableKeys] = useState(() => new Set());
    const [error, setError] = useState("");
    const [hasSearched, setHasSearched] = useState(false);
    const [code, setCode] = useState("");
    const [copied, setCopied] = useState(false);
    const abortRef = useRef(null);

    useEffect(() => {
        checkIgdbStatus().then(({ configured }) => setIgdbConfigured(configured));
        return () => abortRef.current?.abort();
    }, []);

    const sizeConfig = getBoardSizeConfig(boardSize);
    const selectedKeys = new Set(selected.map(entryKey));
    const overLimit = selected.length > sizeConfig.count;

    const handleAnimeSearch = async () => {
        const trimmed = animeQuery.trim();
        if (!trimmed) return;

        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        setLoadingType("anime");
        setResultsType("anime");
        setActiveQuery(trimmed);
        setPage(1);
        setHasNextPage(false);
        setError("");
        setHasSearched(true);

        try {
            const { results: pageResults, hasNextPage: more } = await searchAnime(trimmed, {
                page: 1,
                signal: controller.signal,
            });
            setResults(pageResults);
            setHasNextPage(more);
        } catch (err) {
            if (err.name === "AbortError") return;
            setError(err.message || "Failed to search anime. Try again.");
            setResults([]);
        } finally {
            if (!controller.signal.aborted) {
                setLoadingType(null);
            }
        }
    };

    const handleGameSearch = async () => {
        const trimmed = gameQuery.trim();
        if (!trimmed) return;

        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        setLoadingType("game");
        setResultsType("game");
        setActiveQuery(trimmed);
        setPage(1);
        setHasNextPage(false);
        setError("");
        setHasSearched(true);

        try {
            const {
                results: gameResults,
                hasNextPage: more,
                igdbConfigured: configured,
            } = await searchGames(trimmed, { page: 1, signal: controller.signal });
            setIgdbConfigured(configured);
            setResults(gameResults);
            setHasNextPage(more);
        } catch (err) {
            if (err.name === "AbortError") return;
            setError(err.message || "Failed to search video games. Try again.");
            setResults([]);
        } finally {
            if (!controller.signal.aborted) {
                setLoadingType(null);
            }
        }
    };

    const handleLoadMore = async () => {
        if (!hasNextPage || loadingMore || !activeQuery) return;
        const nextPage = page + 1;
        setLoadingMore(true);
        setError("");

        try {
            const res =
                resultsType === "game"
                    ? await searchGames(activeQuery, { page: nextPage })
                    : await searchAnime(activeQuery, { page: nextPage });

            setResults((prev) => {
                const seen = new Set(prev.map(entryKey));
                const fresh = res.results.filter((item) => !seen.has(entryKey(item)));
                return [...prev, ...fresh];
            });
            setPage(nextPage);
            setHasNextPage(res.hasNextPage);
        } catch (err) {
            setError(err.message || "Failed to load more results.");
        } finally {
            setLoadingMore(false);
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
        setCopied(false);
    };

    const handleRemove = (item) => {
        const target = entryKey(item);
        setSelected((prev) => prev.filter((x) => entryKey(x) !== target));
        setCode("");
        setCopied(false);
    };

    const handleClearAll = () => {
        setSelected([]);
        setCode("");
        setCopied(false);
    };

    const handleQuickTestPreset = () => {
        setSelected((prev) => {
            const existing = new Set(prev.map(entryKey));
            const additions = QUICK_TEST_PRESET.filter((a) => !existing.has(entryKey(a)));
            return [...prev, ...additions].slice(0, sizeConfig.count);
        });
        setCode("");
        setCopied(false);
    };

    const handleSizeChange = (nextSize) => {
        setBoardSize(nextSize);
        setCode("");
        setCopied(false);
    };

    const handleCodeCreation = () => {
        if (selected.length === 0 || overLimit) return;
        const generated = encodeBoardCode(selected, {
            size: boardSize,
            seed: generateRandomSeed(),
        });
        setCode(generated);
        setCopied(false);
    };

    const handleCopyCode = async () => {
        if (!code) return;
        try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            setError("Could not copy automatically — select and copy the code manually.");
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

    return (
        <div id="createpage">
            <header id="create-header">
                <Link to="/" className="brand-link">
                    Guess Who? <span>Anime &amp; Games</span>
                </Link>

                <div className="dual-search-bars">
                    <SearchBar
                        variant="anime"
                        placeholder="Search anime..."
                        value={animeQuery}
                        onChange={setAnimeQuery}
                        onSubmit={handleAnimeSearch}
                        loading={loadingType === "anime"}
                    />
                    <SearchBar
                        variant="game"
                        placeholder="Search video games..."
                        value={gameQuery}
                        onChange={setGameQuery}
                        onSubmit={handleGameSearch}
                        loading={loadingType === "game"}
                    />
                </div>

                <Link to="/play" className="nav-btn">
                    Play Board
                </Link>
            </header>

            <main id="search-results-section">
                {error && <div className="status-banner error">{error}</div>}

                {resultsType === "game" && !igdbConfigured && (
                    <div className="status-banner info">
                        Built-in live games work out of the box:{" "}
                        <strong>VALORANT</strong>, <strong>League of Legends</strong>, and{" "}
                        <strong>Overwatch 2</strong>. Add free Twitch/IGDB keys to{" "}
                        <code>.env.local</code> (see <code>.env.example</code>) to search all
                        250,000+ video games.
                    </div>
                )}

                {loadingType ? (
                    <div className="empty-state">
                        Searching {loadingType === "game" ? "video games" : "anime"}...
                    </div>
                ) : results.length === 0 ? (
                    <div className="empty-state">
                        {hasSearched
                            ? `No ${resultsType === "game" ? "video games" : "anime"} found. Try a different title.`
                            : "Search for anime or video games above — mix and match both on the same board!"}
                    </div>
                ) : (
                    <>
                        <div className="results-section-header">
                            <TypeTag type={resultsType} />
                            <span>
                                {resultsType === "game" ? "Video Game Results" : "Anime Results"}
                            </span>
                        </div>
                        <div id="search-results">
                            {results.map((item) => {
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
                        {hasNextPage && (
                            <div className="load-more-wrap">
                                <button
                                    type="button"
                                    className="load-more-btn"
                                    onClick={handleLoadMore}
                                    disabled={loadingMore}
                                >
                                    {loadingMore ? "Loading more..." : "Load More Results"}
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
                        onClick={handleCodeCreation}
                        disabled={selected.length === 0 || overLimit}
                    >
                        {code ? "Re-roll New Code" : "Generate Code"}
                    </button>

                    {code && (
                        <div className="code-output-box">
                            <span className="code-label">Share this code with your friend:</span>
                            <code className="code-value">{code}</code>
                            <div className="code-actions">
                                <button type="button" onClick={handleCopyCode}>
                                    {copied ? "Copied!" : "Copy Code"}
                                </button>
                                <button type="button" className="primary-btn" onClick={handlePlayNow}>
                                    Play Board →
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </aside>
        </div>
    );
}

export default CreateGame;
