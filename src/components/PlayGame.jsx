import { Link, useSearchParams } from "react-router";
import { useEffect, useMemo, useState } from "react";
import "../styles/PlayPage.css";
import {
    BOARD_SIZES,
    buildInviteUrl,
    decodeBoardCode,
    extractCodeFromInput,
} from "../utils/boardCode.js";
import { shuffleArray } from "../utils/animeApi.js";
import { fetchMixedBoardCharacters } from "../utils/boardEngine.js";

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
                {isChosen && <span className="chosen-badge">★ YOUR PICK</span>}
                <div className="char-nameplate">
                    <span className="char-name">{char.name}</span>
                </div>
                {eliminated && (
                    <div className="eliminated-overlay">
                        <span className="eliminated-x">✕</span>
                    </div>
                )}
            </div>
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

function PlayGame() {
    const [searchParams, setSearchParams] = useSearchParams();
    const urlCode = (searchParams.get("code") || "").trim();

    const parsedUrl = useMemo(() => {
        if (!urlCode) return { board: null, error: "" };
        try {
            return { board: decodeBoardCode(urlCode), error: "" };
        } catch (err) {
            return { board: null, error: err.message || "Invalid board code." };
        }
    }, [urlCode]);

    const boardSpec = parsedUrl.board;
    const [codeInput, setCodeInput] = useState(urlCode);
    const [inputError, setInputError] = useState("");

    const [chars, setChars] = useState([]);
    const [eliminatedIds, setEliminatedIds] = useState(() => new Set());
    const [secretChar, setSecretChar] = useState(null);
    const [hideSecret, setHideSecret] = useState(false);
    // "prompt" = show choose/random dialog | "manual" = click any card on board | "done" = playing
    const [pickMode, setPickMode] = useState("prompt");

    const [loading, setLoading] = useState(false);
    const [fetchError, setFetchError] = useState("");
    const [copiedWhat, setCopiedWhat] = useState(""); // "link" | "code" | ""
    const [reloadTick, setReloadTick] = useState(0);

    const ongoing = boardSpec !== null;
    const sizeConfig = boardSpec?.sizeConfig || BOARD_SIZES.medium;
    const activeError = ongoing ? fetchError : inputError || parsedUrl.error;

    // Keep input field synced when navigating back/forward via browser history
    useEffect(() => {
        setCodeInput(urlCode);
        setInputError("");
    }, [urlCode]);

    const handleStart = (e) => {
        e?.preventDefault();
        setInputError("");

        try {
            const extracted = extractCodeFromInput(codeInput);
            decodeBoardCode(extracted);
            setSearchParams({ code: extracted });
        } catch (err) {
            setInputError(err.message || "Invalid board code.");
        }
    };

    const handleEnterAnotherCode = () => {
        setSearchParams({});
    };

    useEffect(() => {
        if (!boardSpec) {
            setChars([]);
            setEliminatedIds(new Set());
            setSecretChar(null);
            setFetchError("");
            setLoading(false);
            return;
        }

        const controller = new AbortController();
        setLoading(true);
        setFetchError("");
        setChars([]);
        setEliminatedIds(new Set());
        setSecretChar(null);
        setHideSecret(false);
        setPickMode("prompt");

        fetchMixedBoardCharacters(boardSpec.entries, {
            boardSize: boardSpec.sizeConfig.count,
            seed: boardSpec.seed,
            customPicks: boardSpec.customPicks,
            signal: controller.signal,
        })
            .then((boardChars) => {
                if (controller.signal.aborted) return;
                if (boardChars.length === 0) {
                    setFetchError("No characters found for that board code.");
                    return;
                }
                setChars(boardChars);
            })
            .catch((err) => {
                if (err.name === "AbortError") return;
                setFetchError(err.message || "Failed to load characters.");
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

    const handleCopy = async (kind) => {
        if (!urlCode) return;
        const text = kind === "link" ? buildInviteUrl(urlCode) : urlCode;
        try {
            await navigator.clipboard.writeText(text);
            setCopiedWhat(kind);
            setTimeout(() => setCopiedWhat(""), 2000);
        } catch {
            // Ignore clipboard failure
        }
    };

    const remainingCount = chars.length - eliminatedIds.size;

    return (
        <div id="playpage">
            <header id="play-header">
                <Link to="/" className="brand-link">
                    Guess Who? <span>Anime &amp; Games</span>
                </Link>
                {ongoing && !loading && !activeError && chars.length > 0 && (
                    <div className="remaining-pill">
                        Remaining: <strong>{remainingCount}</strong> / {chars.length}
                    </div>
                )}
                <Link to="/create" className="nav-btn">
                    Create New Game
                </Link>
            </header>

            <main id="playpage-main">
                {!ongoing && (
                    <form id="enter-code-div" onSubmit={handleStart}>
                        <h1>Play Guess Who</h1>
                        <p>Paste a board code or invite link from your friend to load the same board.</p>
                        <div className="code-input-row">
                            <input
                                type="text"
                                placeholder="Paste code or invite link..."
                                value={codeInput}
                                onChange={(e) => setCodeInput(e.target.value)}
                                aria-label="Board code"
                            />
                            <button type="submit" className="primary-btn">
                                Start Game
                            </button>
                        </div>
                        {activeError && <div className="status-banner error">{activeError}</div>}
                    </form>
                )}

                {ongoing && loading && (
                    <div className="loading-box">
                        <p>Loading board ({sizeConfig.count} characters)...</p>
                    </div>
                )}

                {ongoing && !loading && activeError && (
                    <div className="loading-box">
                        <div className="status-banner error">{activeError}</div>
                        <div className="error-actions">
                            <button
                                type="button"
                                className="primary-btn"
                                onClick={() => setReloadTick((t) => t + 1)}
                            >
                                Try Again
                            </button>
                            <button type="button" onClick={handleEnterAnotherCode}>
                                Enter Another Code
                            </button>
                        </div>
                    </div>
                )}

                {ongoing && !loading && !activeError && chars.length > 0 && (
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
                                    onClick={() => handleCopy("link")}
                                    title="Copy shareable invite link"
                                >
                                    {copiedWhat === "link" ? "Link Copied!" : "Copy Invite Link"}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleCopy("code")}
                                    title="Copy board code"
                                >
                                    {copiedWhat === "code" ? "Copied!" : "Copy Code"}
                                </button>
                                <button type="button" onClick={handleShuffle}>
                                    Shuffle
                                </button>
                                <button type="button" onClick={handleResetBoard}>
                                    Reset Flips
                                </button>
                            </div>
                        </div>

                        <div className="board-stage">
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
