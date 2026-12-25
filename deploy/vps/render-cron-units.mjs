import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// Keep bulk ingestion out of the process serving customer requests.
const bulkImport = /^\/api\/cron\/(?:public-tenders|closed-tenders|award-history\/[^/]+)$/;
const routePattern = /^\/api\/cron\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/;
// No defaults: the old defaults (pmrfp-vps-app-1, port 4320) are the retired
// rehearsal app. The production app listens on 4323 (canonical-native-auth
// compose); take the container name from `docker ps` on the VPS.
const container = process.env.PMRFP_CRON_CONTAINER;
const port = process.env.PMRFP_CRON_PORT;
if (!container || !port) {
  throw new Error("Set PMRFP_CRON_CONTAINER (the live app container from `docker ps`) and PMRFP_CRON_PORT (4323 for production)");
}
if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(container) || !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  throw new Error("Invalid VPS cron container or port");
}

function numbers(field, min, max) {
  if (field === "*") return field;
  const step = /^\*\/(\d{1,2})$/.exec(field);
  if (step && Number(step[1]) >= 1 && Number(step[1]) <= max - min + 1) {
    return Array.from({ length: Math.floor((max - min) / Number(step[1])) + 1 },
      (_, index) => String(min + index * Number(step[1])).padStart(2, "0")).join(",");
  }
  const parts = field.split(",");
  if (!parts.every(value => /^\d{1,2}$/.test(value) && Number(value) >= min && Number(value) <= max)) {
    throw new Error("Unsupported schedule field: " + field);
  }
  return parts.map(value => value.padStart(2, "0")).join(",");
}

function calendar(schedule) {
  const fields = schedule.trim().split(/\s+/);
  if (fields.length !== 5) throw new Error("A five-field schedule is required");
  const [minute, hour, day, month, weekday] = fields;
  if (day !== "*" && weekday !== "*") {
    throw new Error("A schedule combining day of month and weekday needs an explicit translation");
  }
  const days = weekday === "*" ? "" :
    numbers(weekday, 0, 6).split(",").map(value => weekdays[Number(value)]).join(",") + " ";
  return `${days}*-${numbers(month, 1, 12)}-${numbers(day, 1, 31)} ${numbers(hour, 0, 23)}:${numbers(minute, 0, 59)}:00 UTC`;
}

const run = (timeoutMs) => `const secret = process.env.CRON_SECRET;
if (!secret || process.env.PMRFP_ISOLATED_D1_STAGING === "enabled") {
  console.error("PMRFP cron unavailable in this deployment");
  process.exit(2);
}
const { get } = require("node:http");
const signal = AbortSignal.timeout(${timeoutMs});
(async () => {
  const response = await new Promise((resolve, reject) => {
    get("http://127.0.0.1:${port}" + process.argv[1], {
      headers: { authorization: "Bearer " + secret, host: "pmrfp.com",
        "x-forwarded-host": "pmrfp.com", "x-forwarded-proto": "https", "x-forwarded-port": "443" },
      signal,
    }, resolve).once("error", reject);
  });
  const status = response.statusCode;
  let result = null;
  if (response.headers["content-type"]?.includes("application/json")) {
    response.setEncoding("utf8");
    let body = "";
    for await (const chunk of response) {
      if (body.length + chunk.length > 1048576) throw Error("PMRFP cron response too large");
      body += chunk;
    }
    result = JSON.parse(body);
  } else {
    response.destroy();
  }
  const summary = result && Object.fromEntries(
    ["sent", "failedDeliveries", "releasedReceipts", "rfpsNotified", "candidates", "inserted", "refreshed", "archived", "failed", "signups"]
      .filter(key => Number.isSafeInteger(result[key])).map(key => [key, result[key]]));
  if (summary && typeof result.sent === "boolean") summary.sent = result.sent;
  if (summary && Array.isArray(result.failed)) {
    summary.failedSources = result.failed.filter(key => typeof key === "string" && /^[a-z0-9-]{1,60}$/.test(key));
    summary.failedSourceCount = result.failed.length;
  }
  if (summary && Array.isArray(result.sources)) {
    summary.failedSources = result.sources.filter(item => item && item.error).map(item => item.source)
      .filter(key => typeof key === "string" && /^[a-z0-9-]{1,60}$/.test(key));
    summary.failedSourceCount = summary.failedSources.length;
  }
  if (summary && ["recorded", "skipped", "unavailable"].includes(result.health)) summary.health = result.health;
  console.log("PMRFP cron HTTP " + status + (summary ? " " + JSON.stringify(summary).slice(0, 400) : ""));
  const missingBackend = result?.skipped === "no service client" || result?.skipped === "no supabase";
  if (missingBackend) console.error("PMRFP cron backend unavailable");
  const reportedFailure = (summary?.failedSourceCount ?? 0) > 0 || (summary?.failedDeliveries ?? 0) > 0 ||
    (summary?.failed ?? 0) > 0 || result?.health === "unavailable";
  process.exitCode = status >= 200 && status < 300 && !missingBackend && !reportedFailure ? 0 : 1;
})().catch(error => {
  console.error("PMRFP cron request failed: " + (error.code || error.name));
  process.exitCode = 1;
});`.replace(/\n/g, " ");

const destination = process.argv[2];
if (!destination) throw new Error("Usage: node deploy/vps/render-cron-units.mjs <new-output-directory>");
const { crons } = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
const requested = new Set(process.argv.slice(3));
const units = new Map();
for (const job of crons) {
  if (!routePattern.test(job.path)) throw new Error("Unexpected scheduled route");
  if (requested.size && !requested.has(job.path)) continue;
  const name = "pmrfp-cron-" + job.path.slice("/api/cron/".length).replaceAll("/", "-");
  if (units.has(name)) throw new Error("Duplicate systemd unit name: " + name);
  const isolated = bulkImport.test(job.path);
  const command = isolated ? "/usr/local/sbin/pmrfp-run-import-cron " + container : "/usr/bin/docker exec " + container + " node -e";
  // Feed Health showed the weekly permits run finishing after 16 minutes.
  const requestSeconds = job.path === "/api/cron/open-data/weekly" ? 1800 : 600;
  const serviceSeconds = requestSeconds + (isolated ? 720 : 60);
  const delivery = job.path === "/api/cron/rfp-alerts" || job.path === "/api/cron/saved-rfp-alerts";
  units.set(name, {
    service: `[Unit]
Description=Run PMRFP job ${job.path}
After=docker.service${delivery ? "\nStartLimitIntervalSec=1h\nStartLimitBurst=3" : ""}

[Service]
Type=oneshot
ExecStart=${command} ${JSON.stringify(run(requestSeconds * 1000))} ${job.path}
TimeoutStartSec=${serviceSeconds}${delivery ? "\nRestart=on-failure\nRestartSec=5min" : ""}
`,
    timer: `[Unit]
Description=Schedule PMRFP job ${job.path}

[Timer]
OnCalendar=${calendar(job.schedule)}
AccuracySec=1s
Persistent=false

[Install]
WantedBy=timers.target
`,
  });
}
if (requested.size && units.size !== requested.size) throw new Error("Unknown scheduled route");

mkdirSync(destination, { mode: 0o700 });
for (const [name, unit] of units) {
  writeFileSync(join(destination, name + ".service"), unit.service);
  writeFileSync(join(destination, name + ".timer"), unit.timer);
}
console.log(`Generated ${units.size} VPS schedules in UTC. No jobs were activated.`);
