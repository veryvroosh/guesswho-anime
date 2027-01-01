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
import { playCardFlipSfx } from "../utils/sfx.js";

// Crisp inline SVG icons for the play toolbar
function Icon({ name }) {
    const props = {
        width: 18,
        height: 18,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 2.2,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": true,
    };

    switch (name) {
        case "link":
            return (
                <svg {...props}>
                    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>
            );
        case "copy":
            return (
                <svg {...props}>
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
            );
        case "check":
            return (
                <svg {...props}>
                    <polyline points="20 6 9 17 4 12" />
                </svg>
            );
        case "shuffle":
            return (
                <svg {...props}>
                    <polyline points="16 3 21 3 21 8" />
                    <line x1="4" y1="20" x2="21" y2="3" />
                    <polyline points="21 16 21 21 16 21" />
                    <line x1="15" y1="15" x2="21" y2="21" />
                    <line x1="4" y1="4" x2="9" y2="9" />
                </svg>
            );
        case "reset":
            return (
                <svg {...props}>
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <polyline points="3 3 3 8 8 8" />
                </svg>
            );
        case "eye":
            return (
                <svg {...props}>
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                </svg>
            );
        case "eyeOff":
            return (
                <svg {...props}>
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
            );
        case "swap":
            return (
                <svg {...props}>
                    <polyline points="17 1 21 5 17 9" />
                    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                    <polyline points="7 23 3 19 7 15" />
                    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
                </svg>
            );
        case "volumeOn":
            return (
                <svg {...props}>
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
            );
        case "volumeOff":
            return (
                <svg {...props}>
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
            );
        default:
            return null;
    }
}

function CrossMark() {
    return (
        <svg
            className="eliminated-x-svg"
            viewBox="0 0 100 100"
            fill="none"
            aria-hidden="true"
        >
            <path
                d="M18 22 C36 39, 62 63, 82 80"
                stroke="currentColor"
                strokeWidth="12"
                strokeLinecap="round"
            />
            <path
                d="M81 19 C63 38, 39 62, 19 82"
                stroke="currentColor"
                strokeWidth="12"
                strokeLinecap="round"
            />
        </svg>
    );
}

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
            title={isPicking ? `Pick ${char.name}` : char.name}
        >
            <div className="char-card-inner">
                {/* Front face: full-color portrait */}
                <div className="char-face char-face-front">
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
                        {isChosen && (
                            <span className="chosen-star" aria-label="Your character">
                                ★
                            </span>
                        )}
                        <div className="char-nameplate">
                            <span className="char-name">{char.name}</span>
                        </div>
                    </div>
                </div>

                {/* Back face: flipped grayscale eliminated version + brush X stamp */}
                <div className="char-face char-face-back" aria-hidden={!eliminated}>
                    <div className="char-img-wrap">
                        {imgSrc ? (
                            <img
                                src={imgSrc}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                            />
                        ) : (
                            <div className="char-img-fallback">?</div>
                        )}
                        <div className="eliminated-overlay">
                            <CrossMark />
                        </div>
                        {isChosen && (
                            <span className="chosen-star" aria-label="Your character">
                                ★
                            </span>
                        )}
                        <div className="char-nameplate">
                            <span className="char-name">{char.name}</span>
                        </div>
                    </div>
                </div>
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
                <span className="secret-label">Your Pick</span>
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
    const [pickMode, setPickMode] = useState("prompt");

    const [loading, setLoading] = useState(false);
    const [fetchError, setFetchError] = useState("");
    const [copiedWhat, setCopiedWhat] = useState("");
    const [reloadTick, setReloadTick] = useState(0);
    const [muted, setMuted] = useState(false);
    const [damageTick, setDamageTick] = useState(0);

    const ongoing = boardSpec !== null;
    const sizeConfig = boardSpec?.sizeConfig || BOARD_SIZES.medium;
    const activeError = ongoing ? fetchError : inputError || parsedUrl.error;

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

        const isRestoring = eliminatedIds.has(char.id);
        if (!muted) playCardFlipSfx();
        if (!isRestoring) {
            setDamageTick((t) => t + 1);
        }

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
    const remainingPct = chars.length > 0 ? (remainingCount / chars.length) * 100 : 0;
    const isLowHealth = chars.length > 0 && remainingPct <= 30;
    const isCriticalHealth = chars.length > 0 && remainingPct <= 15;

    return (
        <div id="playpage">
            <header id="play-header">
                <div className="play-header-left">
                    <Link to="/" className="brand-link">
                        Guess Who?<span className="title-star">*</span>
                    </Link>
                </div>

                <div className="play-header-center">
                    {ongoing && !loading && !activeError && chars.length > 0 && (
                        <div
                            key={damageTick}
                            className={`remaining-meter ${damageTick > 0 ? "is-damaged" : ""} ${isLowHealth ? "is-low" : ""} ${isCriticalHealth ? "is-critical" : ""}`}
                            aria-label={`${remainingCount} of ${chars.length} remaining`}
                        >
                            <div className="remaining-numbers">
                                <strong>{remainingCount}</strong>
                                <span>/ {chars.length}</span>
                            </div>
                            <div className="remaining-bar-track">
                                <div
                                    className="remaining-bar-fill"
                                    style={{ width: `${remainingPct}%` }}
                                />
                            </div>
                        </div>
                    )}
                </div>

                <div className="play-header-right">
                    <Link to="/create" className="nav-btn">
                        New Game
                    </Link>
                </div>
            </header>

            <main id="playpage-main">
                {!ongoing && (
                    <form id="enter-code-div" onSubmit={handleStart}>
                        <h1>Play</h1>
                        <p>Paste a board code or invite link.</p>
                        <div className="code-input-row">
                            <input
                                type="text"
                                placeholder="Paste code or link..."
                                value={codeInput}
                                onChange={(e) => setCodeInput(e.target.value)}
                                aria-label="Board code"
                            />
                            <button type="submit" className="primary-btn">
                                Start
                            </button>
                        </div>
                        {activeError && <div className="status-banner error">{activeError}</div>}
                    </form>
                )}

                {ongoing && loading && (
                    <div className="loading-box">
                        <p>Loading board...</p>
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
                                    <span>Click a card to pick your character</span>
                                    <button
                                        type="button"
                                        className="yellow-btn"
                                        onClick={handlePickRandom}
                                    >
                                        Random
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
                                            className="icon-btn"
                                            data-tooltip={hideSecret ? "Show Pick" : "Hide Pick"}
                                            aria-label={hideSecret ? "Show Pick" : "Hide Pick"}
                                            onClick={() => setHideSecret((h) => !h)}
                                        >
                                            <Icon name={hideSecret ? "eye" : "eyeOff"} />
                                        </button>
                                        <button
                                            type="button"
                                            className="icon-btn"
                                            data-tooltip="Change Pick"
                                            aria-label="Change Pick"
                                            onClick={() => setPickMode("prompt")}
                                        >
                                            <Icon name="swap" />
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="muted-text">Pick your character</div>
                            )}

                            <div className="toolbar-controls">
                                <button
                                    type="button"
                                    className={`icon-btn ${copiedWhat === "link" ? "icon-btn-active" : ""}`}
                                    data-tooltip={copiedWhat === "link" ? "Link Copied!" : "Copy Invite Link"}
                                    aria-label="Copy Invite Link"
                                    onClick={() => handleCopy("link")}
                                >
                                    <Icon name={copiedWhat === "link" ? "check" : "link"} />
                                </button>
                                <button
                                    type="button"
                                    className={`icon-btn ${copiedWhat === "code" ? "icon-btn-active" : ""}`}
                                    data-tooltip={copiedWhat === "code" ? "Code Copied!" : "Copy Code"}
                                    aria-label="Copy Code"
                                    onClick={() => handleCopy("code")}
                                >
                                    <Icon name={copiedWhat === "code" ? "check" : "copy"} />
                                </button>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    data-tooltip="Shuffle Board"
                                    aria-label="Shuffle Board"
                                    onClick={handleShuffle}
                                >
                                    <Icon name="shuffle" />
                                </button>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    data-tooltip="Clear Flips"
                                    aria-label="Clear Flips"
                                    onClick={handleResetBoard}
                                >
                                    <Icon name="reset" />
                                </button>
                                <button
                                    type="button"
                                    className="icon-btn"
                                    data-tooltip={muted ? "Unmute SFX" : "Mute SFX"}
                                    aria-label={muted ? "Unmute SFX" : "Mute SFX"}
                                    onClick={() => setMuted((m) => !m)}
                                >
                                    <Icon name={muted ? "volumeOff" : "volumeOn"} />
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
                                    <h2>Pick Your Character</h2>
                                    <div className="pick-modal-actions">
                                        <button
                                            type="button"
                                            className="primary-btn"
                                            onClick={() => setPickMode("manual")}
                                        >
                                            Pick on Board
                                        </button>
                                        <button
                                            type="button"
                                            className="yellow-btn"
                                            onClick={handlePickRandom}
                                        >
                                            Random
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
