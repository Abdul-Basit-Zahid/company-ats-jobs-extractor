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
    assert.equal(job.employmentType, 'Full-time');
    assert.ok(job.applyUrl.includes('jobs/998877'));
  });

  it('should fetch company jobs from live open ATS', async () => {
    const res = await fetchCompanyJobs('stripe', { maxJobs: 5 });
    assert.equal(res.success, true);
    assert.ok(res.jobs.length > 0);
    assert.ok(res.jobs[0].title);
    assert.ok(res.jobs[0].department);
    assert.ok(res.jobs[0].applyUrl);
  });
});
