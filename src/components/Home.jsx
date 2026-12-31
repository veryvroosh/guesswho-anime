import { Link } from "react-router";

function Home() {
    return (
        <div id="homepage">
            <div className="home-hero">
                <div className="home-eyebrow">ANIME EDITION</div>
                <h1 className="home-title">
                    Guess Who<span>?</span>
                </h1>
                <p className="home-subtitle">
                    Build a custom anime character board, share one code, and outguess your friend.
                </p>
                <div className="home-actions">
                    <Link to="/create" className="home-cta primary-btn">
                        Create Game
                    </Link>
                    <Link to="/play" className="home-cta secondary-cta">
                        Play With Code
                    </Link>
                </div>
            </div>
        </div>
    );
}

export default Home;
