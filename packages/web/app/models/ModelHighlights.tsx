import { readLatestArenaHighlights } from "../../lib/arena-db";
import type { ModelCatalogPayload } from "../../lib/model-catalog-db";

const boards = [
  { config: "agent", label: "Agent Arena", dataset: "agent" },
  { config: "webdev", label: "WebDev Arena", dataset: "webdev" },
  { config: "text", label: "Text Arena", dataset: "text" },
] as const;

// Arena lists evaluated configurations under its own names. Link only
// configurations reviewed against the release and Arena's changelog.
const releaseNotes: Partial<
  Record<string, { source: string; summary: string; arenaName: string }>
> = {
  "meta/muse-ember-1.1": {
    source: "https://research.meta.ai/blog/muse-ember-1-1",
    summary:
      "Meta’s lightweight reasoning update targets the work agents repeat at scale, including tool calls, routing, and coding subtasks.",
    arenaName: "Muse Ember 1.1 (Max)",
  },
  "alibaba/qwen4-35b-a3b": {
    source: "https://huggingface.co/Qwen/Qwen4-35B-A3B",
    summary:
      "Alibaba’s open-weight Qwen release combines image understanding and tool use with a roughly one-million-token context window.",
    arenaName: "Qwen4-35B-A3B",
  },
  "minimax/MiniMax-M4": {
    source: "https://github.com/MiniMax-AI/MiniMax-M4",
    summary:
      "MiniMax’s multimodal flagship is built for long-running coding and agent tasks.",
    arenaName: "MiniMax-M4",
  },
};

const companyNames: Partial<Record<string, string>> = {
  alibaba: "Alibaba",
  anthropic: "Anthropic",
  google: "Google",
  meta: "Meta",
  minimax: "MiniMax",
  openai: "OpenAI",
  stepfun: "StepFun",
  xai: "xAI",
  zhipuai: "Zhipu AI",
};

const dateLabel = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function boardSource(dataset: string) {
  return `https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/viewer/${dataset}/latest`;
}

export function ModelHighlights({ catalog }: { catalog: ModelCatalogPayload }) {
  const reasoningIds = new Set(
    catalog.offers
      .filter((offer) => offer.reasoning === 1)
      .map((offer) => offer.canonical_model_id),
  );
  const snapshotDate = catalog.sources
    .find((source) => source.id === "modelsdev_releases")
    ?.fetched_at.slice(0, 10);
  const labs = new Set<string>();
  const releases = catalog.releases
    .filter((release) => {
      const date = release.release_date;
      if (
        !date ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !snapshotDate ||
        date > snapshotDate ||
        !release.output_modalities.includes("text") ||
        !reasoningIds.has(release.id) ||
        labs.has(release.creator)
      ) {
        return false;
      }
      // The catalog is ordered by release date, newest first.
      labs.add(release.creator);
      return true;
    })
    .slice(0, 3);

  const standings = readLatestArenaHighlights(
    boards.map((board) => board.config),
  );
  if (!releases.length && standings.every((rows) => rows.length === 0))
    return null;

  return (
    <section aria-labelledby="model-highlights" className="mb-8">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="model-highlights"
          className="text-2xl font-semibold sm:text-3xl"
        >
          Model highlights
        </h2>
        {snapshotDate && (
          <p className="font-mono text-xs text-slate-600">
            Catalog checked{" "}
            <time dateTime={snapshotDate}>
              {dateLabel.format(new Date(snapshotDate))}
            </time>
          </p>
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        {releases.length > 0 && (
          <div className="rounded-lg border border-slate-200 bg-white px-5 py-4 sm:px-6">
            <h3 className="text-base font-semibold">
              Recent reasoning model launches
            </h3>
            {releases.map((release, index) => {
              const note = releaseNotes[release.id];
              const date = release.release_date!;
              const ranks = boards.flatMap((board, boardIndex) => {
                const rating = standings[boardIndex]?.find(
                  (row) =>
                    row.organization === release.creator &&
                    row.model_name === note?.arenaName &&
                    row.published_date >= date,
                );
                return rating ? [{ board, rating }] : [];
              });
              const registry = `https://models.dev/models/${release.id.split("/").map(encodeURIComponent).join("/")}/`;
              const source = note?.source ?? release.source_url ?? registry;
              return (
                <article
                  key={release.id}
                  className={
                    index === 0
                      ? "mt-3 rounded-lg bg-blue-50 p-4 sm:p-5"
                      : "border-t border-slate-200 py-4 last:pb-1"
                  }
                >
                  <p className="text-xs font-medium text-slate-600">
                    {companyNames[release.creator] ?? release.creator} ·{" "}
                    <time dateTime={date}>
                      {dateLabel.format(new Date(date))}
                    </time>
                    {release.open_weights === 1 && " · Open weights"}
                  </p>
                  <h4
                    className={
                      index === 0
                        ? "mt-1 text-2xl font-semibold"
                        : "mt-1 text-lg font-semibold"
                    }
                  >
                    <a
                      href={`/models?release=${encodeURIComponent(release.id)}`}
                      className="hover:underline"
                    >
                      {release.name}
                    </a>
                  </h4>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {note?.summary ?? release.description}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    {ranks.map(({ board, rating }) => (
                      <a
                        key={board.config}
                        href={boardSource(board.dataset)}
                        className="font-medium text-blue-700 hover:underline"
                        title={rating.model_name}
                      >
                        #{rating.rank} in {board.label} ·{" "}
                        {dateLabel.format(new Date(rating.published_date))}
                      </a>
                    ))}
                    <a
                      href={source}
                      className="text-slate-600 underline underline-offset-2"
                    >
                      {source === registry
                        ? "Models.dev record"
                        : "Release source"}
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {standings.some((rows) => rows.some((row) => row.rank === 1)) && (
          <aside
            className="rounded-lg border border-slate-200 bg-white px-5 py-4 sm:px-6"
            aria-labelledby="arena-leaders"
          >
            <h3 id="arena-leaders" className="text-base font-semibold">
              Who leads in Arena?
            </h3>
            <p className="mt-1 text-sm leading-5 text-slate-600">
              Top-ranked configurations in each published leaderboard.
            </p>
            <ul className="mt-3 divide-y divide-slate-200">
              {boards.map((board, index) => {
                const leaders =
                  standings[index]?.filter((row) => row.rank === 1) ?? [];
                const first = leaders[0];
                if (!first) return null;
                return (
                  <li key={board.config} className="py-3">
                    <a
                      className="text-xs font-medium text-blue-700 hover:underline"
                      href={boardSource(board.dataset)}
                    >
                      {board.label}
                    </a>
                    <p className="mt-1 text-lg font-semibold leading-snug">
                      {leaders.map((row) => row.model_name).join(" / ")}
                    </p>
                    <time
                      className="mt-1 block text-xs text-slate-600"
                      dateTime={first.published_date}
                    >
                      {dateLabel.format(new Date(first.published_date))}
                    </time>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}
      </div>
    </section>
  );
}
