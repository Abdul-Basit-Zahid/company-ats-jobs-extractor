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
    // Embedded boards name the company in "?for=", not in the path.
    const embedded = str.match(/greenhouse\.io\/embed\/[^?#]*\?(?:[^#]*&)?for=([a-zA-Z0-9_-]+)/i);
    const match = embedded || str.match(/greenhouse\.io\/(?:embed\/job_board\/)?([a-zA-Z0-9_-]+)/i);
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

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•', hellip: '…' };
const decodeEntities = (text) => String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
  if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? whole;
  const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
});

/** Turns a job board's HTML into plain text. */
export function htmlToText(html) {
  return decodeEntities(String(html)
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/ul|\/ol)\b[^>]*>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, ''))
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}(?=- )/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The description text the board sends, or undefined. Nothing is written or guessed. */
export function jobDescription(raw, platform) {
  let text = '';
  if (platform === 'GREENHOUSE' && raw.content) {
    // Greenhouse sends HTML with its tags written as web codes.
    text = htmlToText(decodeEntities(raw.content));
  } else if (platform === 'LEVER') {
    const parts = [raw.descriptionPlain || htmlToText(raw.description || '')];
    for (const list of raw.lists || []) parts.push((list.text || '') + '\n' + htmlToText(list.content || ''));
    parts.push(raw.additionalPlain || htmlToText(raw.additional || ''));
    text = parts.map((p) => String(p).trim()).filter(Boolean).join('\n\n');
  } else {
    text = raw.descriptionPlain || htmlToText(raw.descriptionHtml || '');
  }
  text = String(text).trim();
  return text ? text.slice(0, 50000) : undefined;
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
    description: context.includeDescription === false ? undefined : jobDescription(raw, atsPlatform),
    extractedAt: new Date().toISOString(),
  };
  // Leave out anything the job board did not give us.
  return Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined && v !== null && v !== ''));
}

/**
 * Fetches Greenhouse jobs
 */
export async function fetchGreenhouseJobs(slug, { includeDescription = true } = {}) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OpenWebCheck/2.0)' },
    signal: AbortSignal.timeout(30000),
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  const rawJobs = data?.jobs || [];
  return rawJobs.map((j) => normalizeJobPosting(j, { company: slug, platform: 'GREENHOUSE', includeDescription }));
}

/**
 * Fetches Lever jobs
 */
export async function fetchLeverJobs(slug, { includeDescription = true } = {}) {
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OpenWebCheck/2.0)' },
    signal: AbortSignal.timeout(30000),
  });
  if (!resp.ok) return null;
  const rawJobs = await resp.json();
  if (!Array.isArray(rawJobs)) return null;
  return rawJobs.map((j) => normalizeJobPosting(j, { company: slug, platform: 'LEVER', includeDescription }));
}

/**
 * Fetches Ashby jobs
 */
export async function fetchAshbyJobs(slug, { includeDescription = true } = {}) {
  const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OpenWebCheck/2.0)' },
    signal: AbortSignal.timeout(30000),
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  // Ashby: "isListed": false means the job should only be reachable by its direct link, so it is left out.
  const rawJobs = (data?.jobs || []).filter((j) => j.isListed !== false);
  return rawJobs.map((j) => normalizeJobPosting(j, { company: slug, platform: 'ASHBY', includeDescription }));
}

/**
 * Fetches company jobs across ATS platforms
 */
export async function fetchCompanyJobs(inputTarget, options = {}) {
  const { atsPlatform = 'AUTO', remoteOnly = false, maxJobs = 100, includeDescription = true } = options;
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
      const found = await fetchers[name](slug, { includeDescription });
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
