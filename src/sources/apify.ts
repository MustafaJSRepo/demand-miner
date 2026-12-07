import { CONFIG } from "../config";
import { fetchJson, sleep } from "../util";

export function apifyReady(): boolean {
  return !!CONFIG.apify.token;
}

// Generic Apify actor runner: start a run, poll to completion, return the
// dataset items. Used by both the Reddit and LinkedIn sources.
export async function runActor(
  actorId: string,
  input: any,
  maxWaitSec = Number(process.env.APIFY_MAX_WAIT_SEC || 900)
): Promise<any[]> {
  const token = CONFIG.apify.token;
  const path = actorId.replace("/", "~");

  const run = await fetchJson(
    `https://api.apify.com/v2/acts/${path}/runs?token=${token}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  const runId = run?.data?.id;
  let datasetId = run?.data?.defaultDatasetId;
  let status = run?.data?.status;
  if (!runId) {
    console.log(`  [apify] failed to start actor ${actorId}`);
    return [];
  }

  const started = Date.now();
  while (!["SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"].includes(status)) {
    if ((Date.now() - started) / 1000 > maxWaitSec) break;
    await sleep(5000);
    const st = await fetchJson(
      `https://api.apify.com/v2/actor-runs/${runId}?token=${token}`
    );
    status = st?.data?.status;
    datasetId = st?.data?.defaultDatasetId || datasetId;
  }

  if (status !== "SUCCEEDED") {
    console.log(`  [apify] actor ${actorId} ended: ${status}`);
    return [];
  }

  const items = await fetchJson(
    `https://api.apify.com/v2/datasets/${datasetId}/items?token=${token}&clean=true`
  );
  return Array.isArray(items) ? items : [];
}
