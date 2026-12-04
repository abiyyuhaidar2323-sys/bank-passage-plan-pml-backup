import DashboardEntry from "./dashboard-entry";
import RouteFilm from "./route-film";
import styles from "./home.module.css";

export default function Home() {
  return (
    <>
      <link rel="stylesheet" href="/sparta.css?v=glass-2" precedence="default" />
      <main className={styles.home} id="sparta-home">
        <header className={styles.header}>
          <div className="header-brand"><img className="header-pml" src="/pml-logo.png" alt="Patria Maritime Lines" width="600" height="297" /><img className="header-beyond" src="/beyond-logo.webp" alt="Beyond Maritime Solution" width="600" height="157" /></div>
          <img className="header-sparta" src="/sparta-wordmark.svg" alt="SPARTA" width={144} height={20} />
        </header>

        <div className={styles.hero}>
          <RouteFilm />
          <div className={styles.intro}>
            <h1><img src="/sparta-portal.png" alt="SPARTA" width={1000} height={139} /></h1>
            <p className={styles.expansion}>Sistem Pemantauan Armada Patria</p>
            <nav className={styles.actions} aria-label="Aplikasi SPARTA">
              <DashboardEntry />
              <a href="/kalkulator-muatan/">
                Kalkulator Muatan
              </a>
            </nav>
          </div>

        </div>
      </main>
    </>
  );
}
