import { Link } from "react-router";

function Home() {
    return (
        <div id="homepage">
            <main className="home-stage">
                <Link to="/create" className="home-side-btn home-btn-create">
                    Create Game
                </Link>

                <div className="home-center">
                    <h1 className="home-title">
                        Guess Who?<span className="title-star">*</span>
                    </h1>
                    <p className="home-footnote">*anime &amp; video games edition</p>
                </div>

                <Link to="/play" className="home-side-btn home-btn-play">
                    Play
                </Link>
            </main>

            <footer className="home-footer">
                <span>made by vroosh</span>
                <span className="footer-sep">·</span>
                <a
                    href="https://github.com/veryvroosh/guesswho-anime"
                    target="_blank"
                    rel="noreferrer"
                >
                    GitHub
                </a>
            </footer>
        </div>
    );
}

export default Home;
