import { Link } from "react-router";

function Home() {
    return (
        <div id="homepage">
            <div className="home-card">
                <h1 className="home-title">
                    Guess Who? <span>Anime</span>
                </h1>
                <p className="home-subtitle">
                    Pick your favorite anime, generate a shareable board code, and play Guess Who
                    with a friend using the most popular characters from those shows.
                </p>
                <div className="home-actions">
                    <Link to="/create" className="btn-link primary-btn">
                        Create Game
                    </Link>
                    <Link to="/play" className="btn-link">
                        Play With Code
                    </Link>
                </div>
            </div>
        </div>
    );
}

export default Home;
