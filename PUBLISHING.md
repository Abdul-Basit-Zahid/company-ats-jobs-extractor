# Publishing Checklist: company-ats-jobs-extractor

## 1. Actor Metadata
- **Name:** `company-ats-jobs-extractor`
- **Title:** `Company ATS Jobs Extractor (Greenhouse, Lever & Ashby)`
- **Description:** `Extracts active jobs, departments, locations, and compensation from Greenhouse, Lever, and Ashby ATS APIs.`
- **Version:** `0.1.0`
- **Category:** Jobs & Recruitment / B2B Lead Gen / HR Intelligence

## 2. Tested Performance
- Unit & Live Tests: 3/3 passed via `node --test "test/*.test.js"`.
- Tested against live Greenhouse ATS (`stripe`), extracting live jobs in seconds.

## 3. PPE Pricing Setup
- **Primary Event:** `active-job`
  - Title: `Active Job`
  - Price: `$0.005`
  - Description: `Charged for each active job posting extracted with department, location, and apply link.`
- **Start Event:** `apify-actor-start`
  - Title: `Actor Start`
  - Price: `$0.00005`
  - Description: `Charged once per run start.`
- **Minimum Run Limit:** `$0.01`
- Remove default `apify-default-dataset-item` result charge.
