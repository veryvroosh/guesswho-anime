import { Link, useNavigate } from "react-router";
import { useEffect, useRef, useState } from "react";
import "../styles/CreatePage.css";
import { encodeAnimeIds, MAX_ANIMES } from "../utils/boardCode.js";
import { searchAnime } from "../utils/jikan.js";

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
                placeholder="Search anime (e.g. Naruto, Attack on Titan)..."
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
                {img ? <img src={img} alt={title} loading="lazy" /> : <div className="img-fallback">No image</div>}
                <div className="anime-title">{title}</div>
            </div>
            <button onClick={onSelect} disabled={isSelected || disabled}>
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

    const selectedIds = new Set(selected.map((item) => item.id));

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
        if (selectedIds.has(result.id) || selected.length >= MAX_ANIMES) return;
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

    const handleCodeCreation = () => {
        if (selected.length === 0) return;
        const generated = encodeAnimeIds(selected.map((item) => item.id));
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
        const boardCode = code || encodeAnimeIds(selected.map((item) => item.id));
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
                    <div className="empty-state">Searching MyAnimeList...</div>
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
                                disabled={selected.length >= MAX_ANIMES}
                                onSelect={() => handleSelect(result)}
                            />
                        ))}
                    </div>
                )}
            </main>

            <aside id="selected-animes">
                <div className="selected-header">
                    <h2>
                        Selected ({selected.length}/{MAX_ANIMES})
                    </h2>
                    {selected.length > 0 && (
                        <button type="button" className="text-btn" onClick={handleClearAll}>
                            Clear
                        </button>
                    )}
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
                        disabled={selected.length === 0}
                    >
                        Generate Code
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
