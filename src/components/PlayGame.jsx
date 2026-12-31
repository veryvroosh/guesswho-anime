import { Link, useSearchParams } from "react-router";
import { useEffect, useState } from "react";
import "../styles/PlayPage.css";
import { decodeAnimeIds } from "../utils/boardCode.js";
import { fetchBoardCharacters, shuffleArray } from "../utils/jikan.js";

function CharCard({ name, img, eliminated, onToggle }) {
    return (
        <button
            type="button"
            className={`char-card ${eliminated ? "eliminated" : ""}`}
            onClick={onToggle}
            aria-pressed={eliminated}
        >
            <div className="char-img-wrap">
                {img ? (
                    <img src={img} alt={name} loading="lazy" />
                ) : (
                    <div className="char-img-fallback">?</div>
                )}
                {eliminated && <div className="eliminated-overlay">✕</div>}
            </div>
            <p className="char-name" title={name}>
                {name}
            </p>
        </button>
    );
}

function SecretCharacterBar({
    secretChar,
    hideSecret,
    onToggleHide,
    onRerollSecret,
    remainingCount,
    totalCount,
    activeCode,
    copied,
    onCopyCode,
    onResetBoard,
    onShuffle,
    onChangeCode,
}) {
    return (
        <div id="game-toolbar">
            {secretChar && (
                <div className="secret-card">
                    <div className={`secret-card-content ${hideSecret ? "is-hidden" : ""}`}>
                        {secretChar.img && <img src={secretChar.img} alt={secretChar.name} />}
                        <div>
                            <span className="secret-label">Your Character</span>
                            <strong>{hideSecret ? "Hidden" : secretChar.name}</strong>
                        </div>
                    </div>
                    <div className="secret-actions">
                        <button type="button" onClick={onToggleHide}>
                            {hideSecret ? "Show" : "Hide"}
                        </button>
                        <button type="button" onClick={onRerollSecret}>
                            Reroll
                        </button>
                    </div>
                </div>
            )}

            <div className="toolbar-controls">
                <div className="remaining-badge">
                    Remaining: <strong>{remainingCount}</strong> / {totalCount}
                </div>
                <button type="button" onClick={onCopyCode} title={`Code: ${activeCode}`}>
                    {copied ? "Copied!" : `Code: ${activeCode}`}
                </button>
                <button type="button" onClick={onShuffle}>
                    Shuffle
                </button>
                <button type="button" onClick={onResetBoard}>
                    Reset Board
                </button>
                <button type="button" onClick={onChangeCode}>
                    Change Code
                </button>
            </div>
        </div>
    );
}

function pickRandomChar(list, excludeId = null) {
    if (list.length === 0) return null;
    if (list.length === 1) return list[0];
    const pool = excludeId ? list.filter((c) => c.id !== excludeId) : list;
    return pool[Math.floor(Math.random() * pool.length)];
}

function PlayGame() {
    const [searchParams, setSearchParams] = useSearchParams();
    const initialCode = searchParams.get("code") || "";

    const [codeInput, setCodeInput] = useState(initialCode);
    const [activeCode, setActiveCode] = useState(initialCode.trim());
    const [animeIDs, setAnimeIDs] = useState(() => {
        if (!initialCode.trim()) return [];
        try {
            return decodeAnimeIds(initialCode);
        } catch {
            return [];
        }
    });

    const [chars, setChars] = useState([]);
    const [eliminatedIds, setEliminatedIds] = useState(() => new Set());
    const [secretChar, setSecretChar] = useState(null);
    const [hideSecret, setHideSecret] = useState(false);

    const [loading, setLoading] = useState(false);
    const [progress, setProgress] = useState({ loaded: 0, total: 0 });
    const [error, setError] = useState(() => {
        if (!initialCode.trim()) return "";
        try {
            decodeAnimeIds(initialCode);
            return "";
        } catch (err) {
            return err.message;
        }
    });
    const [copied, setCopied] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    const ongoing = animeIDs.length > 0;

    const handleStart = (e) => {
        e?.preventDefault();
        setError("");

        try {
            const trimmed = codeInput.trim();
            const decoded = decodeAnimeIds(trimmed);
            setActiveCode(trimmed);
            setAnimeIDs(decoded);
            setSearchParams({ code: trimmed });
        } catch (err) {
            setError(err.message || "Invalid board code.");
        }
    };

    const handleChangeCode = () => {
        setAnimeIDs([]);
        setChars([]);
        setEliminatedIds(new Set());
        setSecretChar(null);
        setError("");
        setSearchParams({});
    };

    useEffect(() => {
        if (animeIDs.length === 0) return;

        const controller = new AbortController();
        setLoading(true);
        setError("");
        setChars([]);
        setEliminatedIds(new Set());
        setSecretChar(null);
        setProgress({ loaded: 0, total: animeIDs.length });

        fetchBoardCharacters(animeIDs, {
            signal: controller.signal,
            onProgress: (loaded, total) => setProgress({ loaded, total }),
        })
            .then((boardChars) => {
                if (controller.signal.aborted) return;
                if (boardChars.length === 0) {
                    setError("No characters found for that board code.");
                    return;
                }
                setChars(boardChars);
                setSecretChar(pickRandomChar(boardChars));
            })
            .catch((err) => {
                if (err.name === "AbortError") return;
                setError(err.message || "Failed to load characters from Jikan API.");
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            });

        return () => controller.abort();
    }, [animeIDs, reloadTick]);

    const toggleEliminated = (id) => {
        setEliminatedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    const handleResetBoard = () => {
        setEliminatedIds(new Set());
    };

    const handleShuffle = () => {
        setChars((prev) => shuffleArray(prev));
    };

    const handleRerollSecret = () => {
        setSecretChar((prev) => pickRandomChar(chars, prev?.id));
    };

    const handleCopyCode = async () => {
        if (!activeCode) return;
        try {
            await navigator.clipboard.writeText(activeCode);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // Clipboard may be unavailable in some contexts
        }
    };

    const remainingCount = chars.length - eliminatedIds.size;

    return (
        <div id="playpage">
            <header id="play-header">
                <Link to="/" className="brand-link">
                    Guess Who? <span>Anime</span>
                </Link>
                <Link to="/create" className="nav-btn">
                    Create New Board
                </Link>
            </header>

            <main id="playpage-main">
                {!ongoing && (
                    <form id="enter-code-div" onSubmit={handleStart}>
                        <h1>Play Guess Who</h1>
                        <p>Paste a board code from your friend to load the same characters.</p>
                        <div className="code-input-row">
                            <input
                                type="text"
                                placeholder="e.g. k-4i6-13n"
                                value={codeInput}
                                onChange={(e) => setCodeInput(e.target.value)}
                                aria-label="Board code"
                            />
                            <button type="submit" className="primary-btn">
                                Start Game
                            </button>
                        </div>
                        {error && <div className="status-banner error">{error}</div>}
                    </form>
                )}

                {ongoing && loading && (
                    <div className="loading-box">
                        <p>
                            Loading characters ({progress.loaded} / {progress.total} anime)...
                        </p>
                        <span className="muted-text">
                            Spaced slightly to respect the Jikan API rate limit.
                        </span>
                    </div>
                )}

                {ongoing && !loading && error && (
                    <div className="loading-box">
                        <div className="status-banner error">{error}</div>
                        <div className="error-actions">
                            <button
                                type="button"
                                className="primary-btn"
                                onClick={() => setReloadTick((t) => t + 1)}
                            >
                                Try Again
                            </button>
                            <button type="button" onClick={handleChangeCode}>
                                Change Code
                            </button>
                        </div>
                    </div>
                )}

                {ongoing && !loading && !error && chars.length > 0 && (
                    <div id="board-wrapper">
                        <SecretCharacterBar
                            secretChar={secretChar}
                            hideSecret={hideSecret}
                            onToggleHide={() => setHideSecret((h) => !h)}
                            onRerollSecret={handleRerollSecret}
                            remainingCount={remainingCount}
                            totalCount={chars.length}
                            activeCode={activeCode}
                            copied={copied}
                            onCopyCode={handleCopyCode}
                            onResetBoard={handleResetBoard}
                            onShuffle={handleShuffle}
                            onChangeCode={handleChangeCode}
                        />
                        <div id="game-instance">
                            {chars.map((char) => (
                                <CharCard
                                    key={char.id}
                                    name={char.name}
                                    img={char.img}
                                    eliminated={eliminatedIds.has(char.id)}
                                    onToggle={() => toggleEliminated(char.id)}
                                />
                            ))}
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
}

export default PlayGame;
