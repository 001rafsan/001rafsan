import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(__dirname, 'config.json');
const outDir = path.join(__dirname, 'data');
const outPath = path.join(outDir, 'github.json');

const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

if (!token) {
  console.log('No GITHUB_TOKEN found. Skipping live fetch (render.mjs will fall back to sample data).');
  process.exit(0);
}

const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
const username = config.username;

if (!username) {
  console.error('Missing "username" in profile/config.json.');
  process.exit(1);
}

const query = `
  query ProfileData($login: String!) {
    user(login: $login) {
      login
      name
      avatarUrl(size: 400)
      followers {
        totalCount
      }
      repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: { field: UPDATED_AT, direction: DESC }) {
        totalCount
        nodes {
          name
          isPrivate
          stargazerCount
          primaryLanguage {
            name
            color
          }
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
      pullRequests(states: [OPEN, CLOSED, MERGED]) {
        totalCount
      }
      issues(states: [OPEN, CLOSED]) {
        totalCount
      }
      contributionsCollection {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalRepositoryContributions
        restrictedContributionsCount
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
            }
          }
        }
      }
    }
  }
`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'profile-cards-fetcher',
  },
  body: JSON.stringify({ query, variables: { login: username } }),
});

if (!response.ok) {
  const text = await response.text();
  throw new Error(`GitHub GraphQL API failed (${response.status}): ${text}`);
}

const payload = await response.json();
if (payload.errors?.length) {
  throw new Error(`GitHub GraphQL errors: ${JSON.stringify(payload.errors)}`);
}

const user = payload.data?.user;
if (!user) {
  throw new Error(`User "${username}" not found on GitHub.`);
}

const repos = (user.repositories?.nodes || []).filter((r) => !r.isPrivate);
const totalStars = repos.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);

const langTotals = new Map();
for (const repo of repos) {
  for (const edge of repo.languages?.edges || []) {
    const name = edge.node?.name;
    if (!name) continue;
    const prev = langTotals.get(name) || { name, size: 0, color: edge.node?.color || '#E1141A' };
    prev.size += edge.size || 0;
    langTotals.set(name, prev);
  }
}

const totalBytes = [...langTotals.values()].reduce((s, l) => s + l.size, 0);
const languages = [...langTotals.values()]
  .sort((a, b) => b.size - a.size)
  .slice(0, 8)
  .map((l) => ({
    name: l.name,
    size: l.size,
    color: l.color,
    percent: totalBytes > 0 ? Math.round((l.size / totalBytes) * 1000) / 10 : 0,
  }));

const levelMap = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const days = [];
for (const week of user.contributionsCollection?.contributionCalendar?.weeks || []) {
  for (const d of week.contributionDays || []) {
    days.push({
      date: d.date,
      count: d.contributionCount,
      level: levelMap[d.contributionLevel] ?? 0,
    });
  }
}

const result = {
  fetchedAt: new Date().toISOString(),
  isSample: false,
  login: user.login,
  name: user.name || config.shortName,
  avatarUrl: user.avatarUrl,
  followers: user.followers?.totalCount ?? 0,
  stats: {
    commits: (user.contributionsCollection?.totalCommitContributions ?? 0) + (user.contributionsCollection?.restrictedContributionsCount ?? 0),
    prs: user.pullRequests?.totalCount ?? user.contributionsCollection?.totalPullRequestContributions ?? 0,
    issues: user.issues?.totalCount ?? user.contributionsCollection?.totalIssueContributions ?? 0,
    stars: totalStars,
    repos: repos.length || (user.repositories?.totalCount ?? 0),
    followers: user.followers?.totalCount ?? 0,
  },
  languages,
  calendar: {
    totalContributions: user.contributionsCollection?.contributionCalendar?.totalContributions ?? 0,
    days,
  },
};

await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(outPath, JSON.stringify(result, null, 2), 'utf8');
console.log(`Saved GitHub data for ${user.login} to ${outPath}`);
