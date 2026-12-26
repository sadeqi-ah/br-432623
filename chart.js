const {
  createChart, createSeriesMarkers, CandlestickSeries, LineSeries, LineType, CrosshairMode,
} = LightweightCharts;

const box = document.getElementById("chart");
const why = document.getElementById("why");

// Resolve a CSS variable to a plain color, light or dark as the page is now.
function color(name) {
  const probe = document.createElement("span");
  probe.style.color = `var(--${name})`;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

// Times hold Tehran's wall clock marked as UTC, so they are formatted as UTC.
const locale = "fa-IR-u-ca-persian-nu-latn";
const day = new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "short" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
const date = (t) => new Date(t * 1000);

// Fills the area between the two spans, green while A is above B.
class Cloud {
  points = [];
  attached({ chart, series, requestUpdate }) {
    Object.assign(this, { chart, series, requestUpdate });
  }
  set(points) {
    this.points = points;
    this.requestUpdate();
  }
  paneViews() {
    return [{ zOrder: () => "bottom", renderer: () => ({ draw: (target) => this.draw(target) }) }];
  }
  draw(target) {
    const scale = this.chart.timeScale();
    const points = this.points.map((p) => ({
      x: scale.timeToCoordinate(p.time),
      a: this.series.priceToCoordinate(p.a),
      b: this.series.priceToCoordinate(p.b),
      lead: p.a - p.b,
    }));
    target.useMediaCoordinateSpace(({ context }) => {
      for (let i = 1; i < points.length; i++) {
        const p = points[i - 1], q = points[i];
        if (p.x === null || q.x === null || p.a === null || q.a === null) continue;
        if (p.lead * q.lead < 0) {
          // The spans cross in between: two triangles meeting at the crossing.
          const k = p.lead / (p.lead - q.lead);
          const x = p.x + (q.x - p.x) * k, y = p.a + (q.a - p.a) * k;
          fill(context, p.lead, [p.x, p.a], [x, y], [p.x, p.b]);
          fill(context, q.lead, [q.x, q.a], [x, y], [q.x, q.b]);
        } else {
          fill(context, p.lead || q.lead, [p.x, p.a], [q.x, q.a], [q.x, q.b], [p.x, p.b]);
        }
      }
    });
  }
}

function fill(context, lead, ...corners) {
  context.fillStyle = lead > 0 ? palette.green : palette.red;
  context.globalAlpha = 0.18;
  context.beginPath();
  for (const [x, y] of corners) context.lineTo(x, y);
  context.fill();
  context.globalAlpha = 1;
}

let palette = {};
const chart = createChart(box, {
  autoSize: true,
  // The page itself credits TradingView; the logo would need inline styles.
  layout: { attributionLogo: false, fontFamily: getComputedStyle(document.body).fontFamily },
  crosshair: { mode: CrosshairMode.Normal },
  localization: {
    priceFormatter: (p) => Math.round(p).toLocaleString("en-US"),
    timeFormatter: (t) => `${day.format(date(t))}  ${clock.format(date(t))}`,
  },
  timeScale: {
    timeVisible: true,
    // Types 0 to 2 are year, month and day marks; the rest are times.
    tickMarkFormatter: (t, type) => (type <= 2 ? day : clock).format(date(t)),
  },
});
const quiet = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
const spanA = chart.addSeries(LineSeries, { ...quiet, lineWidth: 1 });
const spanB = chart.addSeries(LineSeries, { ...quiet, lineWidth: 1 });
const level = chart.addSeries(LineSeries, { ...quiet, lineWidth: 2, lineType: LineType.WithSteps });
const candles = chart.addSeries(CandlestickSeries, { borderVisible: false, priceLineVisible: false });
const cloud = new Cloud();
candles.attachPrimitive(cloud);
const markers = createSeriesMarkers(candles, []);
let latest = null;

const MARKS = {
  breakout: { shape: "arrowUp", color: "muted" },
  confirmed: { shape: "circle", color: "muted" },
  signal: { shape: "arrowUp", color: "green", text: "سیگنال خرید", size: 2 },
};

function paint() {
  palette = Object.fromEntries(
    ["green", "red", "muted", "line", "level"].map((name) => [name, color(name)]),
  );
  const { green, red, muted, line } = palette;
  chart.applyOptions({
    layout: { background: { color: "transparent" }, textColor: muted },
    grid: { vertLines: { visible: false }, horzLines: { color: line } },
    rightPriceScale: { borderColor: line },
    timeScale: { borderColor: line },
  });
  candles.applyOptions({ upColor: green, downColor: red, wickUpColor: green, wickDownColor: red });
  spanA.applyOptions({ color: green });
  spanB.applyOptions({ color: red });
  level.applyOptions({ color: palette.level });
  if (latest) {
    markers.setMarkers(latest.marks.map(({ time, kind }) => ({
      ...MARKS[kind], time, position: "belowBar", color: palette[MARKS[kind].color],
    })));
  }
}

function show(data) {
  const first = latest === null;
  latest = data;
  candles.setData(data.candles);
  spanA.setData(data.cloud.map((p) => ({ time: p.time, value: p.a })));
  spanB.setData(data.cloud.map((p) => ({ time: p.time, value: p.b })));
  level.setData(data.levels);
  cloud.set(data.cloud);
  paint();
  if (first) {
    // The last two sessions and the cloud ahead; the rest is a scroll away.
    const n = data.candles.length;
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 84), to: n + 26 });
  }
}

async function load() {
  let seconds = 15;
  try {
    const r = await fetch(box.dataset.src);
    const data = await r.json();
    document.getElementById("offline").hidden = true;
    if (r.ok) {
      const text = JSON.stringify(data);
      if (text !== load.last) {
        show(data);
        why.innerHTML = data.panel;
        load.last = text;
      }
      seconds = data.refresh;
    } else if (!latest) {
      why.textContent = data.error;
    }
  } catch (e) {
    console.error(e);
    document.getElementById("offline").hidden = false;
  }
  if (seconds) setTimeout(load, seconds * 1000);
}

matchMedia("(prefers-color-scheme: dark)").addEventListener("change", paint);
// The development page has no source: it calls show() itself.
if (box.dataset.src) load();
