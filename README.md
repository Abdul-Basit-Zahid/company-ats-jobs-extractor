# Company Job Board Reader (Greenhouse, Lever, Ashby)

Get a company's open jobs, with their descriptions, from its public **Greenhouse**, **Lever** or **Ashby** job board. One row per job, ready to export as JSON, CSV or Excel.

It returns what the source sends at the time of the run. If a source cannot be read, you get an error instead. No example data is substituted.

## What you get

| Field | What it is |
| --- | --- |
| `title`, `department`, `location`, `employmentType` | As the board sends them |
| `description` | The job description as plain text (up to 50,000 characters) |
| `applyUrl` | Link to the job or its application page |
| `postedAt`, `updatedAt` | Posted and last-updated dates, only when the board sends each one |
| `isRemote` | A guess from the location, title and workplace type. Check it |
| `compensation` | Only when the board sends pay in a form this tool reads; often missing |

## How to use it

1. Find the company's careers page. Copy its Greenhouse, Lever or Ashby address, or just the board name, such as `stripe`.
2. Paste one per line into **Companies**.
3. Start the run, then open the **Output** tab.

## Input

| Field | What it does |
| --- | --- |
| `companies` | Board names or board links, one per line |
| `atsPlatform` | AUTO (default) tries Greenhouse, then Lever, then Ashby for a plain name |
| `remoteOnly` | Keep only jobs that look remote |
| `maxJobsPerCompany` | Most jobs per company (default 100, up to 1,000) |
| `includeDescription` | Add description text (on by default) |

## Input example

```json
{
  "companies": [
    "stripe",
    "https://jobs.ashbyhq.com/linear"
  ],
  "maxJobsPerCompany": 100
}
```

## Output example

One row from a test run on 1 December 2026. Long text and lists are shortened here with `…`.

```json
{
  "id": "8172510",
  "company": "stripe",
  "atsPlatform": "GREENHOUSE",
  "title": "Abuse Investigator",
  "department": "8611 Security Analytics",
  "location": "Seattle, San Francisco, New York City",
  "isRemote": false,
  "applyUrl": "https://stripe.com/jobs/search?gh_jid=8172510",
  "postedAt": "2026-09-09T14:50:29.000Z",
  "updatedAt": "2026-11-19T17:12:24.000Z",
  "description": "Who we are About Stripe Stripe is a financial infrastructure platform for businesses. Mi…",
  "extractedAt": "2026-12-01T06:59:04.348Z"
}
```

## Limits

- Only public Greenhouse, Lever and Ashby boards. Companies that use another system are not covered.
- A plain name can belong to a different company. Check the results are from the company you meant.
- Ashby jobs that the company has not listed are left out.
- A company that cannot be read is named in the run log and gets no row. The run fails if nothing at all could be read.

## Rules and privacy

- Job text belongs to the company that wrote it. Check your right to republish it.
- This tool is independent and isn't affiliated with or endorsed by Greenhouse, Lever, Ashby or any company named here.

## FAQ

**Why is a field missing?**
The board did not send it. Nothing is filled in by guessing.

**Can I get only remote jobs?**
Yes, with `remoteOnly`. It relies on the wording the company used, so some may be missed or wrongly included.

**What if the board is private?**
It cannot be read. This tool does not sign in anywhere.
