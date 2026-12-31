import { Link, useSearchParams } from "react-router";
import { useEffect, useState } from "react";
import "../styles/PlayPage.css";
import { BOARD_SIZES, decodeBoardCode } from "../utils/boardCode.js";
import { fetchBoardCharacters, shuffleArray } from "../utils/animeApi.js";

function CharCard({ char, eliminated, isChosen, isPicking, onClick }) {
    const [imgSrc, setImgSrc] = useState(char.img || char.fallbackImg || "");

    const handleImgError = () => {
        if (char.fallbackImg && imgSrc !== char.fallbackImg) {
            setImgSrc(char.fallbackImg);
        } else {
            setImgSrc("");
        }
    };

    const classNames = [
        "char-card",
        eliminated ? "eliminated" : "",
        isChosen ? "is-chosen" : "",
        isPicking ? "is-picking" : "",
    ]
        .filter(Boolean)
        .join(" ");

    return (
        <button
            type="button"
            className={classNames}
            onClick={onClick}
            aria-pressed={eliminated}
            title={isPicking ? `Pick ${char.name} as your secret character` : char.name}
        >
            <div className="char-img-wrap">
                {imgSrc ? (
                    <img
                        src={imgSrc}
                        alt={char.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={handleImgError}
                    />
                ) : (
                    <div className="char-img-fallback">?</div>
                )}
                {isChosen && <span className="chosen-badge">YOUR PICK</span>}
                {eliminated && <div className="eliminated-overlay">✕</div>}
            </div>
            <p className="char-name">{char.name}</p>
        </button>
    );
}

function SecretPreview({ char, hideSecret }) {
    const [imgSrc, setImgSrc] = useState(char.img || char.fallbackImg || "");

    return (
        <div className={`secret-card-content ${hideSecret ? "is-hidden" : ""}`}>
            {imgSrc && (
                <img
                    src={imgSrc}
                    alt={char.name}
                    referrerPolicy="no-referrer"
                    onError={() => {
                        if (char.fallbackImg && imgSrc !== char.fallbackImg) {
                            setImgSrc(char.fallbackImg);
                        }
                    }}
                />
            )}
            <div className="secret-meta">
                <span className="secret-label">Your Character</span>
                <strong>{hideSecret ? "Hidden" : char.name}</strong>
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

function parseInitialBoard(rawCode) {
    if (!rawCode.trim()) return { board: null, error: "" };
    try {
        return { board: decodeBoardCode(rawCode), error: "" };
    } catch (err) {
        return { board: null, error: err.message || "Invalid board code." };
    }
}

function PlayGame() {
    const [searchParams, setSearchParams] = useSearchParams();
    const initialCode = searchParams.get("code") || "";
    const initialParsed = parseInitialBoard(initialCode);

    const [codeInput, setCodeInput] = useState(initialCode);
    const [activeCode, setActiveCode] = useState(initialCode.trim());
    const [boardSpec, setBoardSpec] = useState(initialParsed.board);

    const [chars, setChars] = useState([]);
    const [eliminatedIds, setEliminatedIds] = useState(() => new Set());
    const [secretChar, setSecretChar] = useState(null);
    const [hideSecret, setHideSecret] = useState(false);
    // "prompt" = show choose/random dialog | "manual" = click any card on board | "done" = playing
    const [pickMode, setPickMode] = useState("prompt");

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(initialParsed.error);
    const [copied, setCopied] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    const ongoing = boardSpec !== null;
    const sizeConfig = boardSpec?.sizeConfig || BOARD_SIZES.medium;

    const handleStart = (e) => {
        e?.preventDefault();
        setError("");

        try {
            const trimmed = codeInput.trim();
            const parsed = decodeBoardCode(trimmed);
            setActiveCode(trimmed);
            setBoardSpec(parsed);
            setSearchParams({ code: trimmed });
        } catch (err) {
            setError(err.message || "Invalid board code.");
        }
    };

    const handleChangeCode = () => {
        setBoardSpec(null);
        setChars([]);
        setEliminatedIds(new Set());
        setSecretChar(null);
        setPickMode("prompt");
        setError("");
        setSearchParams({});
    };

    useEffect(() => {
        if (!boardSpec) return;

        const controller = new AbortController();
        setLoading(true);
        setError("");
        setChars([]);
        setEliminatedIds(new Set());
        setSecretChar(null);
        setHideSecret(false);
        setPickMode("prompt");

        fetchBoardCharacters(boardSpec.animeIds, {
            boardSize: boardSpec.sizeConfig.count,
            seed: boardSpec.seed,
            signal: controller.signal,
        })
            .then((boardChars) => {
                if (controller.signal.aborted) return;
                if (boardChars.length === 0) {
                    setError("No characters found for that board code.");
                    return;
                }
                setChars(boardChars);
            })
            .catch((err) => {
                if (err.name === "AbortError") return;
                setError(err.message || "Failed to load characters.");
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            });

        return () => controller.abort();
    }, [boardSpec, reloadTick]);

    const handleCardClick = (char) => {
        if (pickMode === "manual") {
            setSecretChar(char);
            setHideSecret(false);
            setPickMode("done");
            return;
        }
        if (pickMode !== "done") return;

        setEliminatedIds((prev) => {
            const next = new Set(prev);
            if (next.has(char.id)) {
                next.delete(char.id);
            } else {
                next.add(char.id);
            }
            return next;
        });
    };

    const handlePickRandom = () => {
        const chosen = pickRandomChar(chars, secretChar?.id);
        if (!chosen) return;
        setSecretChar(chosen);
        setHideSecret(false);
        setPickMode("done");
    };

    const handleResetBoard = () => {
        setEliminatedIds(new Set());
    };

    const handleShuffle = () => {
        setChars((prev) => shuffleArray(prev));
    };

    const handleCopyCode = async () => {
        if (!activeCode) return;
        try {
            await navigator.clipboard.writeText(activeCode);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // Ignore clipboard failure
        }
    };

    const remainingCount = chars.length - eliminatedIds.size;

    return (
        <div id="playpage">
            <header id="play-header">
                <Link to="/" className="brand-link">
                    Guess Who? <span>Anime</span>
                </Link>
                {ongoing && !loading && !error && chars.length > 0 && (
                    <div className="header-board-meta">
                        <span>
                            {sizeConfig.label} ({sizeConfig.cols}×{sizeConfig.rows})
                        </span>
                        <span className="dot">•</span>
                        <span>
                            Remaining: <strong>{remainingCount}</strong> / {chars.length}
                        </span>
                    </div>
                )}
                <Link to="/create" className="nav-btn">
                    Create New Board
                </Link>
            </header>

            <main id="playpage-main">
                {!ongoing && (
                    <form id="enter-code-div" onSubmit={handleStart}>
                        <h1>Play Guess Who</h1>
                        <p>Paste a board code from your friend to load the exact same characters.</p>
                        <div className="code-input-row">
                            <input
                                type="text"
                                placeholder="e.g. GW-4K9M-X7P2-R8Q3"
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
                        <p>Loading {sizeConfig.label.toLowerCase()} board ({sizeConfig.count} characters)...</p>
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
                        <div id="game-toolbar">
                            {pickMode === "manual" ? (
                                <div className="pick-banner">
                                    <span>
                                        Click any character card below to choose your secret character
                                    </span>
                                    <button
                                        type="button"
                                        className="primary-btn"
                                        onClick={handlePickRandom}
                                    >
                                        Pick Random
                                    </button>
                                </div>
                            ) : secretChar ? (
                                <div className="secret-card">
                                    <SecretPreview
                                        key={secretChar.id}
                                        char={secretChar}
                                        hideSecret={hideSecret}
                                    />
                                    <div className="secret-actions">
                                        <button
                                            type="button"
                                            onClick={() => setHideSecret((h) => !h)}
                                        >
                                            {hideSecret ? "Show" : "Hide"}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setPickMode("prompt")}
                                        >
                                            Change
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="muted-text">Choose your secret character to begin</div>
                            )}

                            <div className="toolbar-controls">
                                <button
                                    type="button"
                                    className="code-pill-btn"
                                    onClick={handleCopyCode}
                                    title={`Click to copy: ${activeCode}`}
                                >
                                    {copied ? "Copied!" : activeCode}
                                </button>
                                <button type="button" onClick={handleShuffle}>
                                    Shuffle
                                </button>
                                <button type="button" onClick={handleResetBoard}>
                                    Reset Flips
                                </button>
                                <button type="button" onClick={handleChangeCode}>
                                    Change Code
                                </button>
                            </div>
                        </div>

                        <div
                            id="game-instance"
                            style={{
                                "--cols": sizeConfig.cols,
                                "--rows": sizeConfig.rows,
                            }}
                        >
                            {chars.map((char) => (
                                <CharCard
                                    key={char.id}
                                    char={char}
                                    eliminated={eliminatedIds.has(char.id)}
                                    isChosen={
                                        !hideSecret &&
                                        secretChar !== null &&
                                        secretChar.id === char.id
                                    }
                                    isPicking={pickMode === "manual"}
                                    onClick={() => handleCardClick(char)}
                                />
                            ))}
                        </div>

                        {pickMode === "prompt" && (
                            <div className="pick-modal-backdrop" role="dialog" aria-modal="true">
                                <div className="pick-modal">
                                    <h2>Choose Your Secret Character</h2>
                                    <p>
                                        Pick who your opponent has to guess — choose manually from
                                        the board or let us pick one at random.
                                    </p>
                                    <div className="pick-modal-actions">
                                        <button
                                            type="button"
                                            className="primary-btn"
                                            onClick={() => setPickMode("manual")}
                                        >
                                            Pick From Board
                                        </button>
                                        <button type="button" onClick={handlePickRandom}>
                                            Pick Random
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </main>
        </div>
    );
}

export default PlayGame;
