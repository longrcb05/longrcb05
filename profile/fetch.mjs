import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_DIR = path.join(__dirname, 'data');
const OUTPUT_PATH = path.join(DATA_DIR, 'github.json');
const GRAPHQL_ENDPOINT = 'https://api.github.com/graphql';

const USER_OVERVIEW_QUERY = `
query ProfileOverview($login: String!, $repoCursor: String) {
  user(login: $login) {
    login
    name
    followers {
      totalCount
    }
    pullRequests(states: [OPEN, CLOSED, MERGED]) {
      totalCount
    }
    issues(states: [OPEN, CLOSED]) {
      totalCount
    }
    contributionsCollection {
      contributionYears
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            weekday
            contributionLevel
          }
        }
      }
    }
    repositories(
      first: 100
      after: $repoCursor
      ownerAffiliations: OWNER
      isFork: false
      privacy: PUBLIC
      orderBy: { field: PUSHED_AT, direction: DESC }
    ) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        name
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;

const YEAR_COMMITS_QUERY = `
query YearCommits($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      restrictedContributionsCount
    }
  }
}
`;

async function graphqlRequest(token, query, variables) {
  const response = await fetch(GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'profile-cards-generator',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub GraphQL API returned ${response.status}: ${body.slice(0, 300)}`);
  }

  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(`GitHub GraphQL errors: ${payload.errors.map((e) => e.message).join('; ')}`);
  }
  return payload.data;
}

function levelToNumber(level) {
  switch (level) {
    case 'FIRST_QUARTILE':
      return 1;
    case 'SECOND_QUARTILE':
      return 2;
    case 'THIRD_QUARTILE':
      return 3;
    case 'FOURTH_QUARTILE':
      return 4;
    default:
      return 0;
  }
}

function computeStreaks(weeks) {
  const days = weeks
    .flatMap((w) => w.contributionDays)
    .sort((a, b) => a.date.localeCompare(b.date));

  let longest = { count: 0, start: null, end: null };
  let runCount = 0;
  let runStart = null;

  for (const day of days) {
    if (day.contributionCount > 0) {
      if (runCount === 0) runStart = day.date;
      runCount += 1;
      if (runCount > longest.count) {
        longest = { count: runCount, start: runStart, end: day.date };
      }
    } else {
      runCount = 0;
      runStart = null;
    }
  }

  // Current streak: check from latest day (allow today to be 0 if yesterday was active)
  let current = { count: 0, start: null, end: null };
  if (days.length > 0) {
    let idx = days.length - 1;
    if (days[idx].contributionCount === 0 && idx > 0 && days[idx - 1].contributionCount > 0) {
      idx -= 1;
    }
    if (days[idx].contributionCount > 0) {
      const end = days[idx].date;
      let start = end;
      let count = 0;
      while (idx >= 0 && days[idx].contributionCount > 0) {
        start = days[idx].date;
        count += 1;
        idx -= 1;
      }
      current = { count, start, end };
    }
  }

  return { current, longest };
}

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log(
      '[profile/fetch] No GITHUB_TOKEN set — skipping GitHub API fetch. Cards will render with clearly labelled sample data.'
    );
    return;
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const username = config.username;
  if (!username) {
    throw new Error('Missing "username" in profile/config.json');
  }

  console.log(`[profile/fetch] Fetching public GitHub data for @${username}...`);

  let repoCursor = null;
  let hasNextPage = true;
  let userSnapshot = null;
  const allRepos = [];

  while (hasNextPage) {
    const data = await graphqlRequest(token, USER_OVERVIEW_QUERY, {
      login: username,
      repoCursor,
    });

    if (!data?.user) {
      throw new Error(`GitHub user "${username}" not found.`);
    }

    if (!userSnapshot) {
      userSnapshot = data.user;
    }

    const repos = data.user.repositories;
    allRepos.push(...(repos.nodes || []));
    hasNextPage = Boolean(repos.pageInfo?.hasNextPage);
    repoCursor = repos.pageInfo?.endCursor || null;
  }

  // Sum commits across all contribution years so lifetime commits are accurate
  const years = userSnapshot.contributionsCollection?.contributionYears || [];
  let totalCommits =
    (userSnapshot.contributionsCollection?.totalCommitContributions || 0) +
    (userSnapshot.contributionsCollection?.restrictedContributionsCount || 0);

  if (years.length > 1) {
    let yearlySum = 0;
    for (const year of years) {
      const from = `${year}-01-01T00:00:00Z`;
      const to = `${year}-12-31T23:59:59Z`;
      const yearData = await graphqlRequest(token, YEAR_COMMITS_QUERY, {
        login: username,
        from,
        to,
      });
      const col = yearData?.user?.contributionsCollection;
      if (col) {
        yearlySum += (col.totalCommitContributions || 0) + (col.restrictedContributionsCount || 0);
      }
    }
    if (yearlySum > totalCommits) {
      totalCommits = yearlySum;
    }
  }

  // Aggregate stars and language sizes across owned non-fork public repos
  let totalStars = 0;
  const langMap = new Map();

  for (const repo of allRepos) {
    totalStars += repo.stargazerCount || 0;
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      if (!name) continue;
      const existing = langMap.get(name) || {
        name,
        color: edge.node?.color || null,
        bytes: 0,
      };
      existing.bytes += edge.size || 0;
      if (!existing.color && edge.node?.color) existing.color = edge.node.color;
      langMap.set(name, existing);
    }
  }

  const totalBytes = [...langMap.values()].reduce((acc, item) => acc + item.bytes, 0);
  const languages = [...langMap.values()]
    .sort((a, b) => b.bytes - a.bytes)
    .map((item) => ({
      name: item.name,
      color: item.color,
      bytes: item.bytes,
      percent: totalBytes > 0 ? Number(((item.bytes / totalBytes) * 100).toFixed(2)) : 0,
    }));

  const rawCalendar = userSnapshot.contributionsCollection.contributionCalendar;
  const weeks = (rawCalendar.weeks || []).map((week) => ({
    days: (week.contributionDays || []).map((day) => ({
      date: day.date,
      count: day.contributionCount,
      weekday: day.weekday,
      level: levelToNumber(day.contributionLevel),
    })),
  }));

  const streaks = computeStreaks(rawCalendar.weeks || []);

  const output = {
    isSample: false,
    fetchedAt: new Date().toISOString(),
    username: userSnapshot.login,
    stats: {
      commits: totalCommits,
      prs: userSnapshot.pullRequests?.totalCount || 0,
      issues: userSnapshot.issues?.totalCount || 0,
      stars: totalStars,
      repos: userSnapshot.repositories?.totalCount ?? allRepos.length,
      followers: userSnapshot.followers?.totalCount || 0,
    },
    languages,
    calendar: {
      totalContributions: rawCalendar.totalContributions || 0,
      weeks,
      currentStreak: streaks.current,
      longestStreak: streaks.longest,
    },
  };

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');

  console.log(
    `[profile/fetch] Saved ${path.relative(ROOT_DIR, OUTPUT_PATH)} ` +
      `(commits=${output.stats.commits}, prs=${output.stats.prs}, issues=${output.stats.issues}, ` +
      `stars=${output.stats.stars}, repos=${output.stats.repos}, langs=${languages.length}).`
  );
}

main().catch((err) => {
  console.error(`[profile/fetch] Error: ${err.message}`);
  process.exit(1);
});
