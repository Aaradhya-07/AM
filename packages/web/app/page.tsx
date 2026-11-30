import Link from "next/link";

import { AsciiAquarium } from "../components/ui/ascii-aquarium";
import { AlphaMotion } from "./components/alpha-interactions";
import { SiteFooter } from "./components/site-footer";
import { SiteHeader } from "./components/site-header";
import styles from "./home.module.css";

const heroSpecs = [
  "1–12 Proportional Vertical DAG Slices",
  "2-Option Repo-Calibrated Model Router",
  "Git History Back-Testing",
  "Live 127.0.0.1 Bridge & MCP Cockpit",
] as const;

const benefits = [
  {
    title: "Right-sized vertical slices, never generic templates",
    description:
      "Clarify high-leverage domain forks first, then decompose work by shippable capability—from a 2-slice micro fix to a 12-slice distributed system with parallel DAG waves.",
  },
  {
    title: "Models learned on your actual repository",
    description:
      "Back-test candidate models against your real Git commits in isolated worktrees. Hierarchical Empirical Bayes and a GPU-trained neural router learn which model wins per package.",
  },
  {
    title: "Mindful frontier power without wasted burn",
    description:
      "Every slice gives you two calibrated model choices—deploying frontier reasoning where concurrency or security demands it, balanced workhorses on real features, and $0 local OSS on bounded slices.",
  },
  {
    title: "Contract-jailed execution & live Drift Radar",
    description:
      "Compile deterministic allowedGlobs, .env* secret blocks, check gates, and cross-vendor reviewers into CLAUDE.md, AGENTS.md, Cursor rules, and the live MCP Cockpit.",
  },
];

const enginePillars = [
  {
    title: "3-Level Empirical Bayes + Neural Router (99.7% rank accuracy)",
    detail:
      "Blends stack fingerprints, repository-wide pass/rework history, and package-specific outcomes (e.g. packages/web vs packages/cli) in under 0.02ms.",
  },
  {
    title: "Side-by-side 2-Option Model Picker on every slice",
    detail:
      "Compare Option 1 (Recommended) against Option 2 (Quality step-up, leaner fast tier, or self-hosted Qwen/Gemma on your GPU) and switch with one click.",
  },
  {
    title: "Multimodal wireframes + zero-copy local bridge",
    detail:
      "Drop UI screenshots or architecture diagrams into the planner—even on self-hosted vision GGUFs—and apply or verify slices live over 127.0.0.1.",
  },
] as const;

const workflow = [
  {
    title: "Clarify ideas & wireframes",
    description:
      "Describe a feature, attach UI mockups, or sync your local repo over 127.0.0.1. Answer 2–4 targeted architectural fork questions.",
  },
  {
    title: "Inspect DAG & 2 model picks",
    description:
      "Review explicit architecture trade-offs, parallelizable vertical slices, token budgets, and two quality-calibrated model options per slice.",
  },
  {
    title: "Hand off via Bridge or MCP",
    description:
      "Apply in one click to Antigravity, Codex, Claude Code, Cursor, or your local OSS runner with file-glob contracts locked.",
  },
  {
    title: "Verify & compound win-rates",
    description:
      "Gate every slice against scope globs and trust-boundary Drift Radar. Verified outcomes feed back into your repo’s routing priors.",
  },
];

export default function HomePage() {
  return (
    <div className={`alpha alpha-page ${styles.page}`}>
      <a href="#main" className="alpha-skip">
        Skip to content
      </a>
      <div className={styles.aquarium} aria-hidden="true">
        <AsciiAquarium style={{ minHeight: 0 }} />
      </div>
      <div className={styles.header}>
        <SiteHeader tone="dark" />
      </div>
      <main className={styles.main} tabIndex={-1} id="main">
        <section className={styles.hero} aria-labelledby="home-heading">
          <div className={`alpha-shell ${styles.heroCopy}`}>
            <span className={styles.heroEyebrow}>
              Architecture · Empirical Model Routing · Slice Contracts
            </span>
            <h1 id="home-heading">
              From idea to <br />
              <em>calibrated build.</em>
            </h1>
            <p>
              AnvilMark turns rough software ideas and wireframes into locked
              architecture decisions, right-sized vertical DAG slices, two
              repo-calibrated model picks per step, and enforceable agent
              contracts.
            </p>
            <div className={styles.heroActions}>
              <Link href="/beta" className={styles.primaryAction}>
                Try the planner <span aria-hidden="true">↗</span>
              </Link>
              <Link href="/start" className={styles.secondaryAction}>
                Work locally <span aria-hidden="true">→</span>
              </Link>
            </div>
            <ul className={styles.heroSpecs} aria-label="Platform highlights">
              {heroSpecs.map((spec) => (
                <li key={spec}>{spec}</li>
              ))}
            </ul>
          </div>
          <a className={styles.methodLink} href="#why-anvilmark">
            Why plan first? <span aria-hidden="true">↓</span>
          </a>
        </section>

        <div className={styles.details}>
          <section
            id="why-anvilmark"
            className={`alpha-shell ${styles.benefits}`}
            aria-labelledby="benefits-heading"
          >
            <h2 id="benefits-heading" data-alpha-reveal>
              Why plan <em>before you build?</em>
            </h2>
            <ul className={styles.benefitList} role="list">
              {benefits.map(({ title, description }) => (
                <li key={title} data-alpha-reveal>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ul>
          </section>

          <section
            id="engine"
            className={`alpha-shell ${styles.showcase}`}
            aria-labelledby="engine-heading"
          >
            <div className={styles.showcaseCopy} data-alpha-reveal>
              <span className={styles.showcaseEyebrow}>
                REPO-SPECIFIC INTELLIGENCE
              </span>
              <h2 id="engine-heading">
                Routed to <em>your codebase,</em> not guesswork.
              </h2>
              <p className={styles.showcaseLead}>
                Stop burning specialist frontier quota on Todo CRUD—or starving
                tricky auth and concurrency slices with weak models. AnvilMark
                learns from your Git history and verified slice outcomes.
              </p>
              <ul className={styles.pillarList}>
                {enginePillars.map((pillar) => (
                  <li key={pillar.title}>
                    <strong>{pillar.title}</strong>
                    <span>{pillar.detail}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div
              className={styles.previewShell}
              data-alpha-reveal
              aria-label="Example calibrated slice card"
            >
              <div className={styles.previewTop}>
                <span className={styles.previewBadge}>
                  SLICE 02 · WAVE 2 · FEATURE_INTEGRATION
                </span>
                <span className={styles.previewStatus}>
                  Drift Radar: Aligned ✓
                </span>
              </div>

              <div className={styles.previewSliceHead}>
                <h3>Keyset Cursor Pagination for Audit Events</h3>
                <p>
                  Replace O(N) OFFSET scans in packages/api with an indexed{" "}
                  (created_at DESC, id DESC) cursor and regression suite.
                </p>
              </div>

              <div className={styles.previewOptionsGrid}>
                <div className={styles.previewOptionPrimary}>
                  <div className={styles.previewOptionMeta}>
                    <span>● Option 1 · Recommended</span>
                    <span>~$0.05</span>
                  </div>
                  <strong>Claude Sonnet 5.5</strong>
                  <p>
                    Proven 11/12 first-pass (92%) in packages/api with 8% line
                    rework. Balanced workhorse without specialist overkill.
                  </p>
                </div>

                <div className={styles.previewOptionSecondary}>
                  <div className={styles.previewOptionMeta}>
                    <span>○ Option 2 · Local GPU</span>
                    <span>$0.00</span>
                  </div>
                  <strong>Qwen 3 Coder 30B</strong>
                  <p>
                    Proven 6/7 first-pass (86%) on repo backend slices via
                    am-server when conserving cloud subscription quota.
                  </p>
                </div>
              </div>

              <div className={styles.previewContractBar}>
                <span>
                  Scope: <code>packages/api/**</code>
                </span>
                <span>
                  Blocked: <code>.env*</code>
                </span>
                <span>
                  Reviewer: <code>openai</code>
                </span>
              </div>
            </div>
          </section>

          <section
            id="the-method"
            className={`alpha-shell ${styles.workflow}`}
            aria-labelledby="workflow-heading"
          >
            <h2 id="workflow-heading" data-alpha-reveal>
              How AnvilMark works
            </h2>
            <ol className={styles.steps} role="list">
              {workflow.map(({ title, description }, index) => (
                <li key={title} data-alpha-reveal>
                  <span
                    className={`alpha-label ${styles.stepNumber}`}
                    aria-hidden="true"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ol>
          </section>

          <section
            className={`alpha-shell ${styles.closing}`}
            aria-labelledby="start-heading"
          >
            <h2 id="start-heading" data-alpha-reveal>
              Plan your <em>next build.</em>
            </h2>
            <p data-alpha-reveal>
              Start in the browser studio or connect your local Git repository
              over loopback and MCP in under a minute.
            </p>
            <div className={styles.heroActions} data-alpha-reveal>
              <Link href="/beta" className={styles.primaryAction}>
                Try the planner <span aria-hidden="true">↗</span>
              </Link>
              <Link href="/start" className={styles.secondaryAction}>
                Set up local control plane <span aria-hidden="true">→</span>
              </Link>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
      <AlphaMotion />
    </div>
  );
}
