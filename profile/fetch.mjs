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

const RECENT_COMMITS_QUERY = `
query RecentCommits($login: String!) {
  user(login: $login) {
    repositories(
      first: 10
      ownerAffiliations: OWNER
      isFork: false
      privacy: PUBLIC
      orderBy: { field: PUSHED_AT, direction: DESC }
    ) {
      nodes {
        name
        refs(refPrefix: "refs/heads/", first: 10) {
          nodes {
            name
            target {
              ... on Commit {
                history(first: 5) {
                  nodes {
                    oid
                    messageHeadline
                    committedDate
                    additions
                    deletions
                    author {
                      name
                      email
                      user {
                        login
                      }
                    }
                  }
                }
              }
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

async function restJson(url) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'profile-cards-generator',
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub REST ${res.status} for ${url}`);
  }
  return res.json();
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

function isAutomatedCommit(authorName, authorEmail, message) {
  const name = String(authorName || '').toLowerCase();
  const email = String(authorEmail || '').toLowerCase();
  const msg = String(message || '').toLowerCase();
  return (
    name.includes('[bot]') ||
    email.includes('[bot]') ||
    msg.startsWith('chore(profile): update animated svg cards')
  );
}

function computeStreaksFromDays(sortedDays) {
  let longest = { count: 0, start: null, end: null };
  let runCount = 0;
  let runStart = null;

  for (const day of sortedDays) {
    if (day.count > 0) {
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

  // Current streak: count backwards from latest day (allow today=0 if yesterday was active)
  let current = { count: 0, start: null, end: null };
  if (sortedDays.length > 0) {
    let idx = sortedDays.length - 1;
    if (sortedDays[idx].count === 0 && idx > 0 && sortedDays[idx - 1].count > 0) {
      idx -= 1;
    }
    if (sortedDays[idx].count > 0) {
      const end = sortedDays[idx].date;
      let start = end;
      let count = 0;
      while (idx >= 0 && sortedDays[idx].count > 0) {
        start = sortedDays[idx].date;
        count += 1;
        idx -= 1;
      }
      current = { count, start, end };
    }
  }

  return { current, longest };
}

function groupDaysIntoWeeks(sortedDays) {
  const weeks = [];
  let currentWeek = [];
  for (const day of sortedDays) {
    if (day.weekday === 0 && currentWeek.length > 0) {
      weeks.push({ days: currentWeek });
      currentWeek = [];
    }
    currentWeek.push(day);
  }
  if (currentWeek.length > 0) {
    weeks.push({ days: currentWeek });
  }
  return weeks;
}

async function fetchPublicContributions(username) {
  const res = await fetch(`https://github.com/users/${encodeURIComponent(username)}/contributions`, {
    headers: { 'User-Agent': 'profile-cards-generator' },
  });
  if (!res.ok) {
    throw new Error(`Contributions page returned ${res.status}`);
  }
  const html = await res.text();

  // Map tool-tip ids to exact daily contribution counts
  const tipCountById = new Map();
  const tipRe = /for="([^"]+)"[^>]*>([^<]+)<\/tool-tip>/g;
  let m;
  while ((m = tipRe.exec(html)) !== null) {
    const id = m[1];
    const text = m[2].trim();
    const numMatch = text.match(/^([\d,]+)\s+contribution/i);
    tipCountById.set(id, numMatch ? Number(numMatch[1].replaceAll(',', '')) : 0);
  }

  // Extract every calendar cell (data-date, id, data-level)
  const cellRe = /<td[^>]*class="ContributionCalendar-day"[^>]*>/g;
  const days = [];
  while ((m = cellRe.exec(html)) !== null) {
    const tag = m[0];
    const dateMatch = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/);
    const levelMatch = tag.match(/data-level="(\d)"/);
    const idMatch = tag.match(/id="([^"]+)"/);
    if (!dateMatch) continue;
    const date = dateMatch[1];
    const level = levelMatch ? Number(levelMatch[1]) : 0;
    const id = idMatch ? idMatch[1] : null;
    let count = id && tipCountById.has(id) ? tipCountById.get(id) : 0;
    if (count === 0 && level > 0 && !tipCountById.has(id)) {
      count = level;
    }
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    days.push({ date, count, weekday, level });
  }

  days.sort((a, b) => a.date.localeCompare(b.date));
  const totalHeaderMatch = html.match(/([\d,]+)\s+contributions?\s+in the last year/i);
  const sumDays = days.reduce((acc, d) => acc + d.count, 0);
  const totalContributions = totalHeaderMatch
    ? Number(totalHeaderMatch[1].replaceAll(',', ''))
    : sumDays;

  const streaks = computeStreaksFromDays(days);
  return {
    totalContributions,
    weeks: groupDaysIntoWeeks(days),
    currentStreak: streaks.current,
    longestStreak: streaks.longest,
  };
}

async function fetchViaGraphQL(token, username) {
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

  // Exact recent commits across all branches of the 10 most recently pushed public repos
  const recentData = await graphqlRequest(token, RECENT_COMMITS_QUERY, { login: username });
  const recentRepos = recentData?.user?.repositories?.nodes || [];
  const seenOids = new Map();

  for (const repo of recentRepos) {
    for (const ref of repo.refs?.nodes || []) {
      const branch = ref.name || 'main';
      const nodes = ref.target?.history?.nodes || [];
      for (const c of nodes) {
        if (!c?.oid || !c?.committedDate) continue;
        if (isAutomatedCommit(c.author?.name, c.author?.email, c.messageHeadline)) continue;
        const authorLogin = c.author?.user?.login;
        if (authorLogin && authorLogin.toLowerCase() !== username.toLowerCase()) continue;

        const existing = seenOids.get(c.oid);
        if (!existing || (existing.branch !== 'main' && branch === 'main')) {
          seenOids.set(c.oid, {
            repo: repo.name,
            branch,
            hash: c.oid.slice(0, 7),
            message: c.messageHeadline || 'update',
            date: c.committedDate.slice(0, 10),
            timestamp: c.committedDate,
            additions: c.additions ?? 0,
            deletions: c.deletions ?? 0,
          });
        }
      }
    }
  }

  const recentCommits = [...seenOids.values()]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 5)
    .map(({ timestamp, ...rest }) => rest);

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
  const flatDays = (rawCalendar.weeks || [])
    .flatMap((w) =>
      (w.contributionDays || []).map((day) => ({
        date: day.date,
        count: day.contributionCount,
        weekday: day.weekday,
        level: levelToNumber(day.contributionLevel),
      }))
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  const streaks = computeStreaksFromDays(flatDays);

  return {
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
    recentCommits,
    calendar: {
      totalContributions: rawCalendar.totalContributions || 0,
      weeks: groupDaysIntoWeeks(flatDays),
      currentStreak: streaks.current,
      longestStreak: streaks.longest,
    },
  };
}

async function fetchViaPublicFallback(username) {
  const [user, repos, prSearch, issueSearch, calendar] = await Promise.all([
    restJson(`https://api.github.com/users/${encodeURIComponent(username)}`),
    restJson(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=pushed`
    ),
    restJson(
      `https://api.github.com/search/issues?q=author:${encodeURIComponent(username)}+type:pr&per_page=1`
    ),
    restJson(
      `https://api.github.com/search/issues?q=author:${encodeURIComponent(username)}+type:issue&per_page=1`
    ),
    fetchPublicContributions(username),
  ]);

  const ownedRepos = (Array.isArray(repos) ? repos : []).filter((r) => !r.fork);
  const totalStars = ownedRepos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0);

  // Aggregate exact language byte sizes across top 10 owned public repos
  const langMap = new Map();
  for (const repo of ownedRepos.slice(0, 10)) {
    try {
      const langs = await restJson(repo.languages_url);
      for (const [name, bytes] of Object.entries(langs || {})) {
        langMap.set(name, (langMap.get(name) || 0) + Number(bytes || 0));
      }
    } catch {
      if (repo.language) {
        langMap.set(repo.language, (langMap.get(repo.language) || 0) + (repo.size || 1) * 1024);
      }
    }
  }
  const totalBytes = [...langMap.values()].reduce((s, b) => s + b, 0);
  const languages = [...langMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, bytes]) => ({
      name,
      color: null,
      bytes,
      percent: totalBytes > 0 ? Number(((bytes / totalBytes) * 100).toFixed(2)) : 0,
    }));

  // Fetch recent commits authored by username across top 6 most recently pushed repos
  const candidateCommits = [];
  for (const repo of ownedRepos.slice(0, 6)) {
    try {
      const list = await restJson(
        `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(
          repo.name
        )}/commits?per_page=5`
      );
      for (const item of Array.isArray(list) ? list : []) {
        const msg = String(item.commit?.message || '').split('\n')[0];
        const authorName = item.author?.login || item.commit?.author?.name || '';
        const authorEmail = item.commit?.author?.email || '';
        if (isAutomatedCommit(authorName, authorEmail, msg)) continue;
        if (item.author?.login && item.author.login.toLowerCase() !== username.toLowerCase()) {
          continue;
        }
        const ts = item.commit?.author?.date || item.commit?.committer?.date || '';
        if (!item.sha || !ts) continue;
        candidateCommits.push({
          repo: repo.name,
          branch: repo.default_branch || 'main',
          sha: item.sha,
          hash: item.sha.slice(0, 7),
          message: msg || 'update',
          date: ts.slice(0, 10),
          timestamp: ts,
        });
      }
    } catch {
      // Skip empty or inaccessible repo
    }
  }

  // Deduplicate, take top 5 newest, and fetch exact +additions / -deletions per commit
  const seen = new Set();
  const top5 = candidateCommits
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .filter((c) => {
      if (seen.has(c.sha)) return false;
      seen.add(c.sha);
      return true;
    })
    .slice(0, 5);

  const recentCommits = [];
  for (const c of top5) {
    let additions = 0;
    let deletions = 0;
    try {
      const detail = await restJson(
        `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(
          c.repo
        )}/commits/${c.sha}`
      );
      additions = detail.stats?.additions ?? 0;
      deletions = detail.stats?.deletions ?? 0;
    } catch {
      // Leave 0/0 if detail lookup fails
    }
    recentCommits.push({
      repo: c.repo,
      branch: c.branch,
      hash: c.hash,
      message: c.message,
      date: c.date,
      additions,
      deletions,
    });
  }

  return {
    isSample: false,
    fetchedAt: new Date().toISOString(),
    username: user.login || username,
    stats: {
      commits: calendar.totalContributions,
      prs: prSearch?.total_count || 0,
      issues: issueSearch?.total_count || 0,
      stars: totalStars,
      repos: user.public_repos ?? ownedRepos.length,
      followers: user.followers || 0,
    },
    languages,
    recentCommits,
    calendar,
  };
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const username = config.username;
  if (!username) {
    throw new Error('Missing "username" in profile/config.json');
  }

  const token = process.env.GITHUB_TOKEN?.trim();
  let output;

  if (token) {
    console.log(`[profile/fetch] Fetching live GitHub GraphQL data for @${username}...`);
    output = await fetchViaGraphQL(token, username);
  } else {
    console.log(
      `[profile/fetch] No GITHUB_TOKEN set — attempting public GitHub sync for @${username}...`
    );
    try {
      output = await fetchViaPublicFallback(username);
    } catch (err) {
      console.log(
        `[profile/fetch] Public fetch unavailable without GITHUB_TOKEN (${err.message}). Exiting cleanly; cards will show labelled sample data.`
      );
      return;
    }
  }

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');

  console.log(
    `[profile/fetch] Saved ${path.relative(ROOT_DIR, OUTPUT_PATH)} ` +
      `(commits=${output.stats.commits}, prs=${output.stats.prs}, issues=${output.stats.issues}, ` +
      `stars=${output.stats.stars}, repos=${output.stats.repos}, langs=${output.languages.length}, ` +
      `recentCommits=${output.recentCommits.length}, streak=${output.calendar.currentStreak.count}d/${output.calendar.longestStreak.count}d).`
  );
}

main().catch((err) => {
  console.error(`[profile/fetch] Error: ${err.message}`);
  process.exit(1);
});
