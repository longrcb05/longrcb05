// Deterministic seeded sample data used ONLY when profile/data/github.json is absent.
// Cards that render this data display a visible "Sample data" label.

function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function isoFromDate(d) {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildSampleData(username = 'longrcb05') {
  const rng = mulberry32(20260505);

  // Fixed 53-week calendar ending on a deterministic date so diffs stay stable
  const endDate = new Date(Date.UTC(2026, 11, 20)); // Sun Dec 20, 2026
  const startDate = new Date(endDate);
  startDate.setUTCDate(endDate.getUTCDate() - (53 * 7 - 1));
  // Align startDate to Sunday
  startDate.setUTCDate(startDate.getUTCDate() - startDate.getUTCDay());

  const weeks = [];
  let cursor = new Date(startDate);
  let totalContributions = 0;

  // Create a clear 21-day longest streak in late summer & a 7-day current streak at the end
  const flatDays = [];
  for (let w = 0; w < 53; w += 1) {
    const days = [];
    for (let d = 0; d < 7; d += 1) {
      const dayIdx = w * 7 + d;
      const dateStr = isoFromDate(cursor);
      let count = 0;

      if (dayIdx >= 230 && dayIdx <= 250) {
        // Guaranteed 21-day longest streak
        count = 2 + Math.floor(rng() * 8);
      } else if (dayIdx >= 364 && dayIdx <= 370) {
        // 7-day current streak at end of calendar
        count = 1 + Math.floor(rng() * 5);
      } else {
        const roll = rng();
        if (roll > 0.56) {
          count = 1 + Math.floor(Math.pow(rng(), 1.8) * 11);
        }
      }

      const level = count === 0 ? 0 : count <= 2 ? 1 : count <= 4 ? 2 : count <= 7 ? 3 : 4;
      totalContributions += count;
      const entry = { date: dateStr, count, weekday: d, level };
      days.push(entry);
      flatDays.push(entry);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push({ days });
  }

  // Compute exact streaks from the generated days
  let longest = { count: 0, start: null, end: null };
  let run = 0;
  let runStart = null;
  for (const day of flatDays) {
    if (day.count > 0) {
      if (run === 0) runStart = day.date;
      run += 1;
      if (run > longest.count) {
        longest = { count: run, start: runStart, end: day.date };
      }
    } else {
      run = 0;
      runStart = null;
    }
  }

  let current = { count: 0, start: null, end: null };
  let idx = flatDays.length - 1;
  if (idx >= 0 && flatDays[idx].count === 0 && idx > 0 && flatDays[idx - 1].count > 0) idx -= 1;
  if (idx >= 0 && flatDays[idx].count > 0) {
    const end = flatDays[idx].date;
    let start = end;
    let count = 0;
    while (idx >= 0 && flatDays[idx].count > 0) {
      start = flatDays[idx].date;
      count += 1;
      idx -= 1;
    }
    current = { count, start, end };
  }

  return {
    isSample: true,
    fetchedAt: null,
    username,
    stats: {
      commits: 342,
      prs: 24,
      issues: 18,
      stars: 15,
      repos: 14,
      followers: 12,
    },
    languages: [
      { name: 'JavaScript', color: '#F1E05A', bytes: 310000, percent: 31 },
      { name: 'PHP', color: '#4F5D95', bytes: 210000, percent: 21 },
      { name: 'C++', color: '#F34B7D', bytes: 160000, percent: 16 },
      { name: 'Python', color: '#3572A5', bytes: 140000, percent: 14 },
      { name: 'HTML', color: '#E34C26', bytes: 100000, percent: 10 },
      { name: 'CSS', color: '#563D7C', bytes: 80000, percent: 8 },
    ],
    recentCommits: [
      {
        repo: 'longrcb05',
        branch: 'main',
        hash: '8f3a1c9',
        message: 'feat(profile): add animated SVG square cards & dino game',
        date: '2026-12-23',
        additions: 248,
        deletions: 32,
      },
      {
        repo: 'DriveLinker',
        branch: 'main',
        hash: '4c7e2b0',
        message: 'feat(booking): improve real-time driver matching flow',
        date: '2026-12-22',
        additions: 134,
        deletions: 28,
      },
      {
        repo: 'quiz-tthcm',
        branch: 'main',
        hash: '9a1d5e4',
        message: 'ui(quiz): add timer progress bar and instant review mode',
        date: '2026-12-16',
        additions: 86,
        deletions: 14,
      },
      {
        repo: 'DriverLinkerAI',
        branch: 'main',
        hash: '2b6f8a3',
        message: 'refactor(ai): optimize route recommendation scoring',
        date: '2026-11-27',
        additions: 64,
        deletions: 19,
      },
      {
        repo: 'QuanLyChiTieu',
        branch: 'main',
        hash: '7e0c4d2',
        message: 'feat(report): export monthly expense summary charts',
        date: '2026-11-25',
        additions: 112,
        deletions: 21,
      },
    ],
    calendar: {
      totalContributions,
      weeks,
      currentStreak: current,
      longestStreak: longest,
    },
  };
}
