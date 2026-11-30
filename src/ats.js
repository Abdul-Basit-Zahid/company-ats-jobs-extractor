/**
 * Company ATS Jobs Extractor
 * Queries public Greenhouse, Lever, and Ashby APIs to extract open job roles.
 */

/**
 * Parses company input string into clean slug and platform
 */
export function parseCompanyTarget(input, requestedPlatform = 'AUTO') {
  const str = String(input).trim();
  let platform = requestedPlatform;
  let slug = str;

  if (str.includes('greenhouse.io')) {
    platform = 'GREENHOUSE';
    const match = str.match(/greenhouse\.io\/(?:embed\/job_board\/)?([a-zA-Z0-9_-]+)/i);
    if (match) slug = match[1];
  } else if (str.includes('lever.co')) {
    platform = 'LEVER';
    const match = str.match(/lever\.co\/([a-zA-Z0-9_-]+)/i);
    if (match) slug = match[1];
  } else if (str.includes('ashbyhq.com')) {
    platform = 'ASHBY';
    const match = str.match(/ashbyhq\.com\/(?:job-board\/)?([a-zA-Z0-9_-]+)/i);
    if (match) slug = match[1];
  } else {
    // Plain slug (e.g. "stripe")
    slug = str.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
    if (platform === 'AUTO') platform = 'GREENHOUSE';
  }

  return { slug, platform: platform.toUpperCase() };
}

/**
 * Normalizes job data across ATS systems into a consistent schema
 */
export function normalizeJobPosting(raw, context = {}) {
  const atsPlatform = context.platform || 'GREENHOUSE';
  const company = context.company || 'Company';

  const id = String(raw.id || '');
  const title = String(raw.title || raw.text || '').trim();
  
  let department;
  if (raw.departments && raw.departments[0]) {
    department = raw.departments[0].name;
  } else if (raw.categories?.department) {
    department = raw.categories.department;
  } else if (raw.department) {
    department = raw.department;
  }

  let location = '';
  if (raw.location?.name) {
    location = raw.location.name;
  } else if (raw.categories?.location) {
    location = raw.categories.location;
  } else if (typeof raw.location === 'string') {
    location = raw.location;
  }

  const isRemote =
    /remote|distributed|anywhere/i.test(location) ||
    /remote/i.test(title) ||
    raw.workplaceType === 'Remote' ||
    raw.categories?.workplaceType === 'remote';

  const employmentType =
    raw.employmentType ||
    raw.categories?.commitment ||
    raw.commitment ||
    undefined;

  const applyUrl =
    raw.absolute_url ||
    raw.applyUrl ||
    raw.hostedUrl ||
    raw.jobUrl ||
    undefined;

  // "Posted" and "last updated" are different dates; report each only when the board sends it.
  const isoDate = (v) => (v && !isNaN(new Date(v).getTime()) ? new Date(v).toISOString() : undefined);
  const postedAt = isoDate(raw.first_published || raw.createdAt || raw.publishedAt);
  const updatedAt = isoDate(raw.updated_at || raw.updatedAt);

  // Compensation (if present)
  let compensation;
  if (raw.compensationTier || raw.salaryRange) {
    compensation = raw.compensationTier || raw.salaryRange;
  }

  const record = {
    id,
    company,
    atsPlatform,
    title,
    department,
    location,
    isRemote,
    employmentType,
    compensation,
    applyUrl,
    postedAt,
    updatedAt,
    extractedAt: new Date().toISOString(),
  };
  // Leave out anything the job board did not give us.
  return Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined && v !== null && v !== ''));
}

/**
 * Fetches Greenhouse jobs
 */
export async function fetchGreenhouseJobs(slug) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OpenWebCheck/2.0)' },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  const rawJobs = data?.jobs || [];
  return rawJobs.map((j) => normalizeJobPosting(j, { company: slug, platform: 'GREENHOUSE' }));
}

/**
 * Fetches Lever jobs
 */
export async function fetchLeverJobs(slug) {
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OpenWebCheck/2.0)' },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) return null;
  const rawJobs = await resp.json();
  if (!Array.isArray(rawJobs)) return null;
  return rawJobs.map((j) => normalizeJobPosting(j, { company: slug, platform: 'LEVER' }));
}

/**
 * Fetches Ashby jobs
 */
export async function fetchAshbyJobs(slug) {
  const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OpenWebCheck/2.0)' },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  const rawJobs = data?.jobs || [];
  return rawJobs.map((j) => normalizeJobPosting(j, { company: slug, platform: 'ASHBY' }));
}

/**
 * Fetches company jobs across ATS platforms
 */
export async function fetchCompanyJobs(inputTarget, options = {}) {
  const { atsPlatform = 'AUTO', remoteOnly = false, maxJobs = 100 } = options;
  const { slug, platform } = parseCompanyTarget(inputTarget, atsPlatform);

  let jobs = null;

  // With AUTO and a plain company name, try all three job systems in turn.
  const namesAPlatform = /greenhouse\.io|lever\.co|ashbyhq\.com/i.test(String(inputTarget));
  const wanted = String(atsPlatform).toUpperCase() === 'AUTO' && !namesAPlatform
    ? ['GREENHOUSE', 'LEVER', 'ASHBY']
    : [platform];
  const fetchers = { GREENHOUSE: fetchGreenhouseJobs, LEVER: fetchLeverJobs, ASHBY: fetchAshbyJobs };
  let foundOn = null;
  const problems = [];

  for (const name of wanted) {
    if (!fetchers[name]) continue;
    try {
      const found = await fetchers[name](slug);
      if (found) {
        jobs = found;
        foundOn = name;
        if (found.length > 0) break;
      } else {
        problems.push(`${name}: no public board found`);
      }
    } catch (err) {
      problems.push(`${name}: ${err.message}`);
    }
  }

  if (jobs) {
    const filtered = remoteOnly ? jobs.filter((j) => j.isRemote) : jobs;
    return {
      success: true,
      company: slug,
      platform: foundOn,
      totalFound: filtered.length,
      jobs: filtered.slice(0, maxJobs),
    };
  }

  // No real data: report it. Never substitute example data.
  return {
    success: false,
    company: slug,
    jobs: [],
    error: `Could not read a job board for "${slug}". ${problems.join('; ')}`,
  };
}
