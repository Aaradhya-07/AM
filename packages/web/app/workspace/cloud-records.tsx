"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { SyncedRepoRecord } from "../../lib/cloud-outcomes";
import { PRERUN_CLOUD_RECORD } from "../../lib/prerun-showcase";
import { useAuth } from "../components/auth-provider";
import { RepoPerformanceReport } from "../components/repo-performance-report";
import styles from "./cloud-records.module.css";

export function CloudRecords() {
  const { user, loading: authLoading } = useAuth();
  const [records, setRecords] = useState<SyncedRepoRecord[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);
  const [showShowcase, setShowShowcase] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSyncedRepos = useCallback(async () => {
    if (!user) return;
    setFetching(true);
    setError(null);
    try {
      const res = await fetch("/api/cloud/outcomes", { cache: "no-store" });
      const data = (await res.json()) as {
        ok?: boolean;
        records?: SyncedRepoRecord[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Could not fetch synced repository reports.");
        return;
      }
      const list = data.records ?? [];
      setRecords(list);
      setSelectedRepo((prev) =>
        prev && list.some((r) => r.repoName === prev)
          ? prev
          : (list[0]?.repoName ?? null),
      );
    } catch {
      setError("Could not reach cloud outcomes service.");
    } finally {
      setFetching(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      void loadSyncedRepos();
    } else {
      setRecords([]);
      setSelectedRepo(null);
    }
  }, [user, loadSyncedRepos]);

  if (authLoading) return null;

  if (!user) {
    return (
      <section
        className={styles.section}
        aria-label="Optional cloud-synced repository reports"
      >
        <div className={styles.banner}>
          <div className={styles.bannerText}>
            <strong>
              Option 1 · Sync repository usage, cost &amp; win-rate reports via
              Google Sign-In
            </strong>
            <p>
              Sign in with the same Google account in your browser and terminal
              (<code>npx anvilmark login</code>) to view metadata-only repo
              reports here—or preview the pre-run 14-run showcase right now.
            </p>
          </div>
          <div className={styles.bannerActions}>
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={() => setShowShowcase((v) => !v)}
            >
              {showShowcase
                ? "Hide Pre-Run Showcase"
                : "⚡ Preview Pre-Run Report (14 runs)"}
            </button>
            <Link href="/login" className={styles.primaryLink}>
              Sign in with Google ↗
            </Link>
          </div>
        </div>
        {showShowcase && (
          <RepoPerformanceReport
            outcomes={PRERUN_CLOUD_RECORD.payload.outcomes}
            sourceKind="showcase"
            branch={PRERUN_CLOUD_RECORD.payload.branch}
            commitSha={PRERUN_CLOUD_RECORD.payload.commitSha}
            usageTotals={PRERUN_CLOUD_RECORD.payload.usageTotals}
            verification={PRERUN_CLOUD_RECORD.payload.verification}
            onClearOutcomes={() => setShowShowcase(false)}
          />
        )}
      </section>
    );
  }

  const active = showShowcase
    ? PRERUN_CLOUD_RECORD
    : (records.find((r) => r.repoName === selectedRepo) ?? records[0] ?? null);

  return (
    <section
      className={styles.section}
      aria-label="Cloud-synced repository usage and learning reports"
    >
      <div className={styles.banner}>
        <div className={styles.bannerText}>
          <strong>Synced Repository Reports · {user.email}</strong>
          <p>
            Metadata-only token usage, observed cost, contract verdicts, and
            Empirical Bayes model win-rates synced from your CLI / MCP (zero
            source code uploaded).
          </p>
        </div>
        <div className={styles.bannerActions}>
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={() => setShowShowcase((v) => !v)}
          >
            {showShowcase
              ? "Back to My Synced Repos"
              : "⚡ Load Pre-Run Showcase (14 runs)"}
          </button>
          <button
            type="button"
            className={styles.ghostBtn}
            disabled={fetching}
            onClick={() => void loadSyncedRepos()}
          >
            {fetching ? "Refreshing…" : "Refresh"}
          </button>
          <Link href="/cli-auth" className={styles.ghostBtn}>
            Link CLI / MCP session ↗
          </Link>
        </div>
      </div>

      {error && (
        <div className="alpha-error" role="alert">
          {error}
        </div>
      )}

      {!showShowcase && records.length > 1 && (
        <div className={styles.repoTabs} role="tablist">
          {records.map((rec) => (
            <button
              key={rec.repoName}
              type="button"
              role="tab"
              aria-selected={active?.repoName === rec.repoName}
              className={`${styles.repoTab} ${
                active?.repoName === rec.repoName ? styles.repoTabActive : ""
              }`}
              onClick={() => setSelectedRepo(rec.repoName)}
            >
              {rec.repoName} ({rec.payload.usageTotals.totalRuns} runs)
            </button>
          ))}
        </div>
      )}

      {active ? (
        <RepoPerformanceReport
          outcomes={active.payload.outcomes}
          sourceKind={showShowcase ? "showcase" : "cloud"}
          accountEmail={showShowcase ? null : user.email}
          branch={active.payload.branch}
          commitSha={active.payload.commitSha}
          usageTotals={active.payload.usageTotals}
          verification={active.payload.verification}
          onClearOutcomes={
            showShowcase ? () => setShowShowcase(false) : undefined
          }
        />
      ) : (
        !fetching && (
          <div className={styles.emptyCloud}>
            <strong>No repositories synced to {user.email} yet.</strong>
            <span>
              In any local repository, authenticate once in your browser and
              sync metadata-only usage &amp; outcomes—or click{" "}
              <em>Load Pre-Run Showcase</em> above to preview a full 14-run
              report:
            </span>
            <code>npx anvilmark login &amp;&amp; npx anvilmark sync</code>
          </div>
        )
      )}
    </section>
  );
}
