// The page: reads the inputs, draws the charts and readouts, and keeps
// them live. All the game maths lives in the modules imported here.

import {
  WEEKDAYS,
  fmtDate,
  fmtDateTime,
  fmtDay,
  fmtNum,
  formatElapsed,
  formatGap,
  pad,
} from "./format.js";
import {
  DAY_MS,
  SERVERS,
  addDaysLocal,
  addMs,
  detectClosestServer,
  mondayOfWeek,
  startOfDay,
} from "./time.js";
import {
  GOAL_DATE_MAX_DAYS,
  bannerGoalKey,
  eventOccurrences,
  nextBanner,
  nextOccurrences,
  resolveGoal,
  upcomingBanners,
} from "./calendar.js";
import {
  DAILY_SPEND_DEFAULT,
  MAX_CONDENSED,
  RESIN_CAP,
  RESIN_PER_CONDENSED,
  RESIN_PER_DAY,
  STORAGE_CAP,
  WEEKLY_RUNS_DEFAULT,
  resinOutlook,
} from "./resin.js";
import {
  COMPANION_CAP,
  COMPANION_RATE_DEFAULT,
  companionAt,
  companionPlan,
} from "./companion.js";
import {
  CONTEXT_WEEKS,
  TRANSIENT_RESIN,
  TRANSIENT_SOURCES,
  eventResinWindow,
  transientOpportunities,
} from "./transient.js";
import {
  ASCENSION_COST,
  ASCENSION_SLIVERS,
  DUST_PER_PACK,
  GEM_TIERS,
  GEM_TIERS_DESC,
  asGems,
  benchSteps,
  gemPlan,
} from "./gems.js";

// One colour per week a copy comes from, cycled. Four is enough that
// neighbours never repeat in a lane, whether a source packs into one lane
// or two.
const PERIOD_COLORS = [
  [65, 112, 79],
  [63, 107, 134],
  [122, 74, 107],
  [107, 106, 47],
];

const COMPANION_COLOR = [65, 112, 79];

// Breathing room either side of the charted range.
const PAD_DAYS_BEFORE = 1;
const PAD_DAYS_AFTER = 2;
// Never draw less than a fortnight (so a nearly-full stockpile still has a
// readable axis) and never more than this, however slowly the bar fills.
const MIN_HORIZON_DAYS = 14;
const MAX_HORIZON_DAYS = 150;
// The arrows move by a whole week, because the gridlines, the resets and
// every Transient window are weekly — a week is the unit that lines up.
const PAN_STEP_DAYS = 7;
// Below this span a day is wide enough to be worth its own gridline.
const DAILY_GRID_MAX_DAYS = 21;

const COOKIE_SERVER = "gscServer";
const COOKIE_INPUTS = "gscInputs";

const selectServer = document.getElementById("server-select");
const selectGoal = document.getElementById("goal-select");
const inputGoalDate = document.getElementById("goal-date");
const goalDateField = document.getElementById("goal-date-field");
const goalHint = document.getElementById("goal-hint");
// The saved choice, held until the picker has options to select it among.
let goalSelection = "next";
const inputCurrent = document.getElementById("current-resin");
const inputCurrentCondensed = document.getElementById("current-condensed");
const inputDailySpend = document.getElementById("daily-spend");
const inputTrounceOn = document.getElementById("trounce-on");
const inputWeeklyRuns = document.getElementById("weekly-runs");
const inputCompanion = document.getElementById("current-companion");
const inputCompanionRate = document.getElementById("companion-rate");

const tzHint = document.getElementById("tz-hint");
const errorEl = document.getElementById("error");
const companionError = document.getElementById("companion-error");

const resinTl = document.getElementById("resin-tl");
const resinReadout = document.getElementById("resin-readout");
const resinVerdict = document.getElementById("resin-verdict");
const resinLegend = document.getElementById("resin-legend");
const viewOpts = Array.from(document.querySelectorAll(".tl-opt[data-days]"));
// Both cards carry a copy of the strip, and every copy drives the one
// shared window — so they're wired and synced as one set.
const viewNavs = Array.from(document.querySelectorAll(".tl-nav[data-step]"));
// Nine gem inputs, held in the shape the calculator wants them rather than
// as nine more named handles.
function gemPoolInputs(which) {
  const out = {};
  for (const tier of GEM_TIERS) {
    out[tier.key] = document.getElementById(`gem-${which}-${tier.key}`);
  }
  return out;
}
const gemPools = {
  target: gemPoolInputs("target"),
  off: gemPoolInputs("off"),
};
const inputGemDust = document.getElementById("gem-dust");
const inputGemTrial = document.getElementById("gem-trial");
const inputGemQuest = document.getElementById("gem-quest");
const gemError = document.getElementById("gem-error");
const gemBadge = document.getElementById("gem-badge");
const gemReadout = document.getElementById("gem-readout");
const gemSteps = document.getElementById("gem-steps");
const gemVerdict = document.getElementById("gem-verdict");
const gemCostReadout = document.getElementById("gem-cost-readout");

const companionTl = document.getElementById("companion-tl");
const companionReadout = document.getElementById("companion-readout");
const companionVerdict = document.getElementById("companion-verdict");

// ---- small helpers ------------------------------------------------

function el(tag, cls) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  return node;
}

function rgb(triple) {
  return `rgb(${triple[0]}, ${triple[1]}, ${triple[2]})`;
}

function rgba(triple, alpha) {
  return `rgba(${triple[0]}, ${triple[1]}, ${triple[2]}, ${alpha})`;
}

// Strong enough to hold its hue against the card, weak enough that a full
// block beside it is unmistakably the darker of the two.
const SOFT_ALPHA = 0.35;

function paint(node, triple) {
  node.style.setProperty("--seg", rgb(triple));
  node.style.setProperty("--seg-soft", rgba(triple, SOFT_ALPHA));
}

function readNumber(input, fallback) {
  return input.value === "" ? fallback : Number(input.value);
}

// ---- timeline scaffolding -------------------------------------------

// A chart is a shared date range plus rows. Everything inside is placed as
// a percentage of that range, so the chart fits whatever width it is given.
function buildTimeline(host, range, events, now) {
  host.innerHTML = "";
  const from = range.start.getTime();
  const span = range.end.getTime() - from;
  const rawPct = (date) => ((date.getTime() - from) / span) * 100;
  const pct = (date) => Math.min(100, Math.max(0, rawPct(date)));

  const makeRow = (labelText, cls) => {
    const row = el("div", cls ? `tl-row ${cls}` : "tl-row");
    const label = el("div", "tl-label");
    label.textContent = labelText || "";
    const track = el("div", "tl-track");
    row.append(label, track);
    return { row, track };
  };

  const marks = makeRow("", "tl-marks");
  const dates = makeRow("", "tl-dates");
  const body = el("div", "tl-body");
  const grid = el("div", "tl-grid");
  body.appendChild(grid);
  host.append(marks.row, dates.row, body);

  // How wide the plot actually is, so text can be fitted in pixels rather
  // than in percentages — the same 6% of the track is a comfortable label
  // on a desktop and an illegible sliver on a phone.
  const trackPx = dates.track.clientWidth || 600;
  const fits = (text, widthPct) =>
    (widthPct / 100) * trackPx > text.length * 4.4 + 8;

  // Zoomed out, the Monday reset is the only gridline worth drawing.
  // Zoomed in there is room for every day, and the Mondays stay darker so
  // the weekly cadence is still what you read first. Labels thin out until
  // they stop running into each other.
  const spanDays = span / DAY_MS;
  const tickDays = spanDays <= DAILY_GRID_MAX_DAYS ? 1 : 7;
  const pxPerTick = (tickDays / spanDays) * trackPx;
  const labelEvery = Math.max(1, Math.ceil(46 / pxPerTick));
  let index = 0;
  for (
    let tick =
      tickDays === 1 ? startOfDay(range.start) : mondayOfWeek(range.start);
    tick <= range.end;
    tick = addDaysLocal(tick, tickDays), index += 1
  ) {
    if (tick < range.start) continue;
    const line = el("i", tick.getDay() === 1 ? "tl-week" : "tl-week minor");
    line.style.left = `${pct(tick)}%`;
    grid.appendChild(line);
    // Skip anything too near the right edge — the text would overflow.
    if (index % labelEvery !== 0 || rawPct(tick) > 94) continue;
    const label = el("span", "tl-date");
    label.style.left = `${pct(tick)}%`;
    label.textContent = fmtDay(tick);
    dates.track.appendChild(label);
  }

  const addLine = (date, cls) => {
    const line = el("i", `tl-line ${cls}`);
    line.style.left = `${pct(date)}%`;
    grid.appendChild(line);
  };
  const addPill = (date, cls, text) => {
    const pill = el("span", `tl-pill ${cls}`);
    pill.textContent = text;
    // Anchor from the right near the end of the range so the last pill
    // can't spill out of the card.
    if (rawPct(date) > 78) pill.style.right = `${100 - pct(date)}%`;
    else pill.style.left = `${pct(date)}%`;
    marks.track.appendChild(pill);
  };

  // Zoomed in, "now" can sit outside the window — drawing it anyway would
  // clamp it to an edge and claim the window starts or ends at this
  // moment, which is exactly the thing the reader is checking.
  const inRange = (date) => date >= range.start && date <= range.end;

  if (inRange(now)) {
    addLine(now, "now");
    addPill(now, "now", "Now");
  }
  for (const event of events) {
    if (!inRange(event.date)) continue;
    // The goal keeps its own colour whether it's a banner or a date, so
    // the line the whole chart is measured against is the one that stands
    // out.
    const cls = event.goal ? `${event.key} goal` : event.key;
    addLine(event.date, cls);
    addPill(
      event.date,
      cls,
      event.goal && event.key !== "goal"
        ? `Goal: ${event.name} · ${fmtDay(event.date)}`
        : `${event.name} · ${fmtDay(event.date)}`,
    );
  }

  return {
    pct,
    rawPct,
    fits,
    marksTrack: marks.track,
    addRow(labelText, cls) {
      const { row, track } = makeRow(labelText, cls);
      body.appendChild(row);
      return track;
    },
    addGroup() {
      const group = el("div", "tl-group");
      body.appendChild(group);
      return {
        addRow(labelText, cls) {
          const { row, track } = makeRow(labelText, cls);
          group.appendChild(row);
          return track;
        },
      };
    },
  };
}

// Pills can't be positioned before they're measured, so stack them onto as
// few lanes as they'll fit on once the browser has laid them out.
function layoutMarks(track) {
  const pills = Array.from(track.children);
  if (!pills.length) return;
  const base = track.getBoundingClientRect();
  const laneEnds = [];
  for (const pill of pills) {
    const box = pill.getBoundingClientRect();
    const left = box.left - base.left;
    let lane = laneEnds.findIndex((end) => end <= left - 4);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = box.right - base.left;
    pill.style.top = `${lane * 1.15}rem`;
  }
  track.style.height = `${laneEnds.length * 1.15}rem`;
}

// One stretch of a headline bar. `from`/`to` are moments; a null `to`
// means it runs off the end of the chart.
function addSegment(chart, track, spec) {
  // Measured unclamped first: a stretch that starts before the window or
  // runs past its end is drawn to the edge and marked as cut off, rather
  // than being squashed into the visible part.
  const rawLeft = chart.rawPct(spec.from);
  const rawRight = spec.to === null ? 100 : chart.rawPct(spec.to);
  if (rawRight <= 0 || rawLeft >= 100) return null;
  const left = chart.pct(spec.from);
  const right = spec.to === null ? 100 : chart.pct(spec.to);
  const width = right - left;
  if (width <= 0.05) return null;
  const seg = el("i", `tl-seg ${spec.fill}`);
  paint(seg, spec.color);
  seg.style.left = `${left}%`;
  if (rawLeft < -0.05) seg.classList.add("clip-left");
  if (rawRight > 100.05) seg.classList.add("clip-right");
  seg.style.width = `${width}%`;
  if (spec.to === null) seg.classList.add("clip-right");
  // Only label it when the words will actually fit.
  if (spec.text && chart.fits(spec.text, width)) {
    seg.textContent = spec.text;
  }
  if (spec.title) seg.title = spec.title;
  track.appendChild(seg);
  return seg;
}

function itemIcon(name) {
  const icon = el("img", "item-icon");
  icon.src = `icons/${name}.png`;
  icon.alt = "";
  return icon;
}

function readoutRow(host, key, value, tone, iconName) {
  const row = el("div", "readout-row");
  const k = el("span", "readout-key");
  k.textContent = key;
  if (iconName) k.prepend(itemIcon(iconName));
  const v = el("span", tone ? `readout-val ${tone}` : "readout-val");
  v.textContent = value;
  row.append(k, v);
  host.appendChild(row);
}

// ---- the stock chart -------------------------------------------------

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, value);
  }
  return node;
}

function svgPoints(points) {
  return points.map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join(" ");
}

// The chart row's height, in percent, that the 0–500 scale spans. The gap
// above full leaves room for the waste band.
const STOCK_TOP = 14;
const STOCK_BOTTOM = 97;

function stockY(stock) {
  return STOCK_BOTTOM - (stock / STORAGE_CAP) * (STOCK_BOTTOM - STOCK_TOP);
}

// A stock line is straight until it flattens at full or empty, so three
// points draw it: where the window (or now) starts, the bend, the end.
function stockPoints(line, chart, range, now) {
  const from = now > range.start ? now : range.start;
  const dates = [from];
  const bend = line.fullAt || line.emptyAt;
  if (bend && bend > from && bend < range.end) dates.push(bend);
  dates.push(range.end);
  return dates.map((date) => [chart.rawPct(date), stockY(line.at(date))]);
}

// Labels sit beside a point, flipping to its left near the right edge so
// they stay inside the card.
function placeLabel(node, xPct) {
  if (xPct > 78) {
    node.style.right = `${100 - xPct}%`;
    node.classList.add("flip");
  } else {
    node.style.left = `${xPct}%`;
  }
}

// Resin held — the bar plus Condensed — as a line over time. The filled
// line is your plan, the dashed one is holding back every point, and the
// red band is regen thrown away between filling up and the goal.
function renderStock(chart, track, state) {
  const { range, now, goal, outlook } = state;
  const { plan, hoard } = outlook;

  if (now >= range.end) {
    const note = el("span", "tl-empty");
    note.textContent = "This window is in the past — scroll forward.";
    track.appendChild(note);
    return;
  }

  const svg = svgEl("svg", {
    class: "stock-svg",
    viewBox: "0 0 100 100",
    preserveAspectRatio: "none",
    "aria-hidden": "true",
  });
  const flat = { "vector-effect": "non-scaling-stroke" };

  for (const [level, text] of [
    [STORAGE_CAP, `${STORAGE_CAP} full`],
    [RESIN_CAP, `${RESIN_CAP} bar`],
  ]) {
    const y = stockY(level);
    svg.append(
      svgEl("line", { class: "stock-ref", x1: 0, x2: 100, y1: y, y2: y, ...flat }),
    );
    const tag = el("span", "stock-ref-label");
    tag.textContent = text;
    tag.style.top = `${y}%`;
    track.appendChild(tag);
  }

  const clampPct = (n) => Math.min(100, Math.max(0, n));
  if (plan.fullAt && plan.fullAt < goal.date) {
    const x1 = clampPct(chart.rawPct(plan.fullAt));
    const x2 = clampPct(chart.rawPct(goal.date));
    if (x2 > x1) {
      svg.append(
        svgEl("rect", {
          class: "stock-waste",
          x: x1,
          width: x2 - x1,
          y: 0,
          height: stockY(STORAGE_CAP),
        }),
      );
      const text = `${fmtNum(plan.wasted)} wasted`;
      if (chart.fits(text, x2 - x1)) {
        const tag = el("span", "stock-waste-label");
        tag.textContent = text;
        tag.style.left = `${x1}%`;
        tag.style.width = `${x2 - x1}%`;
        track.appendChild(tag);
      }
    }
  }

  if (hoard.rate !== plan.rate) {
    svg.append(
      svgEl("polyline", {
        class: "stock-hoard",
        points: svgPoints(stockPoints(hoard, chart, range, now)),
        ...flat,
      }),
    );
  }

  const points = stockPoints(plan, chart, range, now);
  const [firstX] = points[0];
  const [lastX] = points[points.length - 1];
  svg.append(
    svgEl("polygon", {
      class: "stock-area",
      points: svgPoints([...points, [lastX, STOCK_BOTTOM], [firstX, STOCK_BOTTOM]]),
    }),
    svgEl("polyline", { class: "stock-line", points: svgPoints(points), ...flat }),
  );
  track.appendChild(svg);

  for (const craft of outlook.crafts) {
    if (craft.at < range.start || craft.at > range.end) continue;
    const dot = el("i", "stock-dot craft");
    dot.style.left = `${chart.pct(craft.at)}%`;
    dot.style.top = `${stockY(craft.level)}%`;
    dot.title = `Condensed #${craft.n} craftable — ${fmtDateTime(craft.at)}.`;
    track.appendChild(dot);
  }

  if (goal.date >= range.start && goal.date <= range.end) {
    const x = chart.pct(goal.date);
    const y = stockY(plan.atGoal);
    const dot = el("i", "stock-dot goal");
    dot.style.left = `${x}%`;
    dot.style.top = `${y}%`;
    track.appendChild(dot);
    const tag = el("span", "stock-goal-label");
    tag.textContent = `${fmtNum(plan.atGoal)} at goal`;
    tag.style.top = `${y}%`;
    placeLabel(tag, x);
    track.appendChild(tag);
  }

  const sr = el("span", "sr-only");
  sr.textContent = `Resin held: ${fmtNum(outlook.start)} now, ${fmtNum(plan.atGoal)} at ${goal.name}${
    plan.wasted ? `, with ${fmtNum(plan.wasted)} wasted before then` : ""
  }.`;
  track.appendChild(sr);
}

// ---- charts ----------------------------------------------------------

function renderResinChart(state) {
  const { range, events, now, goal } = state;
  const chart = buildTimeline(resinTl, range, events, now);

  renderStock(chart, chart.addRow("Resin held", "tl-stock"), state);

  // Worked out over the whole fitted span, not the visible window, so
  // zooming in never changes what the readout says you'll have banked.
  const groups = TRANSIENT_SOURCES.map((source) => ({
    source,
    ops: transientOpportunities(
      source,
      goal.date,
      now,
      state.dataEnd,
      state.server,
    ),
  }));

  let totalKeep = 0;
  for (const { source, ops } of groups) {
    totalKeep += ops.filter((op) => op.keep).length;
    const group = chart.addGroup();

    if (!ops.length) {
      const lane = group.addRow(source.short, "tl-lane");
      const none = el("span", "tl-empty");
      none.textContent = source.activeWeeks
        ? "No payout week in this range."
        : "Nothing to claim in this range.";
      lane.appendChild(none);
      continue;
    }

    // Windows that don't overlap can share a lane, so a source needs only
    // as many rows as it has simultaneously-valid copies. Realm Depot buys
    // one a week and each lasts a fortnight, so it packs into two lanes
    // that each read as a continuous strip — which is exactly why the
    // colour has to change at every handover.
    const lanes = [];
    for (const op of ops) {
      let lane = lanes.find((l) => l.end <= op.available.getTime());
      if (!lane) {
        lane = { end: -Infinity, ops: [] };
        lanes.push(lane);
      }
      lane.ops.push(op);
      lane.end = op.expiry.getTime();
    }

    lanes.forEach((lane, laneIndex) => {
      // Name once per source — the legend carries the rest.
      const track = group.addRow(
        laneIndex === 0 ? source.short : "",
        "tl-lane",
      );
      for (const op of lane.ops) {
        const color =
          PERIOD_COLORS[
            ((op.period % PERIOD_COLORS.length) + PERIOD_COLORS.length) %
              PERIOD_COLORS.length
          ];
        const grabbed = op.isThisWeek
          ? `this week from ${fmtDate(op.available)}`
          : fmtDate(op.available);
        const how = op.alreadyHeld
          ? `${source.name} — in hand since ${fmtDate(op.available)}, expires ${fmtDate(op.expiry)}.`
          : `${source.name} — ${source.verb.toLowerCase()} ${grabbed}, expires ${fmtDate(op.expiry)}.`;
        const verdict = op.keep
          ? `Still valid at ${goal.name} on ${fmtDate(goal.date)}.`
          : op.context === "gone"
            ? "Already expired — shown for context."
            : op.context === "later"
              ? `Next chance, but not claimable until after ${goal.name}.`
              : `Gone before ${goal.name} — spend it, don't hoard it.`;
        const title = `${how} ${verdict}`;

        // The claim window always closes when the week does; the copy then
        // lives one more week on top of that.
        const weekEnd = addDaysLocal(op.monday, 7);
        const segments = [
          {
            fill: "claim",
            from: op.available,
            to: weekEnd < op.expiry ? weekEnd : op.expiry,
            text: "claim",
          },
          {
            fill: "hold",
            from: weekEnd > op.available ? weekEnd : op.available,
            to: op.expiry,
            text: `expires ${fmtDay(op.expiry)}`,
            chip: true,
          },
        ];
        for (const spec of segments) {
          if (spec.to <= spec.from) continue;
          if (spec.to <= range.start || spec.from >= range.end) continue;
          const seg = addSegment(chart, track, {
            from: spec.from,
            to: spec.to,
            fill: spec.fill,
            color,
            title,
          });
          if (!seg) continue;
          if (!op.keep) seg.classList.add("faded");
          if (spec.from < range.start) seg.classList.add("clip-left");
          if (spec.to > range.end) seg.classList.add("clip-right");
          // Solid backing so the date stays crisp over the gridlines.
          const width = chart.pct(spec.to) - chart.pct(spec.from);
          if (chart.fits(spec.text, width)) {
            if (spec.chip) {
              const chip = el("span", "tl-seg-label");
              chip.textContent = spec.text;
              seg.appendChild(chip);
            } else {
              seg.textContent = spec.text;
            }
          }
        }

        const sr = el("span", "sr-only");
        sr.textContent = title;
        track.appendChild(sr);
      }
    });
  }

  layoutMarks(chart.marksTrack);
  renderResinReadout(state, groups, totalKeep);
  return totalKeep;
}

function renderResinReadout(state, groups, totalKeep) {
  const { outlook, goal, now } = state;
  const { plan, hoard } = outlook;
  resinReadout.innerHTML = "";
  resinLegend.innerHTML = "";

  const when = (date) =>
    date <= now ? "already" : `${fmtDateTime(date)} · in ${formatGap(date - now)}`;
  const transient = totalKeep * TRANSIENT_RESIN;

  readoutRow(
    resinReadout,
    "Holding now (bar + Condensed)",
    `${fmtNum(outlook.start)} of ${STORAGE_CAP}`,
  );
  readoutRow(
    resinReadout,
    "Your spend",
    `${fmtNum(outlook.spend)}/day against ${RESIN_PER_DAY} regen`,
  );
  if (plan.fullAt) {
    readoutRow(resinReadout, "Full on your plan", when(plan.fullAt));
  } else if (plan.emptyAt && plan.emptyAt <= now) {
    readoutRow(
      resinReadout,
      "On your plan",
      "nothing builds up — you spend it as it regenerates",
      "bad",
    );
  } else if (plan.emptyAt) {
    readoutRow(resinReadout, "Runs dry on your plan", when(plan.emptyAt), "bad");
  } else {
    readoutRow(resinReadout, "On your plan", "holding steady");
  }
  if (hoard.fullAt && hoard.fullAt > now && hoard.rate !== plan.rate) {
    readoutRow(resinReadout, "Full if you hoard everything", when(hoard.fullAt));
  }

  // The first Condensed craft is the deadline you can act on soonest.
  const crafts = outlook.crafts;
  if (crafts.length) {
    const every =
      crafts.length > 1
        ? `, then every ${formatElapsed((RESIN_PER_CONDENSED / plan.rate) * 1440)}, ${crafts.length} in all`
        : "";
    readoutRow(
      resinReadout,
      `Craft Condensed #1 by${every}`,
      when(crafts[0].at),
      undefined,
      "condensed-resin",
    );
  }

  readoutRow(
    resinReadout,
    `Transient Resin banked by ${goal.name}`,
    totalKeep
      ? `+${fmtNum(transient)} · ${totalKeep} ${totalKeep === 1 ? "copy" : "copies"}`
      : "nothing survives that long",
    totalKeep ? "good" : undefined,
    "transient-resin",
  );
  readoutRow(
    resinReadout,
    `Ready to spend at ${goal.name}`,
    `${fmtNum(plan.atGoal + transient)}${transient ? ` (${fmtNum(plan.atGoal)} held + ${fmtNum(transient)} Transient)` : ""}`,
    "good",
  );
  readoutRow(
    resinReadout,
    `Regen wasted before ${goal.name}`,
    plan.wasted
      ? `${fmtNum(plan.wasted)} — spend ${fmtNum(Math.ceil(outlook.spendToAvoidWaste))}/day to waste none`
      : "none",
    plan.wasted ? "bad" : "good",
  );

  // Whether you fill up before the goal is the point of the chart, so
  // say it in words — with the number that fixes it.
  const total = fmtNum(plan.atGoal + transient);
  if (plan.wasted) {
    const full =
      plan.fullAt <= now
        ? "You're already full"
        : `You'll be full on ${fmtDateTime(plan.fullAt)}`;
    resinVerdict.textContent = `${full}, ${formatGap(goal.date - (plan.fullAt <= now ? now : plan.fullAt))} before ${goal.name}, and throw away about ${fmtNum(plan.wasted)} resin by then. Spend about ${fmtNum(Math.ceil(outlook.extraSpend))} more a day and you'll arrive exactly full, with ${fmtNum(STORAGE_CAP + transient)} to spend.`;
  } else if (plan.rate < 0) {
    const shrink =
      plan.emptyAt <= now
        ? "nothing builds up"
        : plan.emptyAt < goal.date
          ? `your stock runs dry on ${fmtDate(plan.emptyAt)}`
          : "your stock shrinks";
    resinVerdict.textContent = `You spend ${fmtNum(outlook.spend)} a day against ${RESIN_PER_DAY} regen, so ${shrink}. You'll reach ${goal.name} on ${fmtDate(goal.date)} with ${total} to spend.`;
  } else {
    resinVerdict.textContent = `You reach ${goal.name} on ${fmtDate(goal.date)} with ${total} to spend and nothing wasted${
      plan.atGoal < STORAGE_CAP ? ` — there's room to hoard ${fmtNum(STORAGE_CAP - plan.atGoal)} more` : ""
    }.`;
  }

  renderResinLegend(groups, goal, now, state.server);
}

function renderResinLegend(groups, goal, now, server) {
  for (const { source, ops } of groups) {
    const keepCount = ops.filter((op) => op.keep).length;
    const entry = el("div", "leg-src");
    const name = el("span", "leg-name");
    name.textContent = `${source.short} `;

    // "Banks nothing" has several very different causes, and lumping them
    // together reads as "nothing to claim" when a copy may be sitting
    // there right now that simply won't survive until the goal.
    const live = ops.filter((op) => op.available <= now && op.expiry > now);
    const claimableNow = live[live.length - 1];
    // "Not yet" and "too late" are opposite problems and a source that
    // hasn't opened yet must not read as one whose copies keep dying.
    const notYet = ops.find((op) => op.context === "later");
    const total = el("span", keepCount ? "leg-total" : "leg-total none");
    if (keepCount) {
      total.textContent = `+${keepCount * TRANSIENT_RESIN} banked`;
    } else if (claimableNow) {
      total.textContent = `in hand, but dies ${fmtDay(claimableNow.expiry)}`;
    } else if (ops.some((op) => !op.context)) {
      total.textContent = "every copy expires too early";
    } else if (notYet) {
      total.textContent = `nothing until ${fmtDay(notYet.available)}, after ${goal.name}`;
    } else {
      total.textContent = "nothing to claim in time";
    }

    const detail = el("span");
    const full = source.name === source.short ? "" : `${source.name} · `;
    const parts = [`${full}${source.meta}`, source.sub];
    if (source.activeWeeks) {
      // Say when the source actually pays out, so a source contributing
      // nothing reads as "not yet" rather than as a mistake.
      const window = eventResinWindow(now, source.activeWeeks, server);
      if (window) {
        const days = source.claimFromDay
          ? `, ${WEEKDAYS[source.claimFromDay % 7]}–${WEEKDAYS[0]} only`
          : "";
        parts.push(
          `pays out weeks ${source.activeWeeks[0]}–${source.activeWeeks[1]} of each 12-week cycle${days}, i.e. ${fmtDay(window.start)} – ${fmtDay(window.end)}`,
        );
      }
    }
    detail.textContent = ` — ${parts.join(" · ")} — `;
    entry.append(name, detail, total);
    resinLegend.appendChild(entry);
  }

  const note = el("div", "leg-note");
  note.textContent = `Transient Resin is stored as an item, so it doesn't count against your 200 cap — each copy banks +60 on top of the bar. Colour marks which week a copy comes from, so a change of colour in a lane is where one copy hands over to the next. Faded copies can't reach ${goal.name}.`;
  resinLegend.appendChild(note);

  // The key says what each mark on the chart is.
  const keys = el("div", "leg-keys");
  for (const [cls, label] of [
    ["stock", "Resin held on your plan"],
    ["stock-hoard", "If you hoard everything"],
    ["stock-waste", "Regen thrown away before your goal"],
    ["dot", "Condensed craftable"],
  ]) {
    const item = el("span");
    item.append(el("i", `leg-swatch ${cls}`), document.createTextNode(label));
    keys.appendChild(item);
  }
  for (const [cls, color, label] of [
    ["solid", PERIOD_COLORS[0], "Transient copy: still claimable"],
    ["hollow", PERIOD_COLORS[0], "…then yours until it expires"],
  ]) {
    const item = el("span");
    const swatch = el("i", `leg-swatch ${cls}`);
    paint(swatch, color);
    item.append(swatch, document.createTextNode(label));
    keys.appendChild(item);
  }
  for (const [cls, label] of [
    ["line goal", "Your goal"],
    ["line", "Banner"],
    ["line stygian", "Stygian Onslaught"],
  ]) {
    const item = el("span");
    item.append(el("i", `leg-swatch ${cls}`), document.createTextNode(label));
    keys.appendChild(item);
  }
  resinLegend.appendChild(keys);
}

function renderCompanionChart(state) {
  const { range, events, now, companion, goal } = state;
  const chart = buildTimeline(companionTl, range, events, now);
  const track = chart.addRow("Comp. EXP", "tl-bar");

  companionReadout.innerHTML = "";

  if (companion.already) {
    const note = el("span", "tl-empty");
    note.textContent = "Already at 500 — pour it into someone.";
    track.appendChild(note);
  } else if (companion.at === null) {
    const note = el("span", "tl-empty");
    note.textContent = "Nothing accruing at a rate of 0/hr.";
    track.appendChild(note);
  } else {
    const seg = addSegment(chart, track, {
      from: now,
      to: companion.at > range.end ? null : companion.at,
      fill: "solid",
      color: COMPANION_COLOR,
      title: `Caps at ${COMPANION_CAP} on ${fmtDateTime(companion.at)}.`,
    });
    if (seg) {
      seg.classList.add("first", "last");
    } else {
      const note = el("span", "tl-empty");
      note.textContent =
        now >= range.end
          ? "The bar hasn't started yet at this point — scroll forward."
          : "Capped before this window — scroll back.";
      track.appendChild(note);
    }
  }

  layoutMarks(chart.marksTrack);

  if (companion.already) {
    readoutRow(companionReadout, "Storage", "already at 500", "bad");
  } else if (companion.at === null) {
    readoutRow(companionReadout, "Full at", "never — rate is 0/hr");
  } else {
    readoutRow(
      companionReadout,
      "Full at",
      `${fmtDateTime(companion.at)} · in ${formatGap(companion.at - now)}`,
    );
    readoutRow(
      companionReadout,
      "Payouts needed",
      `${fmtNum(companion.payouts)}, one on each hour mark`,
    );
  }

  if (companion.already) {
    companionVerdict.textContent = `You're capped ${formatGap(goal.date - now)} before ${goal.name} — everything the pot generates until then is lost.`;
  } else if (companion.at === null) {
    companionVerdict.textContent =
      "With no characters generating Companionship EXP there's nothing to bank. Put someone in the pot.";
  } else if (companion.at < goal.date) {
    companionVerdict.textContent = `Full ${formatGap(goal.date - companion.at)} before ${goal.name} on ${fmtDate(goal.date)} — you'll have the whole 500 ready, and you'll be overflowing for that long.`;
  } else {
    companionVerdict.textContent = `${capitalize(goal.name)} lands ${formatGap(companion.at - goal.date)} before you'd top out, so you'll arrive short of the full 500.`;
  }
}

// ---- cookies ---------------------------------------------------------

function getCookie(name) {
  const match = document.cookie.match(
    new RegExp("(?:^|; )" + name + "=([^;]*)"),
  );
  return match ? decodeURIComponent(match[1]) : null;
}

function setCookie(name, value) {
  const exp = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${exp}; path=/; SameSite=Lax`;
}

const PERSISTED = {
  resin: inputCurrent,
  condensed: inputCurrentCondensed,
  daily: inputDailySpend,
  runs: inputWeeklyRuns,
  companion: inputCompanion,
  companionRate: inputCompanionRate,
  goalDate: inputGoalDate,
};

// The gem inputs are keyed by id: there are nine of them, and the ids
// already say which pool and which tier.
const PERSISTED_GEMS = Object.fromEntries(
  [
    inputGemDust,
    ...Object.values(gemPools.target),
    ...Object.values(gemPools.off),
  ].map((input) => [input.id, input]),
);

const PERSISTED_CHECKS = {
  trounce: inputTrounceOn,
  gemTrial: inputGemTrial,
  gemQuest: inputGemQuest,
};

const PERSISTED_NUMBERS = { ...PERSISTED, ...PERSISTED_GEMS };

function saveInputs() {
  const state = { tab: activeTab, goal: selectGoal.value || goalSelection };
  for (const [key, input] of Object.entries(PERSISTED_NUMBERS)) {
    state[key] = input.value;
  }
  for (const [key, input] of Object.entries(PERSISTED_CHECKS)) {
    state[key] = input.checked;
  }
  setCookie(COOKIE_INPUTS, JSON.stringify(state));
}

function restoreInputs() {
  let saved;
  try {
    saved = JSON.parse(getCookie(COOKIE_INPUTS) || "{}");
  } catch (_) {
    return;
  }
  if (!saved || typeof saved !== "object") return;
  for (const [key, input] of Object.entries(PERSISTED_NUMBERS)) {
    if (typeof saved[key] === "string") input.value = saved[key];
  }
  for (const [key, input] of Object.entries(PERSISTED_CHECKS)) {
    if (typeof saved[key] === "boolean") input.checked = saved[key];
  }
  // Only remembered, not applied — showTab does that once the handles and
  // the panels are both ready to be told about it.
  // stack-reviewer-ignore: an unknown id is resolved by showTab, which
  // assigns the resolved value back to activeTab — so the panel shown and
  // the next saveInputs are both correct, and a stale id is rewritten on
  // the first edit rather than persisting. Validating here too would put
  // "what is a valid tab" in two places.
  if (typeof saved.tab === "string") activeTab = saved.tab;
  // Likewise only remembered: the picker's options don't exist until the
  // first calculate builds them. resolveGoal copes with anything stale.
  if (typeof saved.goal === "string") goalSelection = saved.goal;
}

// ---- tabs ------------------------------------------------------------

// One calculator at a time. Both charts size their own track in pixels,
// which measures as nothing inside a hidden panel — so a timeline is
// redrawn as its panel opens rather than while it's away.
const tabs = Array.from(document.querySelectorAll(".tab"));
const TIMELINE_TABS = ["tab-resin", "tab-companion"];
let activeTab = tabs[0].id;

function showTab(id, focus) {
  activeTab = tabs.some((tab) => tab.id === id) ? id : tabs[0].id;
  for (const tab of tabs) {
    const on = tab.id === activeTab;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !on;
    if (on && focus) tab.focus();
  }
  if (TIMELINE_TABS.includes(activeTab)) calculate();
}

// ---- view window -----------------------------------------------------

// 0 means "fit the whole span", the original behaviour. Anything else is
// a fixed number of days anchored `panDays` from today.
let viewDays = 0;
let panDays = 0;

// The window the charts actually draw. Panning is bounded by the data:
// back to where context copies start, forward to the end of the fitted
// span, so the arrows can never walk off into empty chart.
function viewWindow(fit, now) {
  if (!viewDays) return { ...fit, minPan: 0, maxPan: 0 };
  const base = startOfDay(now);
  const span = Math.round((fit.end - base) / DAY_MS);
  const minPan = -CONTEXT_WEEKS * 7;
  const maxPan = Math.max(0, span - viewDays);
  panDays = Math.min(maxPan, Math.max(minPan, panDays));
  const start = addDaysLocal(base, panDays);
  return { start, end: addDaysLocal(start, viewDays), minPan, maxPan };
}

function syncViewButtons(range) {
  for (const btn of viewOpts) {
    btn.setAttribute(
      "aria-pressed",
      String(Number(btn.dataset.days) === viewDays),
    );
  }
  for (const btn of viewNavs) {
    const back = Number(btn.dataset.step) < 0;
    btn.disabled =
      !viewDays || (back ? panDays <= range.minPan : panDays >= range.maxPan);
  }
}

// ---- gems ------------------------------------------------------------

function gemList(counts) {
  return GEM_TIERS_DESC.filter((tier) => counts[tier.key])
    .map((tier) => {
      const n = counts[tier.key];
      return `${fmtNum(n)} ${n === 1 ? tier.one : tier.many}`;
    })
    .join(" · ");
}

function renderGems(plan) {
  gemBadge.innerHTML = "";
  gemReadout.innerHTML = "";
  gemSteps.innerHTML = "";
  gemCostReadout.innerHTML = "";

  const badge = el("span", plan.complete ? "badge ready" : "badge farming");
  badge.textContent = plan.complete ? "Ready for release" : "Farming required";
  gemBadge.appendChild(badge);

  readoutRow(
    gemReadout,
    "One ascension needs",
    `${gemList(ASCENSION_COST)} · ${fmtNum(ASCENSION_SLIVERS)} Slivers of value`,
  );
  if (plan.bonus) {
    readoutRow(
      gemReadout,
      "Free on release",
      `−${fmtNum(plan.bonus)} Slivers of value`,
      "good",
    );
  }
  readoutRow(
    gemReadout,
    "You hold, on-element",
    `${fmtNum(plan.owned)} Slivers of value`,
  );
  readoutRow(
    gemReadout,
    "Shortfall",
    plan.deficit
      ? `${fmtNum(plan.deficit)} Slivers · ${gemList(asGems(plan.deficit))}`
      : "none — you're already there",
    plan.deficit ? undefined : "good",
  );
  readoutRow(
    gemReadout,
    "Convertible from other elements",
    `${fmtNum(plan.offElement)} Slivers of value`,
  );
  readoutRow(
    gemReadout,
    "Still to farm off the boss",
    plan.farmDeficit
      ? `${fmtNum(plan.farmDeficit)} Slivers · ~${fmtNum(plan.bossRuns)} runs`
      : "nothing",
    plan.farmDeficit ? "bad" : "good",
  );

  // The ladder only means anything while there's a gap to close.
  // stack-reviewer-ignore: step 0 is the bottom rung, not the top one —
  // benchSteps walks the tiers downward but unshifts, so the last tier it
  // visits (Slivers) ends up first. "Convert 271 Slivers → Craft 90
  // Fragments → …" is what this actually renders.
  for (const [i, step] of benchSteps(plan.deficit).entries()) {
    if (i) {
      const arrow = el("span", "step-arrow");
      arrow.textContent = "→";
      gemSteps.appendChild(arrow);
    }
    const node = el("span", "step");
    const name = step.total === 1 ? step.tier.one : step.tier.many;
    // The bottom rung is what you convert; every rung above it is a fuse.
    node.textContent = `${i ? "Craft" : "Convert"} ${fmtNum(step.total)} ${name}`;
    gemSteps.appendChild(node);
  }

  readoutRow(
    gemCostReadout,
    "Dust of Azoth to convert the gap",
    fmtNum(plan.dustRequired),
  );
  readoutRow(gemCostReadout, "Dust you're holding", fmtNum(plan.dust));
  readoutRow(
    gemCostReadout,
    "Dust to buy",
    plan.dustShort ? fmtNum(plan.dustShort) : "none",
    plan.dustShort ? "bad" : "good",
  );
  readoutRow(
    gemCostReadout,
    "Masterless Stardust that costs",
    plan.stardust
      ? `${fmtNum(plan.stardust)} · ${fmtNum(plan.packs)} × ${DUST_PER_PACK}-Dust pack`
      : "nothing",
    plan.stardust ? undefined : "good",
  );

  if (!plan.deficit) {
    gemVerdict.textContent = `Your on-element gems already cover the whole ascension${plan.bonus ? " once the free ones land" : ""} — nothing to convert, nothing to farm.`;
  } else if (plan.complete) {
    gemVerdict.textContent = `Other elements cover the last ${fmtNum(plan.deficit)} Slivers of value, so you can be ready the day they drop — ${
      plan.dustShort
        ? `but converting it wants ${fmtNum(plan.dustShort)} more Dust of Azoth than you're holding, or ${fmtNum(plan.stardust)} Stardust at Paimon's Bargains.`
        : `and you're holding enough Dust of Azoth to do it.`
    }`;
  } else {
    gemVerdict.textContent = `Even after converting everything off-element you're ${fmtNum(plan.farmDeficit)} Slivers of value short — about ${fmtNum(plan.bossRuns)} boss runs at 40 resin each. Start farming before the banner, not after.`;
  }
}

function calculateGems() {
  gemError.hidden = true;

  const pools = {};
  for (const [which, inputs] of Object.entries(gemPools)) {
    pools[which] = {};
    for (const tier of GEM_TIERS) {
      pools[which][tier.key] = readNumber(inputs[tier.key], 0);
    }
  }
  const dust = readNumber(inputGemDust, 0);

  const counts = [
    ...Object.values(pools.target),
    ...Object.values(pools.off),
    dust,
  ];
  // stack-reviewer-ignore: readNumber only defaults an EMPTY field to 0 —
  // it never clamps, so Number("-2") arrives as -2 and this fires. The
  // min="0" on the input is advisory; a typed minus sign still reaches us.
  if (counts.some((n) => !Number.isFinite(n) || n < 0)) {
    fail(gemError, "Gem and Dust counts must be 0 or more.");
    summary.gems = null;
    renderSummary();
    return;
  }

  const plan = gemPlan(pools.target, pools.off, dust, {
    trial: inputGemTrial.checked,
    quest: inputGemQuest.checked,
  });
  renderGems(plan);
  summary.gems = plan;
  renderSummary();
}

// ---- main ------------------------------------------------------------

function fail(el, message) {
  el.textContent = message;
  el.hidden = false;
}

function calculate() {
  errorEl.hidden = true;
  companionError.hidden = true;

  const now = new Date();
  const server = SERVERS[selectServer.value] ? selectServer.value : "asia";
  // Runs only mean anything while the trounce source is switched on.
  inputWeeklyRuns.disabled = !inputTrounceOn.checked;

  const current = readNumber(inputCurrent, 0);
  const condensed = readNumber(inputCurrentCondensed, 0);
  const daily = readNumber(inputDailySpend, DAILY_SPEND_DEFAULT);
  const runs = inputTrounceOn.checked
    ? readNumber(inputWeeklyRuns, WEEKLY_RUNS_DEFAULT)
    : 0;
  const companionCurrent = readNumber(inputCompanion, 0);
  const companionRate = readNumber(inputCompanionRate, COMPANION_RATE_DEFAULT);

  const bad = [
    [
      !Number.isFinite(current) || current < 0 || current > RESIN_CAP,
      `Current resin must be between 0 and ${RESIN_CAP}.`,
    ],
    [
      !Number.isFinite(condensed) || condensed < 0 || condensed > MAX_CONDENSED,
      `Condensed held must be between 0 and ${MAX_CONDENSED}.`,
    ],
    [!Number.isFinite(daily) || daily < 0, "Daily spend must be 0 or more."],
    [!Number.isFinite(runs) || runs < 0, "Weekly runs must be 0 or more."],
  ].find(([broken]) => broken);
  if (bad) fail(errorEl, bad[1]);

  const companionBad = [
    [
      !Number.isFinite(companionCurrent) ||
        companionCurrent < 0 ||
        companionCurrent > COMPANION_CAP,
      `Current must be between 0 and ${COMPANION_CAP}.`,
    ],
    [
      !Number.isFinite(companionRate) || companionRate < 0,
      "Rate must be 0 or more.",
    ],
  ].find(([broken]) => broken);
  if (companionBad) fail(companionError, companionBad[1]);

  // Each calculator stands alone: a bad value in one clears that one and
  // leaves the other drawing, since its error sits on a tab you may not
  // be looking at.
  const goal = updateGoal(server, now);
  const outlook = bad
    ? null
    : resinOutlook(
        { current, condensed, daily, trounceRuns: runs },
        now,
        goal.date,
      );
  const companion = companionBad
    ? null
    : companionPlan(companionCurrent, companionRate, now);

  // The range has to cover every marker line at least once, plus whatever
  // the bars need — but a bar that fills at a crawl would otherwise stretch
  // the axis until nothing else on it is legible, so it gets clipped. The
  // goal is the exception: the chart is measured against it, so it always
  // stays in view.
  let end = addDaysLocal(now, MIN_HORIZON_DAYS);
  if (goal.date > end) end = goal.date;
  for (const occ of nextOccurrences(server, now)) {
    if (occ.date > end) end = occ.date;
  }
  for (const at of outlook ? [outlook.plan.fullAt, outlook.plan.emptyAt] : []) {
    if (at && at > end) end = at;
  }
  if (companion && companion.at && companion.at > end) end = companion.at;
  const ceiling = addDaysLocal(now, MAX_HORIZON_DAYS);
  if (end > ceiling) end = goal.date > ceiling ? goal.date : ceiling;

  const fit = {
    start: addDaysLocal(startOfDay(now), -PAD_DAYS_BEFORE),
    end: addDaysLocal(startOfDay(end), PAD_DAYS_AFTER),
  };
  // The fitted end stays the basis for every calculation; the window only
  // decides what you can see of it.
  const range = viewWindow(fit, now);
  syncViewButtons(range);
  const events = [
    ...eventOccurrences("banner", server, range.start, range.end),
    ...eventOccurrences("stygian", server, range.start, range.end),
  ].map((event) =>
    goal.banner &&
    event.key === "banner" &&
    bannerGoalKey(event) === bannerGoalKey(goal.banner)
      ? { ...event, goal: true }
      : event,
  );
  if (goal.custom) {
    events.push({ key: "goal", name: "Goal", date: goal.date, goal: true });
  }
  events.sort((a, b) => a.date - b.date);

  const state = {
    now,
    server,
    current,
    range,
    dataEnd: fit.end,
    events,
    outlook,
    companion,
    goal,
  };
  let transient = null;
  if (outlook) transient = renderResinChart(state);
  else clearOutputs(resinTl, resinReadout, resinVerdict, resinLegend);
  if (companion) renderCompanionChart(state);
  else clearOutputs(companionTl, companionReadout, companionVerdict);

  summary.goal = goal;
  summary.now = now;
  summary.resin = outlook && {
    held: outlook.plan.atGoal,
    transient: transient * TRANSIENT_RESIN,
    wasted: outlook.plan.wasted,
    extraSpend: outlook.extraSpend,
  };
  summary.companion = companion && {
    atGoal: companionAt(companionCurrent, companionRate, now, goal.date),
    fullAt: companion.already ? now : companion.at,
  };
  renderSummary();
}

// A stale chart beside an error would read as the answer for the bad
// value, so an invalid calculator shows nothing but its error.
function clearOutputs(...nodes) {
  for (const node of nodes) node.innerHTML = "";
}

// ---- goal ------------------------------------------------------------

function localYmd(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The picker lists the next few banners by date, so it's rebuilt as they
// pass or the server changes — but only when the list actually differs,
// since rebuilding a <select> closes it under the user's pointer.
function syncGoalOptions(server, now) {
  const options = [
    ["next", `Next banner (${fmtDayOfBanner(nextBanner(server, now))})`],
    ...upcomingBanners(server, now).map((b) => [
      bannerGoalKey(b),
      fmtDayOfBanner(b),
    ]),
    ["date", "A date of my own…"],
  ];
  const signature = options.map(([value, label]) => value + label).join("|");
  if (selectGoal.dataset.signature !== signature) {
    const keep = selectGoal.value || goalSelection;
    selectGoal.innerHTML = "";
    for (const [value, label] of options) {
      const option = el("option");
      option.value = value;
      option.textContent = label;
      selectGoal.appendChild(option);
    }
    selectGoal.dataset.signature = signature;
    selectGoal.value = keep;
  }
  if (!selectGoal.value) selectGoal.value = "next";
  inputGoalDate.min = localYmd(addDaysLocal(now, 1));
  inputGoalDate.max = localYmd(addDaysLocal(now, GOAL_DATE_MAX_DAYS));
}

function fmtDayOfBanner(banner) {
  return `${banner.name} · ${fmtDate(banner.date)}`;
}

function goalHintText(goal, custom) {
  if (goal.fallback === "past") {
    return custom
      ? "That date has already passed, so this is measured against the next banner."
      : "That banner has already started, so this is measured against the next one.";
  }
  if (goal.fallback === "too-far") {
    return "That date is more than a year away, so this is measured against the next banner.";
  }
  if (goal.fallback === "no-date") {
    return "Pick a date — until then this is measured against the next banner.";
  }
  return goal.custom
    ? `Measured to the daily reset on ${fmtDateTime(goal.date)}.`
    : "";
}

function updateGoal(server, now) {
  syncGoalOptions(server, now);
  const custom = selectGoal.value === "date";
  goalDateField.hidden = !custom;
  const choice = custom ? `date:${inputGoalDate.value}` : selectGoal.value;
  const goal = resolveGoal(choice, server, now);
  goalHint.textContent = goalHintText(goal, custom);
  goalHint.hidden = !goalHint.textContent;
  return goal;
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---- summary ---------------------------------------------------------

// The answer from each calculator, side by side above the tabs, so where
// you'll stand at the goal shows whichever tab is open. Each calculator
// fills in its part; a tile opens the tab it summarises.
const summaryHost = document.getElementById("summary");
const summary = {
  goal: null,
  now: null,
  resin: null,
  companion: null,
  gems: null,
};

function summaryTile(tab, label, value, note, tone) {
  const tile = el(tab ? "button" : "div", tone ? `sum-tile ${tone}` : "sum-tile");
  if (tab) {
    tile.type = "button";
    tile.addEventListener("click", () => {
      showTab(tab);
      saveInputs();
    });
  }
  const k = el("span", "sum-label");
  k.textContent = label;
  const v = el("span", "sum-value");
  v.textContent = value;
  const n = el("span", "sum-note");
  n.textContent = note;
  tile.append(k, v, n);
  summaryHost.appendChild(tile);
}

function renderSummary() {
  const { goal, now, resin, companion, gems } = summary;
  if (!goal) return;
  summaryHost.innerHTML = "";

  summaryTile(
    null,
    "Saving for",
    capitalize(goal.name),
    `${fmtDate(goal.date)} · in ${formatGap(goal.date - now)}`,
  );

  if (resin) {
    summaryTile(
      "tab-resin",
      "Resin to spend",
      fmtNum(resin.held + resin.transient),
      resin.wasted
        ? `${fmtNum(resin.wasted)} wasted first — spend ${fmtNum(Math.ceil(resin.extraSpend))}/day more`
        : "nothing wasted",
      resin.wasted ? "bad" : "good",
    );
  } else {
    summaryTile("tab-resin", "Resin to spend", "—", "check your inputs", "bad");
  }

  if (companion) {
    const full = companion.atGoal >= COMPANION_CAP;
    const early = full && companion.fullAt < goal.date;
    summaryTile(
      "tab-companion",
      "Companionship EXP",
      `${fmtNum(companion.atGoal)} / ${COMPANION_CAP}`,
      early
        ? `full ${formatGap(goal.date - companion.fullAt)} early — overflowing`
        : full
          ? "full"
          : `${fmtNum(COMPANION_CAP - companion.atGoal)} short`,
      early ? "bad" : full ? "good" : undefined,
    );
  } else {
    summaryTile("tab-companion", "Companionship EXP", "—", "check your inputs", "bad");
  }

  if (gems) {
    summaryTile(
      "tab-gems",
      "Ascension gems",
      gems.complete ? "Ready" : `${fmtNum(gems.farmDeficit)} Slivers short`,
      gems.complete
        ? gems.dustShort
          ? `buy ${fmtNum(gems.dustShort)} Dust of Azoth to convert`
          : "nothing to farm"
        : `~${fmtNum(gems.bossRuns)} boss runs`,
      gems.complete ? "good" : "bad",
    );
  } else {
    summaryTile("tab-gems", "Ascension gems", "—", "check your inputs", "bad");
  }
}

try {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (tz) tzHint.textContent = `Browser timezone: ${tz}`;
} catch (_) {
  /* ignore */
}

const savedServer = getCookie(COOKIE_SERVER);
selectServer.value = SERVERS[savedServer] ? savedServer : detectClosestServer();
restoreInputs();
showTab(activeTab);

// Arrow keys move along the strip, the way a tablist is expected to.
for (const [i, tab] of tabs.entries()) {
  tab.addEventListener("click", () => {
    showTab(tab.id);
    saveInputs();
  });
  tab.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const jump = { Home: 0, End: tabs.length - 1 }[event.key];
    const next =
      step !== undefined
        ? tabs[(i + step + tabs.length) % tabs.length]
        : jump !== undefined
          ? tabs[jump]
          : null;
    if (!next) return;
    event.preventDefault();
    showTab(next.id, true);
    saveInputs();
  });
}

selectServer.addEventListener("change", () => {
  setCookie(COOKIE_SERVER, selectServer.value);
  calculate();
});

selectGoal.addEventListener("change", () => {
  goalSelection = selectGoal.value;
  saveInputs();
  calculate();
});

// The gem cards don't sit on the timeline, so their inputs redraw only
// themselves — and the clock ticking doesn't move them at all.
for (const [inputs, redraw] of [
  [[...Object.values(PERSISTED), inputTrounceOn], calculate],
  [
    [...Object.values(PERSISTED_GEMS), inputGemTrial, inputGemQuest],
    calculateGems,
  ],
]) {
  for (const input of inputs) {
    if (input.type === "number") {
      input.addEventListener("focus", () => input.select());
    }
    input.addEventListener("input", () => {
      saveInputs();
      redraw();
    });
  }
}

for (const btn of viewOpts) {
  btn.addEventListener("click", () => {
    viewDays = Number(btn.dataset.days);
    // A new zoom level starts at today rather than wherever the last one
    // had been scrolled to.
    panDays = 0;
    calculate();
  });
}

for (const btn of viewNavs) {
  btn.addEventListener("click", () => {
    panDays += Number(btn.dataset.step) * PAN_STEP_DAYS;
    calculate();
  });
}

// Percentages are relative to the card, so a resize changes where every
// pill lands — and the whole chart is cheap enough to simply redraw.
let resizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(calculate, 120);
});

// Keep the page live: "now" moves, and so does everything measured from it.
// Nothing on the gems tab moves with the clock, and a chart drawn while
// its panel is hidden would measure itself at nothing, so the tick only
// fires for a timeline you can see.
setInterval(() => {
  if (TIMELINE_TABS.includes(activeTab)) calculate();
}, 60000);

calculate();
calculateGems();
