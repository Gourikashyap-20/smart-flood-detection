#!/usr/bin/env node
/**
 * ===========================================================================
 *  Smart Flood Detection & Road Safety Monitoring System
 *  Standalone MOCK DATA FEED
 * ===========================================================================
 *
 *  Streams synthetic ultrasonic distance readings into the running dashboard.
 *  Use it to demo the UI when no Arduino is plugged in.
 *
 *  - It posts readings to POST /api/mock/ingest on the local server.
 *  - The server tags every injected reading with source "mock", so the
 *    dashboard always shows where a value came from.
 *  - The real serial path is never touched: stop this script and, if an
 *    Arduino is connected, live hardware data takes over automatically.
 *  - Starting this script stops the built-in simulator so two generators never
 *    fight over the dashboard.
 *
 *  Requires Node 18+ (uses the built-in fetch). No npm dependencies.
 *
 *  Usage
 *  -----
 *    node scripts/mock-feed.mjs
 *    node scripts/mock-feed.mjs --scenario rise --interval 700
 *    node scripts/mock-feed.mjs --scenario pulse --duration 60
 *    node scripts/mock-feed.mjs --distance 12 --scenario fixed
 *
 *  Options
 *  -------
 *    --url <url>            Server base URL           (default http://localhost:5678)
 *    --interval <ms>        Delay between readings    (default 1000)
 *    --scenario <name>      sweep | rise | pulse | random | fixed   (default sweep)
 *    --distance <cm>        Value used by "fixed"     (default: mid of the thresholds)
 *    --cycle <seconds>      Duration of one sweep     (default 45)
 *    --invalid-rate <0..1>  Chance of a no-echo frame (default 0.02)
 *    --duration <seconds>   Stop automatically after N seconds
 *    --keep-sim             Do not stop the built-in simulator on start
 *    --quiet                Only print warnings and the summary
 *    --help                 Show this help
 * ===========================================================================
 */

const DEFAULTS = {
  url: "http://localhost:5678",
  interval: 1000,
  scenario: "sweep",
  distance: null,
  cycle: 45,
  invalidRate: 0.02,
  duration: null,
  keepSim: false,
  quiet: false,
};

const HELP = `Standalone mock feed for the Smart Flood Detection dashboard.

Usage:
  node scripts/mock-feed.mjs [options]

Options:
  --url <url>            Server base URL           (default ${DEFAULTS.url})
  --interval <ms>        Delay between readings    (default ${DEFAULTS.interval})
  --scenario <name>      sweep | rise | pulse | random | fixed   (default ${DEFAULTS.scenario})
  --distance <cm>        Value used by "fixed"
  --cycle <seconds>      Duration of one sweep     (default ${DEFAULTS.cycle})
  --invalid-rate <0..1>  Chance of a no-echo frame (default ${DEFAULTS.invalidRate})
  --duration <seconds>   Stop automatically after N seconds
  --keep-sim             Do not stop the built-in simulator on start
  --quiet                Only print warnings and the summary
  --help                 Show this help

Scenarios:
  sweep   Slow safe -> danger -> safe sine sweep (default, demos everything)
  rise    Water steadily rising (distance keeps falling), then resets
  pulse   Flips between safe and danger to exercise the alert log
  random  Random walk around the middle of the range
  fixed   Constant distance (use --distance)
`;

/* ------------------------------------------------------------------ helpers */

const COLOR = {
  reset: "\u001b[0m",
  dim: "\u001b[2m",
  red: "\u001b[31m",
  green: "\u001b[32m",
  yellow: "\u001b[33m",
  cyan: "\u001b[36m",
  magenta: "\u001b[35m",
};

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (color, text) => (useColor ? `${color}${text}${COLOR.reset}` : text);

const RISK_COLOR = { SAFE: COLOR.green, WARNING: COLOR.yellow, DANGER: COLOR.red };

function parseArgs(argv) {
  const options = { ...DEFAULTS };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => argv[++index];
    switch (arg) {
      case "--url":
        options.url = String(next()).replace(/\/+$/, "");
        break;
      case "--interval":
        options.interval = Number(next());
        break;
      case "--scenario":
        options.scenario = String(next());
        break;
      case "--distance":
        options.distance = Number(next());
        break;
      case "--cycle":
        options.cycle = Number(next());
        break;
      case "--invalid-rate":
        options.invalidRate = Number(next());
        break;
      case "--duration":
        options.duration = Number(next());
        break;
      case "--keep-sim":
        options.keepSim = true;
        break;
      case "--quiet":
        options.quiet = true;
        break;
      case "--help":
      case "-h":
        console.log(HELP);
        process.exit(0);
        break;
      default:
        console.error(`Unknown option: ${arg}\n`);
        console.log(HELP);
        process.exit(1);
    }
  }
  return options;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value, digits = 2) => Number(value.toFixed(digits));

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const payload = await response.json();
      message = payload?.error?.message ?? message;
    } catch {
      /* keep the status text */
    }
    throw new Error(message);
  }
  return response.json();
}

async function postRaw(url, text) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: text,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/* ------------------------------------------------------------- value source */

/**
 * Builds the synthetic distance series. The values are derived from the
 * dashboard's own calibrated thresholds (fetched from the server) so the demo
 * exercises the real SAFE / WARNING / DANGER bands.
 */
function createGenerator(options, thresholds) {
  const safe = thresholds.safeDistance;
  const warning = thresholds.warningDistance;
  const danger = thresholds.dangerDistance;
  const middle = (safe + danger) / 2;
  const amplitude = Math.max(2, ((safe - danger) / 2) * 1.35);

  let phase = Math.PI / 2; // start far away => SAFE
  let walker = middle;
  let riseT = 0;
  let pulseHigh = true;
  const riseFrom = Math.min(safe * 1.15, thresholds.minValidDistance + 1);
  const riseTo = Math.max(thresholds.minValidDistance + 0.5, danger * 0.55);
  const riseStart = safe * 1.15;

  function expectedRisk(distance) {
    if (distance <= danger) return "DANGER";
    if (distance <= warning) return "WARNING";
    return "SAFE";
  }

  function next() {
    switch (options.scenario) {
      case "fixed": {
        const value = Number.isFinite(options.distance) ? options.distance : middle;
        return { distance: clamp(value, thresholds.minValidDistance, thresholds.maxValidDistance) };
      }
      case "rise": {
        const steps = Math.max(8, (options.cycle * 1000) / Math.max(50, options.interval));
        riseT += 1 / steps;
        if (riseT > 1) riseT = 0;
        const distance = riseStart + (riseTo - riseStart) * riseT;
        return { distance: clamp(distance, thresholds.minValidDistance, thresholds.maxValidDistance) };
      }
      case "pulse": {
        pulseHigh = !pulseHigh;
        const distance = pulseHigh
          ? safe * 0.95
          : Math.max(thresholds.minValidDistance + 0.5, danger * 0.6);
        return { distance: clamp(distance, thresholds.minValidDistance, thresholds.maxValidDistance) };
      }
      case "random": {
        walker += (Math.random() - 0.5) * amplitude * 0.35;
        walker = clamp(walker, riseTo, riseStart);
        return { distance: walker };
      }
      case "sweep":
      default: {
        phase += (2 * Math.PI * (options.interval / 1000)) / Math.max(5, options.cycle);
        if (phase > Math.PI * 4) phase -= Math.PI * 4;
        const noise = (Math.random() - 0.5) * 2.4;
        const distance = middle + amplitude * Math.sin(phase) + noise;
        return { distance: clamp(distance, thresholds.minValidDistance, thresholds.maxValidDistance) };
      }
    }
  }

  return { next, expectedRisk };
}

/* ------------------------------------------------------------------- main */

const options = parseArgs(process.argv.slice(2));
const ingestUrl = `${options.url}/api/mock/ingest`;

const stats = {
  sent: 0,
  accepted: 0,
  invalid: 0,
  errors: 0,
  lastRisk: null,
  risks: { SAFE: 0, WARNING: 0, DANGER: 0 },
};

async function fetchThresholds() {
  try {
    const response = await fetch(`${options.url}/api/settings`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const settings = await response.json();
    return {
      safeDistance: Number(settings.safeDistance),
      warningDistance: Number(settings.warningDistance),
      dangerDistance: Number(settings.dangerDistance),
      minValidDistance: Number(settings.minValidDistance),
      maxValidDistance: Number(settings.maxValidDistance),
      calibratedAt: settings.calibratedAt ?? null,
    };
  } catch (error) {
    console.error(
      paint(COLOR.red, `\n  Cannot reach the dashboard API at ${options.url}`),
    );
    console.error(paint(COLOR.dim, `  ${error instanceof Error ? error.message : error}`));
    console.error(
      paint(COLOR.dim, "  Start the app first (pnpm dev) and try again.\n"),
    );
    process.exit(1);
  }
}

const thresholds = await fetchThresholds();
const generator = createGenerator(options, thresholds);

if (!options.quiet) {
  console.log("");
  console.log(paint(COLOR.cyan, "  Mock feed -> Smart Flood Detection dashboard"));
  console.log(paint(COLOR.dim, `  server      ${options.url}`));
  console.log(paint(COLOR.dim, `  scenario    ${options.scenario}   interval ${options.interval} ms`));
  console.log(
    paint(
      COLOR.dim,
      `  thresholds  safe ${thresholds.safeDistance} cm | warning ${thresholds.warningDistance} cm | danger ${thresholds.dangerDistance} cm` +
        (thresholds.calibratedAt ? "  (calibrated)" : "  (not calibrated - defaults)"),
    ),
  );
  console.log(paint(COLOR.dim, "  press Ctrl+C to stop"));
  console.log("");
}

let stopping = false;

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  if (process.stdout.isTTY && !options.quiet) process.stdout.write("\n");
  try {
    await postJson(`${options.url}/api/mock/stop`, {});
  } catch {
    /* server may already be gone */
  }
  console.log(paint(COLOR.cyan, "\n  Mock feed stopped."));
  console.log(
    paint(
      COLOR.dim,
      `  frames sent ${stats.sent} | accepted ${stats.accepted} | rejected ${stats.invalid} | request errors ${stats.errors}`,
    ),
  );
  console.log(
    paint(
      COLOR.dim,
      `  status seen  SAFE ${stats.risks.SAFE} | WARNING ${stats.risks.WARNING} | DANGER ${stats.risks.DANGER}`,
    ),
  );
  console.log(
    paint(COLOR.dim, "  Live serial data (if a device is connected) takes over again.\n"),
  );
  process.exit(code);
}

process.on("SIGINT", () => void shutdown(0));
process.on("SIGTERM", () => void shutdown(0));

async function tick() {
  if (stopping) return;
  const { distance } = generator.next();
  const useInvalid = Math.random() < clamp(options.invalidRate, 0, 0.9);

  try {
    let result;
    if (useInvalid) {
      // Two flavours of bad frame: an HC-SR04 missed echo, and plain garbage.
      if (Math.random() < 0.5) {
        result = await postJson(ingestUrl, { distance: 0 });
      } else {
        result = await postRaw(ingestUrl, "sensor timeout");
      }
    } else {
      result = await postJson(ingestUrl, { distance: round(distance) });
    }

    stats.sent += 1;
    if (result.status === "ok") {
      stats.accepted += 1;
      const value = result.reading?.distance ?? distance;
      const risk = result.reading?.risk ?? generator.expectedRisk(distance);
      stats.lastRisk = risk;
      stats.risks[risk] += 1;
      if (!options.quiet) {
        process.stdout.write(
          `\r  ${paint(COLOR.cyan, "→")} ${String(value).padStart(6)} cm   ` +
            `${paint(RISK_COLOR[risk] ?? COLOR.dim, risk.padEnd(7))} ` +
            paint(COLOR.dim, `sent ${stats.sent}`) +
            "          ",
        );
      }
    } else {
      stats.invalid += 1;
      if (!options.quiet) {
        process.stdout.write(
          `\r  ${paint(COLOR.yellow, "→")} ${paint(COLOR.yellow, "invalid frame sent (SENSOR ERROR path)")}` +
            "          ",
        );
      }
    }
  } catch (error) {
    stats.errors += 1;
    if (!options.quiet) {
      process.stdout.write(
        `\r  ${paint(COLOR.red, "!")} ${paint(COLOR.red, `request failed: ${error instanceof Error ? error.message : error}`)}          `,
      );
    }
  }
}

/* --------------------------------------------------------------- bootstrap */

try {
  if (!options.keepSim) {
    await postJson(`${options.url}/api/simulation/stop`, {}).catch(() => {});
  }
} catch {
  /* ignore */
}

if (options.duration && options.duration > 0) {
  setTimeout(() => void shutdown(0), options.duration * 1000);
}

// First frame immediately, then on the interval.
void tick();
const timer = setInterval(() => void tick(), Math.max(50, options.interval));
