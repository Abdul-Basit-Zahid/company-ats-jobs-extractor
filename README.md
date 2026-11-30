# Company Job Board Reader (Greenhouse, Lever, Ashby)

Reads open jobs from a company's public Greenhouse, Lever or Ashby job board.

It returns what the source sends at the time of the run. If the source cannot be read, you get an error. No example data is substituted.

## What you get

One row per job: ID, title, board system, link and, when the board sends them, department, location, employment type, pay, posted date and last-updated date. "Remote" is worked out from the location, title and workplace type, so check it.

## Limits

- Only public Greenhouse, Lever and Ashby boards.
- You need the board name from the careers page address.
- Fields the board does not send are left out.

## Input

| Field | Meaning |
|---|---|
| `companies` | Board names or board links. |
| `atsPlatform` | AUTO tries Greenhouse, Lever, then Ashby. |
| `remoteOnly` | Keep only jobs that look remote. |
| `maxJobsPerCompany` | Most jobs per company. |

## Status

Not yet published on Apify Store. No price is set.
