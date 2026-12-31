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

const SIZE_LIST = [BOARD_SIZES.small, BOARD_SIZES.medium, BOARD_SIZES.large];

const QUICK_TEST_PRESET = [
    {
        id: "49596",
        title: "BLUE LOCK",
        img: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx137822-U8naszP96vzC.png",
    },
    {
        id: "37521",
        title: "Vinland Saga",
        img: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx101348-2fhDFPCuMNiz.jpg",
    },
    {
        id: "16498",
        title: "Attack on Titan",
        img: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx16498-buvcRTBx4NSm.jpg",
    },
    {
        id: "61990",
        title: "Cyberpunk: Edgerunners 2",
        img: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx195539-4LdfmKIHzuxr.png",
    },
];

function Search({ searchParams, setSearchParams, onSearch, loading }) {
    return (
        <form
            className="search-form"
            onSubmit={(e) => {
                e.preventDefault();
                onSearch();
            }}
        >
            <input
                type="text"
                placeholder="Search anime (e.g. Blue Lock, Naruto, Attack on Titan)..."
                value={searchParams}
                onChange={(e) => setSearchParams(e.target.value)}
                aria-label="Search anime"
            />
            <button type="submit" disabled={loading || !searchParams.trim()}>
                {loading ? "Searching..." : "Search"}
            </button>
        </form>
    );
}

function AnimeCard({ title, img, isSelected, disabled, onSelect }) {
    return (
        <div className={`anime-card ${isSelected ? "is-selected" : ""}`}>
            <div className="anime-name-img">
                {img ? (
                    <img src={img} alt={title} loading="lazy" />
                ) : (
                    <div className="img-fallback">No image</div>
                )}
                <div className="anime-title">{title}</div>
            </div>
            <button type="button" onClick={onSelect} disabled={isSelected || disabled}>
                {isSelected ? "Added" : "Add"}
            </button>
        </div>
    );
}

function SelectedCard({ anime, onRemove }) {
    return (
        <div className="selected-card">
            <div className="selected-card-info">
                {anime.img && <img src={anime.img} alt={anime.title} />}
                <span>{anime.title}</span>
            </div>
            <button
                type="button"
                className="remove-btn"
                onClick={onRemove}
                aria-label={`Remove ${anime.title}`}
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
    const [selected, setSelected] = useState([]);
    const [boardSize, setBoardSize] = useState("medium");
    const [searchParams, setSearchParams] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [hasSearched, setHasSearched] = useState(false);
    const [code, setCode] = useState("");
    const [copied, setCopied] = useState(false);
    const abortRef = useRef(null);

    useEffect(() => {
        return () => abortRef.current?.abort();
    }, []);

    const sizeConfig = getBoardSizeConfig(boardSize);
    const selectedIds = new Set(selected.map((item) => item.id));
    const overLimit = selected.length > sizeConfig.count;

    const handleSearch = async () => {
        const trimmed = searchParams.trim();
        if (!trimmed) return;

        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        setLoading(true);
        setError("");
        setHasSearched(true);

        try {
            const topResults = await searchAnime(trimmed, { signal: controller.signal });
            setResults(topResults);
        } catch (err) {
            if (err.name === "AbortError") return;
            setError(err.message || "Failed to search anime. Try again.");
            setResults([]);
        } finally {
            if (!controller.signal.aborted) {
                setLoading(false);
            }
        }
    };

    const handleSelect = (result) => {
        if (selectedIds.has(result.id) || selected.length >= sizeConfig.count) return;
        setSelected((prev) => [...prev, result]);
        setCode("");
        setCopied(false);
    };

    const handleRemove = (id) => {
        setSelected((prev) => prev.filter((item) => item.id !== id));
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
            const existing = new Set(prev.map((a) => a.id));
            const additions = QUICK_TEST_PRESET.filter((a) => !existing.has(a.id));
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
        const generated = encodeBoardCode(
            selected.map((item) => item.id),
            { size: boardSize, seed: generateRandomSeed() }
        );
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
            encodeBoardCode(
                selected.map((item) => item.id),
                { size: boardSize, seed: generateRandomSeed() }
            );
        if (!boardCode) return;
        navigate(`/play?code=${encodeURIComponent(boardCode)}`);
    };

    return (
        <div id="createpage">
            <header id="create-header">
                <Link to="/" className="brand-link">
                    Guess Who? <span>Anime</span>
                </Link>
                <Search
                    searchParams={searchParams}
                    setSearchParams={setSearchParams}
                    onSearch={handleSearch}
                    loading={loading}
                />
                <Link to="/play" className="nav-btn">
                    Play Board
                </Link>
            </header>

            <main id="search-results-section">
                {error && <div className="status-banner error">{error}</div>}
                {loading ? (
                    <div className="empty-state">Searching anime...</div>
                ) : results.length === 0 ? (
                    <div className="empty-state">
                        {hasSearched
                            ? "No anime found. Try a different title."
                            : "Search for an anime above to add it to your Guess Who board."}
                    </div>
                ) : (
                    <div id="search-results">
                        {results.map((result) => (
                            <AnimeCard
                                key={result.id}
                                title={result.title}
                                img={result.img}
                                isSelected={selectedIds.has(result.id)}
                                disabled={selected.length >= sizeConfig.count}
                                onSelect={() => handleSelect(result)}
                            />
                        ))}
                    </div>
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
                            Remove {selected.length - sizeConfig.count} anime to fit {sizeConfig.label}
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
                        <p className="muted-text">Add at least 1 anime to generate a board code.</p>
                    ) : (
                        selected.map((anime) => (
                            <SelectedCard
                                key={anime.id}
                                anime={anime}
                                onRemove={() => handleRemove(anime.id)}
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
