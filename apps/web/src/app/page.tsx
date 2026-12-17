import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { PricingTable } from "@/components/PricingTable";
import { SiteFooter } from "@/components/SiteFooter";
import { UserMenu } from "@/components/UserMenu";
import { Snowfall } from "@/components/Snowfall";
import { ContractSheet, LawCards } from "@/components/landing/ContractSheet";
import { HeroPanels } from "@/components/landing/HeroPanels";
import { Reveal } from "@/components/landing/Reveal";
import { comingYear, seasonFor } from "@/lib/season";
import { loadLanding } from "@/lib/siteContent";
import { getT } from "@/lib/i18n/server";
import styles from "./landing.module.css";
import type { Metadata } from "next";
import { canonical, jsonLd, organizationJsonLd } from "@/lib/seo";


const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
export const metadata: Metadata = { alternates: canonical("/") };

// re-render every minute: the admin's texts (#265) and the seasonal content show up without a deploy
export const revalidate = 60;

export default async function Landing() {
  const { t: tr, lang } = await getT();
  const t = await loadLanding(lang, tr);
  const now = new Date();
  const festive = seasonFor(now) === "newyear";
  return (
    <>
      <SiteHeader
        tone="dark"
        right={
          <UserMenu
            extra={
              <>
                <a href="#how" className="hide-sm">{tr("home.how")}</a>
                <a href="#pricing" className="hide-sm">{tr("nav.pricing")}</a>
              </>
            }
          />
        }
      />
      {/* #369: who we are and where to search, for search engines */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(organizationJsonLd(SITE)) }} />
      {/* #321: a marketing page has nothing to copy — a stray drag highlights nothing */}
      <main id="main" className="noselect">
        {/* #301: the night band — forest black, an emerald glow, the five panels */}
        <div className={styles.night}>
          <Snowfall rgb="221, 237, 229" count={40} />
          {t.announcement && (
            <p className={`wrap ${styles.festive}`} data-testid="announcement" role="status">
              <span>{t.announcement}</span>
            </p>
          )}
          {festive && (
            <p className={`wrap ${styles.festive}`} data-testid="festive">
              <span className={styles.greeting}>{tr("home.festive", { year: comingYear(now) })}</span>
              <span>
                {tr("home.festiveText")}{" "}
                <Link href="/register?utm_content=newyear">{tr("home.festiveLink")}</Link>.
              </span>
            </p>
          )}
          <section className={`wrap ${styles.hero}`} aria-labelledby="hero-h">
            <p className={styles.eyebrow}><span className={styles.dot} />{tr("home.eyebrow")}</p>
            <h1 id="hero-h" className={styles.headline}>
              {t.hero_title} <em>{t.hero_accent}</em>
            </h1>
            <div className={styles.heroFoot}>
              <p className={styles.lede}>{t.hero_lede}</p>
              <div className={styles.ctaRow}>
                <Link href="/register?utm_content=hero" className={`btn ${styles.cta}`}>{t.cta_label}</Link>
                <a href="#contract" className={styles.ctaGhost}>{tr("home.example")}</a>
                <span className={styles.ctaNote}>{t.cta_note}</span>
              </div>
            </div>
            <HeroPanels />
          </section>
        </div>

        {/* the contract demo: a split screen, the marked-up sheet on the right */}
        <div className={styles.desk}>
          <section id="contract" className={`wrap ${styles.split}`} aria-labelledby="proof-h" data-reveal>
            <div className={styles.splitText}>
              <p className={styles.kicker}>{tr("home.k1")}</p>
              <h2 id="proof-h" className={styles.proofHead}>{tr("home.proofHead")}</h2>
              <p className={styles.splitLede}>
                {tr("home.proofLede")}
              </p>
              <ol className={styles.legend}>
                <li><i data-k="breach" />{tr("home.legendBreach")}</li>
                <li><i data-k="marker" />{tr("home.legendMarker")}</li>
                <li><i data-k="ok" />{tr("home.legendOk")}</li>
              </ol>
            </div>
            <ContractSheet />
          </section>

          <section className={`wrap ${styles.proof}`} aria-label={tr("home.cardsLabel")} data-reveal>
            <p className={styles.hoverHint}>{tr("home.hoverHint")}</p>
            <LawCards />
          </section>
        </div>

        <div className={styles.below}>
        <section id="how" className={`wrap ${styles.how}`} aria-labelledby="how-h" data-reveal>
          <p className={styles.kicker}>{tr("home.k2")}</p>
          <h2 id="how-h">{t.how_title}</h2>
          <ol className={styles.steps}>
            <li><h3>{t.step1_title}</h3><p>{t.step1_text}</p></li>
            <li><h3>{t.step2_title}</h3><p>{t.step2_text}</p></li>
            <li><h3>{t.step3_title}</h3><p>{t.step3_text}</p></li>
          </ol>
        </section>

        <section className={`wrap ${styles.trust}`} aria-labelledby="trust-h" data-reveal>
          <h2 id="trust-h" className={styles.quote}>
            {t.trust_quote}
          </h2>
          <ul className={styles.rules}>
            <li><strong>{tr("home.rule1")}</strong>{tr("home.rule1Text")}</li>
            <li><strong>{tr("home.rule2")}</strong>{tr("home.rule2Text")}</li>
            <li><strong>{tr("home.rule3")}</strong>{tr("home.rule3Text")}</li>
          </ul>
        </section>

        <section className={`wrap ${styles.versus}`} aria-labelledby="versus-h" data-reveal>
          <p className={styles.kicker}>{tr("home.k3")}</p>
          <h2 id="versus-h">{t.versus_title}</h2>
          <div className={styles.versusGrid}>
            <div>
              <h3>{tr("home.adiletBot")}</h3>
              <p>{t.versus_adilet}</p>
            </div>
            <div className={styles.versusUs}>
              <h3>ZanNote</h3>
              <p>{t.versus_us}</p>
            </div>
          </div>
        </section>

        <section id="pricing" className={`wrap ${styles.pricing}`} aria-labelledby="pricing-h" data-reveal>
          <p className={styles.kicker}>{tr("home.k4")}</p>
          <h2 id="pricing-h">{tr("home.pricing")}</h2>
          <PricingTable />
        </section>

        <section className={styles.finale} aria-labelledby="finale-h" data-reveal>
          <div className="wrap">
            <h2 id="finale-h" className={styles.finaleHead}>{tr("home.finale")} <em>{tr("home.finaleAccent")}</em></h2>
            <div className={styles.ctaRow}>
              <Link href="/register?utm_content=final" className={`btn ${styles.cta}`}>{t.cta_label}</Link>
              <Link href="/library" className={styles.ctaGhost}>{tr("home.openLibrary")}</Link>
            </div>
          </div>
        </section>
        </div>
        <Reveal />
      </main>
      <SiteFooter />
    </>
  );
}
