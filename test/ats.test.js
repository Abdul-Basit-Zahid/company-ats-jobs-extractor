import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCompanyTarget, normalizeJobPosting, fetchCompanyJobs } from '../src/ats.js';

describe('Company ATS Jobs Extractor Tests', () => {
  it('should parse company slugs and ATS platforms accurately', () => {
    assert.deepEqual(parseCompanyTarget('https://boards.greenhouse.io/openai'), {
      slug: 'openai',
      platform: 'GREENHOUSE',
    });
    assert.deepEqual(parseCompanyTarget('https://jobs.lever.co/netflix'), {
      slug: 'netflix',
      platform: 'LEVER',
    });
    assert.deepEqual(parseCompanyTarget('https://jobs.ashbyhq.com/linear'), {
      slug: 'linear',
      platform: 'ASHBY',
    });
    assert.deepEqual(parseCompanyTarget('stripe'), {
      slug: 'stripe',
      platform: 'GREENHOUSE',
    });
  });

  it('should normalize job postings and detect remote roles', () => {
    const raw = {
      id: 998877,
      title: 'Senior Backend Engineer (Remote)',
      departments: [{ name: 'Core Infrastructure' }],
      location: { name: 'Remote, US' },
      absolute_url: 'https://boards.greenhouse.io/stripe/jobs/998877',
      updated_at: '2026-11-25T08:00:00Z',
    };

    const job = normalizeJobPosting(raw, { company: 'stripe', platform: 'GREENHOUSE' });
    assert.equal(job.id, '998877');
    assert.equal(job.company, 'stripe');
    assert.equal(job.atsPlatform, 'GREENHOUSE');
    assert.equal(job.department, 'Core Infrastructure');
    assert.equal(job.location, 'Remote, US');
    assert.equal(job.isRemote, true);
    assert.equal(job.employmentType, undefined); // not supplied, so not invented
    assert.ok(job.applyUrl.includes('jobs/998877'));
  });

  it('returns exactly what the job board sends, and finds Lever with a plain name', async () => {
    const lever = [{ id: 'a1', text: 'Designer', hostedUrl: 'https://jobs.lever.co/acme/a1', categories: { location: 'Lahore' } }];
    await withFakeFetch((url) => url.includes('api.lever.co') ? Response.json(lever) : new Response('', { status: 404 }), async () => {
      const res = await fetchCompanyJobs('acme');
      assert.equal(res.success, true);
      assert.equal(res.platform, 'LEVER');
      assert.deepEqual(res.jobs.map((j) => j.title), ['Designer']);
    });
  });

  it('reports failure, with no made-up data, when the site gives nothing', async () => {
    for (const reply of [blockedReply, wallReply, offline]) {
      await withFakeFetch(reply, async () => {
        const res = await fetchCompanyJobs('acme');
        assert.equal(res.success, false);
        assert.ok(res.error);
        assert.equal((res.jobs || []).length, 0);
      });
    }
  });
});

async function withFakeFetch(reply, run) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => reply(String(url));
  try {
    return await run();
  } finally {
    globalThis.fetch = real;
  }
}
const blockedReply = () => new Response('blocked', { status: 403 });
const wallReply = () => new Response('<html><title>Sign up</title></html>', { status: 200 });
const offline = () => { throw new Error('offline'); };

describe('job dates', () => {
  it('keeps posted and updated dates apart and invents neither', () => {
    const a = normalizeJobPosting({ id: 1, title: 'X', updated_at: '2026-11-20T00:00:00Z' }, {});
    assert.equal(a.postedAt, undefined);
    assert.equal(a.updatedAt, '2026-11-20T00:00:00.000Z');
    const b = normalizeJobPosting({ id: 2, title: 'Y', first_published: '2026-10-01T00:00:00Z', updated_at: '2026-11-20T00:00:00Z' }, {});
    assert.equal(b.postedAt, '2026-10-01T00:00:00.000Z');
  });
});

describe('job descriptions', () => {
  it('turns Greenhouse web-coded HTML into plain text', () => {
    const job = normalizeJobPosting({ id: 1, title: 'X', content: '&lt;p&gt;Build &amp;amp; ship.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Node&lt;/li&gt;&lt;/ul&gt;&lt;script&gt;bad()&lt;/script&gt;' }, { platform: 'GREENHOUSE' });
    assert.equal(job.description, 'Build & ship.\n- Node');
  });
  it('joins the Lever parts and uses Ashby plain text', () => {
    const lever = normalizeJobPosting({ id: 2, text: 'Y', descriptionPlain: 'Intro', lists: [{ text: 'You will', content: '<li>Test</li>' }], additionalPlain: 'Benefits' }, { platform: 'LEVER' });
    assert.equal(lever.description, 'Intro\n\nYou will\n- Test\n\nBenefits');
    assert.equal(normalizeJobPosting({ id: 3, title: 'Z', descriptionPlain: ' Plain ' }, { platform: 'ASHBY' }).description, 'Plain');
  });
  it('adds nothing when the board sends none, or when switched off', () => {
    assert.equal(normalizeJobPosting({ id: 4, title: 'Q' }, { platform: 'ASHBY' }).description, undefined);
    assert.equal(normalizeJobPosting({ id: 5, title: 'Q', descriptionPlain: 'text' }, { platform: 'ASHBY', includeDescription: false }).description, undefined);
  });
});

describe('embedded board addresses', () => {
  it('reads the company from ?for=', () => {
    for (const url of ['https://boards.greenhouse.io/embed/job_board?for=acme', 'https://boards.greenhouse.io/embed/job_app?token=1&for=acme', 'https://job-boards.greenhouse.io/acme/jobs/12']) {
      assert.deepEqual(parseCompanyTarget(url), { slug: 'acme', platform: 'GREENHOUSE' }, url);
    }
  });
});

describe('unlisted Ashby jobs', () => {
  it('leaves out jobs the company did not list', async () => {
    const jobs = [{ id: 'a', title: 'Shown', isListed: true }, { id: 'b', title: 'Hidden', isListed: false }, { id: 'c', title: 'No flag' }];
    await withFakeFetch(() => Response.json({ jobs }), async () => {
      const res = await fetchCompanyJobs('https://jobs.ashbyhq.com/acme');
      assert.deepEqual(res.jobs.map((j) => j.title), ['Shown', 'No flag']);
    });
  });
});
