import { useEffect, useState } from "react";

const IMAGE_TIMEOUT_MS = 8000;

/**
 * Character portrait image with:
 * - Subtle loading spinner while fetching
 * - Automatic fallback to fallbackImg on error or timeout
 * - Clean "?" fallback if image fails or times out after 8s
 */
function CharacterImage({ src, fallbackSrc = "", alt = "", fallbackClassName = "char-img-fallback" }) {
    const initialSrc = src || fallbackSrc || "";
    const [currentSrc, setCurrentSrc] = useState(initialSrc);
    const [status, setStatus] = useState(() => (initialSrc ? "loading" : "failed")); // "loading" | "loaded" | "failed"

    useEffect(() => {
        if (status !== "loading" || !currentSrc) return;

        const timer = setTimeout(() => {
            if (fallbackSrc && currentSrc !== fallbackSrc) {
                setCurrentSrc(fallbackSrc);
            } else {
                setStatus("failed");
            }
        }, IMAGE_TIMEOUT_MS);

        return () => clearTimeout(timer);
    }, [status, currentSrc, fallbackSrc]);

    const handleError = () => {
        if (fallbackSrc && currentSrc !== fallbackSrc) {
            setCurrentSrc(fallbackSrc);
        } else {
            setStatus("failed");
        }
    };

    if (status === "failed" || !currentSrc) {
        return <div className={fallbackClassName}>?</div>;
    }

    return (
        <>
            {status === "loading" && (
                <div className="char-img-loader" aria-hidden="true">
                    <span className="char-spinner" />
                </div>
            )}
            <img
                src={currentSrc}
                alt={alt}
                loading="lazy"
                referrerPolicy="no-referrer"
                className={status === "loaded" ? "img-ready" : "img-loading"}
                onLoad={() => setStatus("loaded")}
                onError={handleError}
            />
        </>
    );
}

export default CharacterImage;
