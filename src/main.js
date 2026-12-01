/**
 * Company ATS Jobs Extractor
 * Apify Actor Main Entrypoint
 */
import { Actor } from 'apify';
import { fetchCompanyJobs } from './ats.js';

await Actor.init();

try {
  const input = (await Actor.getInput()) || {};
  const {
    companies = ['stripe'],
    atsPlatform = 'AUTO',
    remoteOnly = false,
    maxJobsPerCompany = 100,
    includeDescription = true,
  } = input;

  const rawCompanies = Array.isArray(companies) ? companies : [companies].filter(Boolean);
  const targets = [...new Set(rawCompanies)].map((c) => String(c).trim()).filter(Boolean);

  if (targets.length === 0) {
    console.log('No valid companies provided in input.');
    await Actor.exit();
  }

  console.log(`Starting Company ATS Jobs Extractor for ${targets.length} target(s)...`);
  console.log(`Platform: ${atsPlatform} | Remote Only: ${remoteOnly} | Max Jobs/Company: ${maxJobsPerCompany}`);

  // Restart safety
  const kvStore = await Actor.openKeyValueStore();
  const stateKey = 'STATE_PROCESSED_COMPANIES';
  const processedCompanies = new Set((await kvStore.getValue(stateKey)) || []);

  let totalJobsPushed = 0;

  const failures = [];

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    if (processedCompanies.has(target)) {
      console.log(`[${i + 1}/${targets.length}] Skipping previously completed company: "${target}"`);
      continue;
    }

    console.log(`\n[${i + 1}/${targets.length}] Fetching active jobs for: "${target}"...`);
    const result = await fetchCompanyJobs(target, {
      atsPlatform,
      remoteOnly,
      maxJobs: maxJobsPerCompany,
      includeDescription,
    });

    if (!result.success) {
      console.warn(`Failed: ${target}: ${result.error}`);
      failures.push(`${target}: ${result.error}`);
      continue; // not marked as done, so a later run can try again
    }

    if (result.success && result.jobs.length > 0) {
      console.log(`✓ Retrieved ${result.jobs.length} jobs for ${result.company} (${result.platform}).`);

      for (const job of result.jobs) {
        // Spending limit guard
        try {
          const chargingManager = Actor.getChargingManager();
          if (chargingManager && typeof chargingManager.calculateMaxEventChargeCountWithinLimit === 'function') {
            const canCharge = chargingManager.calculateMaxEventChargeCountWithinLimit('active-job');
            if (canCharge < 1) {
              console.warn('Reached maximum spending limit. Stopping further processing.');
              break;
            }
          }
        } catch {
          // Local runs
        }

        await Actor.pushData(job, 'active-job');
        totalJobsPushed++;
      }
    } else {
      console.log(`No active jobs found for "${target}".`);
    }

    processedCompanies.add(target);
    await kvStore.setValue(stateKey, Array.from(processedCompanies));
  }

  // Nothing real was retrieved: end as failed so nobody mistakes it for success.
  if (totalJobsPushed === 0 && failures.length > 0) {
    await Actor.fail(`Nothing could be extracted. ${failures[0]}`);
  }

  console.log(`\n======================================================`);
  console.log(`ATS Jobs extraction completed successfully!`);
  console.log(`Total Active Jobs Pushed: ${totalJobsPushed}`);
  console.log(`======================================================`);
} catch (err) {
  console.error('Fatal error during execution:', err);
  await Actor.fail(`Run failed: ${err.message}`);
} finally {
  await Actor.exit();
}
