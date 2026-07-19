# demand-miner

Turn a broad market query into a ranked, evidence-backed brief of what your market
actually wants, before you write a word of copy or build an offer.

You give it an industry or an ICP. It discovers the communities, harvests real
demand signals (complaints, questions, and giveaway posts), and uses Claude to
cluster them into the strongest painpoints, then maps each to something you can
act on. You do not supply the sources or the threads. It finds them.

Two playbooks off one harvest:

- **`offers`** (default) — what to **build**: ranked painpoints mapped to a lead
  magnet and a front-end offer, scored against the value equation.
- **`messages`** — what to **say**: the exact language your market uses, ranked
  by intensity, turned into questions and cold-outbound hooks.

## How it works

1. **Expand** (Claude) — your broad query becomes an ICP, keywords, painpoint
   phrasings, candidate subreddits, and lead-magnet signal phrases. This is what
   removes the need to know your sources up front.
2. **Harvest** — each source finds its real communities and pulls posts,
   comments, and engagement into a normalized signal.
3. **Synthesize** (Claude) — signals are clustered and ranked by validated
   demand (frequency x engagement x relevance), then written up as a brief.
4. **Output** — a Markdown brief plus JSON in `outputs/`.

## Quickstart

```bash
git clone <this-repo>
cd demand-miner
npm install
cp .env.example .env      # then add your ANTHROPIC_API_KEY (and APIFY_TOKEN)
npm run mine -- "fractional CFO services for B2B SaaS founders"
```

Requires **Node 20+**.

## CLI

```
npm run mine -- "<broad query>" [--mode offers|messages] [--sources reddit,hackernews] [--linkedin] [--limit 25] [--comments] [--recent | --days N]
```

| Flag | Default | Meaning |
|---|---|---|
| `--mode` | `offers` | `offers` (what to build) or `messages` (what to say) |
| `--sources` | `reddit,hackernews` | Comma-list of sources to harvest |
| `--linkedin` | off | Opt in to LinkedIn giveaway mining (see the ToS note below) |
| `--limit` | `25` | Target signal count per source |
| `--comments` | off | Also pull comments (richer voice-of-customer; costs more) |
| `--recent` / `--days N` | ~5yr | Narrow the time window (`--recent` = 90 days) |

Examples:

```bash
npm run mine -- "lower-middle-market M&A advisory" --comments
npm run mine -- "cold email agencies" --mode messages
npm run mine -- "developer tools for data teams" --linkedin --limit 40
```

## Sources

| Source | Auth | Notes |
|---|---|---|
| **Hacker News** | none | Free Algolia search. Strong for B2B / SaaS / technical pain. |
| **Reddit** | `APIFY_TOKEN` (recommended) | Searches *within* topical subreddits, not globally. The free `trudax/reddit-scraper-lite` actor returns content but no engagement counts. Without Apify it falls back to Reddit's public JSON, which is often blocked from datacenter IPs. |
| **LinkedIn** | `APIFY_TOKEN` + `LINKEDIN_APIFY_ACTOR`, and `--linkedin` | **Opt-in.** Giveaway posts are a validated-demand signal (hundreds of people commenting to grab a free asset). See the ToS note. |

## Cost

The tool uses **your** API keys. A broad three-part run (Reddit + Hacker News +
LinkedIn, `--limit 50 --comments`) costs roughly **$0.65**: about $0.30 Apify for
Reddit (comments roughly triple it), about $0.23 Apify for LinkedIn, and about
$0.15 Anthropic. A lean run (no comments, `--limit 25`) is closer to $0.25. Read
your true Apify cost from each run's `usageTotalUsd` in the Apify console.

## A few honest caveats

- **Engagement is not intent.** Giveaway comments can be freebie-seekers and
  upvotes are attention, not budget. Treat the brief as a ranked hypothesis list,
  not gospel.
- **Source mix follows your ICP.** For a technical ICP, Hacker News dominates the
  citations. For a traditional SMB-owner ICP, Reddit does. One source dominating
  usually just means it is the more representative crowd for that audience.
- **LinkedIn scraping is against LinkedIn's Terms of Service.** It is off by
  default for that reason. If you enable `--linkedin`, you are choosing to accept
  that. Reddit and Hacker News alone carry the rawest pain language.

## Credits

Inspired by the open-source [`reddit-find`](https://github.com/LeadGrowGTM/reddit-find)
tool. No code was copied. Two frameworks are referenced in the `messages`
playbook and reimplemented here in our own code: **existential data points (EDP)**,
after Jordan Crawford, and the **poke-the-bear** question, after Josh Braun.

## License

MIT. See [LICENSE](LICENSE).
