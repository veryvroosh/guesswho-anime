import { Link } from "react-router";

function Home() {
    return (
        <div id="homepage">
            <div className="home-band-top" aria-hidden="true" />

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

            <div className="home-band-bottom" aria-hidden="true" />
        </div>
    );
}

export default Home;
