let c8PDF = {
  x: [],
  y: [],
  dist: null,
  params: {}
};

let data = [];
let fitted = null;

const $ = id => document.getElementById(id);

const fmt = n =>
  Number.isFinite(n) ? Number(n).toFixed(6) : "Invalid";

const mean = arr =>
  arr.reduce((a, b) => a + b, 0) / arr.length;

const sd = arr => {
  const m = mean(arr);
  return Math.sqrt(
    arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length
  );
};

const min = arr => Math.min(...arr);
const max = arr => Math.max(...arr);

document.addEventListener("DOMContentLoaded", () => {

  document.querySelectorAll(".tab").forEach(button => {
    button.addEventListener("click", () => {

      document.querySelectorAll(".tab").forEach(b =>
        b.classList.remove("active")
      );

      document.querySelectorAll(".page").forEach(p =>
        p.classList.remove("active")
      );

      button.classList.add("active");
      $(button.dataset.target).classList.add("active");

      setTimeout(() => {
        ["pdfPlot", "histPlot", "fitPlot"].forEach(id => {
          try {
            Plotly.Plots.resize(id);
          } catch (e) {}
        });
      }, 80);
    });
  });

  $("c8Dist").addEventListener("change", () => {
    renderC8Params();
    updateC8();
  });

  $("probType").addEventListener("change", () => {
    renderProbParams();
    updateC8();
  });

  $("calcProb").addEventListener("click", updateC8);

  $("loadCSV").addEventListener("click", loadCSV);
  $("loadManual").addEventListener("click", loadManual);

  $("fitBtn").addEventListener("click", fitSelected);
  $("fitAllBtn").addEventListener("click", fitAll);
  $("fitProbBtn").addEventListener("click", calcFitProb);

  renderC8Params();
  renderProbParams();
  updateC8();
});

function field(id, value) {
  return `
    <label>
      ${id}
      <input type="number" id="${id}" value="${value}" step="any">
    </label>
  `;
}

function renderC8Params() {
  const d = $("c8Dist").value;

  if (d === "uniform") {
    $("c8Params").innerHTML =
      field("a", 0) +
      field("b", 10);
  }

  if (d === "triangular") {
    $("c8Params").innerHTML =
      field("a", 0) +
      field("b", 10) +
      field("mode", 5);
  }

  if (d === "linear_inc" || d === "linear_dec") {
    $("c8Params").innerHTML =
      field("a", 0) +
      field("b", 10);
  }

  if (d === "normal") {
    $("c8Params").innerHTML =
      field("mu", 50) +
      field("sigma", 10);
  }

  if (d === "piecewise") {
    $("c8Params").innerHTML = `
      <label>
        Intervals and densities
        <textarea id="pieces">0,2,0.20
2,5,0.10
5,10,0.05</textarea>
      </label>

      <p class="hint">
        Format per line: lower, upper, density.
        The tool normalizes area to 1 when needed.
      </p>
    `;
  }

  $("c8Params")
    .querySelectorAll("input, textarea")
    .forEach(el => el.addEventListener("input", updateC8));
}

function renderProbParams() {
  if ($("probType").value === "between") {
    $("probParams").innerHTML =
      field("probLower", 2) +
      field("probUpper", 7);
  } else {
    $("probParams").innerHTML =
      field("probX", 5);
  }

  $("probParams")
    .querySelectorAll("input")
    .forEach(el => el.addEventListener("input", updateC8));
}

function normalPDF(x, mu, sigma) {
  return Math.exp(-0.5 * ((x - mu) / sigma) ** 2) /
    (sigma * Math.sqrt(2 * Math.PI));
}

function uniformPDF(x, a, b) {
  return x >= a && x <= b ? 1 / (b - a) : 0;
}

function triangularPDF(x, a, b, c) {
  if (x < a || x > b) return 0;

  if (Math.abs(x - c) < 1e-12) {
    return 2 / (b - a);
  }

  if (x < c) {
    return 2 * (x - a) / ((b - a) * (c - a));
  }

  return 2 * (b - x) / ((b - a) * (b - c));
}

function linearPDF(x, a, b, type) {
  if (x < a || x > b) return 0;

  if (type === "inc") {
    return 2 * (x - a) / ((b - a) ** 2);
  }

  return 2 * (b - x) / ((b - a) ** 2);
}

function interp(x, y, v) {
  if (v <= x[0]) return y[0];
  if (v >= x[x.length - 1]) return y[y.length - 1];

  let lo = 0;
  let hi = x.length - 1;

  while (hi - lo > 1) {
    let mid = (lo + hi) >> 1;

    if (x[mid] > v) {
      hi = mid;
    } else {
      lo = mid;
    }
  }

  const t = (v - x[lo]) / (x[hi] - x[lo]);

  return y[lo] + t * (y[hi] - y[lo]);
}

function trapz(x, y, lo = -Infinity, hi = Infinity) {
  let area = 0;

  for (let i = 1; i < x.length; i++) {
    const a = x[i - 1];
    const b = x[i];

    if (b < lo || a > hi) continue;

    const L = Math.max(a, lo);
    const R = Math.min(b, hi);

    if (R <= L) continue;

    area += (R - L) *
      (interp(x, y, L) + interp(x, y, R)) / 2;
  }

  return Math.max(0, area);
}

function readC8() {
  const d = $("c8Dist").value;
  const p = {};

  $("c8Warning").textContent = "";

  const val = id => parseFloat($(id).value);

  if (
    d === "uniform" ||
    d === "triangular" ||
    d === "linear_inc" ||
    d === "linear_dec"
  ) {
    p.a = val("a");
    p.b = val("b");

    if (!(p.a < p.b)) {
      throw Error("a must be smaller than b.");
    }
  }

  if (d === "triangular") {
    p.mode = val("mode");

    if (!(p.mode > p.a && p.mode < p.b)) {
      throw Error("mode must be between a and b.");
    }
  }

  if (d === "normal") {
    p.mu = val("mu");
    p.sigma = val("sigma");

    if (!(p.sigma > 0)) {
      throw Error("sigma must be positive.");
    }
  }

  if (d === "piecewise") {
    p.pieces = $("pieces").value
      .split(/\n+/)
      .map(line => line.split(",").map(Number))
      .filter(row => row.length === 3 && row.every(Number.isFinite))
      .map(row => ({
        l: row[0],
        u: row[1],
        d: row[2]
      }));

    if (
      !p.pieces.length ||
      p.pieces.some(q => !(q.l < q.u) || q.d < 0)
    ) {
      throw Error(
        "Piecewise rows must be lower, upper, non-negative density."
      );
    }

    let area = p.pieces.reduce(
      (s, q) => s + (q.u - q.l) * q.d,
      0
    );

    if (!(area > 0)) {
      throw Error("Piecewise area must be positive.");
    }

    if (Math.abs(area - 1) > 0.001) {
      $("c8Warning").textContent =
        `Piecewise area was ${area.toFixed(4)}. Densities were normalized.`;

      p.pieces = p.pieces.map(q => ({
        ...q,
        d: q.d / area
      }));
    }
  }

  return { d, p };
}

function generatePDF(d, p, n = 900) {
  let lo;
  let hi;
  let pdf;

  if (d === "uniform") {
    lo = p.a - 0.15 * (p.b - p.a);
    hi = p.b + 0.15 * (p.b - p.a);
    pdf = x => uniformPDF(x, p.a, p.b);
  }

  if (d === "triangular") {
    lo = p.a;
    hi = p.b;
    pdf = x => triangularPDF(x, p.a, p.b, p.mode);
  }

  if (d === "linear_inc") {
    lo = p.a;
    hi = p.b;
    pdf = x => linearPDF(x, p.a, p.b, "inc");
  }

  if (d === "linear_dec") {
    lo = p.a;
    hi = p.b;
    pdf = x => linearPDF(x, p.a, p.b, "dec");
  }

  if (d === "normal") {
    lo = p.mu - 4 * p.sigma;
    hi = p.mu + 4 * p.sigma;
    pdf = x => normalPDF(x, p.mu, p.sigma);
  }

  if (d === "piecewise") {
    lo = Math.min(...p.pieces.map(q => q.l));
    hi = Math.max(...p.pieces.map(q => q.u));

    pdf = x => {
      const q = p.pieces.find(r => x >= r.l && x <= r.u);
      return q ? q.d : 0;
    };
  }

  const x = [];
  const y = [];

  for (let i = 0; i <= n; i++) {
    const v = lo + (hi - lo) * i / n;
    x.push(v);
    y.push(pdf(v));
  }

  return { x, y };
}

function getProbRange(x) {
  const t = $("probType").value;

  if (t === "below") {
    return {
      lo: x[0],
      hi: parseFloat($("probX").value)
    };
  }

  if (t === "above") {
    return {
      lo: parseFloat($("probX").value),
      hi: x[x.length - 1]
    };
  }

  return {
    lo: parseFloat($("probLower").value),
    hi: parseFloat($("probUpper").value)
  };
}

function updateC8() {
  try {
    const { d, p } = readC8();

    c8PDF = {
      ...generatePDF(d, p),
      dist: d,
      params: p
    };

    const range = getProbRange(c8PDF.x);

    const probability =
      trapz(c8PDF.x, c8PDF.y, range.lo, range.hi);

    $("probResult").innerHTML =
      `<b>Probability:</b> ${fmt(probability)}`;

    drawPDF(range, probability);

  } catch (e) {
    $("probResult").innerHTML =
      `<span class="bad">Error: ${e.message}</span>`;
  }
}

function drawPDF(range, probability) {
  const sx = [];
  const sy = [];

  c8PDF.x.forEach((v, i) => {
    if (v >= range.lo && v <= range.hi) {
      sx.push(v);
      sy.push(c8PDF.y[i]);
    }
  });

  Plotly.newPlot(
    "pdfPlot",
    [
      {
        x: c8PDF.x,
        y: c8PDF.y,
        type: "scatter",
        mode: "lines",
        name: "PDF",
        line: { width: 3 }
      },
      {
        x: sx,
        y: sy,
        type: "scatter",
        mode: "lines",
        fill: "tozeroy",
        name: "Shaded probability",
        line: { width: 0 }
      }
    ],
    {
      title: `${c8PDF.dist} PDF, shaded area = ${fmt(probability)}`,
      xaxis: { title: "x" },
      yaxis: { title: "density" },
      margin: { t: 55 }
    },
    {
      responsive: true
    }
  );
}

function parseNumbers(text) {
  return text
    .split(/[\s,;]+/)
    .map(Number)
    .filter(Number.isFinite);
}

function loadManual() {
  data = parseNumbers($("manualData").value);
  afterData();
}

function loadCSV() {
  const file = $("csvInput").files[0];

  if (!file) {
    $("dataStatus").textContent = "Select a CSV file first.";
    return;
  }

  Papa.parse(file, {
    complete: results => {
      data = results.data
        .flat()
        .map(Number)
        .filter(Number.isFinite);

      afterData();
    }
  });
}

function afterData() {
  if (data.length < 3) {
    $("dataStatus").textContent =
      "Need at least 3 numerical values.";
    return;
  }

  const m = mean(data);
  const s = sd(data);

  $("dataStatus").innerHTML =
    `n = ${data.length}<br>
     min = ${fmt(min(data))}<br>
     max = ${fmt(max(data))}<br>
     mean = ${fmt(m)}<br>
     sd = ${fmt(s)}`;

  drawHistogram();

  fitted = null;
  $("fitParams").textContent = "No model fitted.";
}

function binsFor(arr) {
  return Math.max(6, Math.ceil(Math.sqrt(arr.length)));
}

function histogramStats(arr, bins = binsFor(arr)) {
  const a = min(arr);
  const b = max(arr);
  const w = (b - a) / bins || 1;

  const counts = Array(bins).fill(0);

  arr.forEach(v => {
    let k = Math.floor((v - a) / w);

    if (k >= bins) k = bins - 1;
    if (k < 0) k = 0;

    counts[k]++;
  });

  const centers = counts.map((_, i) =>
    a + w * (i + 0.5)
  );

  const densities = counts.map(c =>
    c / (arr.length * w)
  );

  return {
    a,
    b,
    w,
    counts,
    centers,
    densities,
    bins
  };
}

function drawHistogram() {
  Plotly.newPlot(
    "histPlot",
    [
      {
        x: data,
        type: "histogram",
        histnorm: "probability density",
        name: "Data histogram"
      }
    ],
    {
      title: "Empirical Histogram",
      xaxis: { title: "x" },
      yaxis: { title: "density" }
    },
    {
      responsive: true
    }
  );
}

function fitModel(type) {
  const h = histogramStats(data);

  const a = h.a;
  const b = h.b;
  const m = mean(data);
  const s = sd(data) || 1;

  let params = {};
  let pdf;
  let lo = a;
  let hi = b;

  if (type === "uniform") {
    params = { a, b };
    pdf = x => uniformPDF(x, a, b);
  }

  if (type === "normal") {
    params = {
      mu: m,
      sigma: s
    };

    lo = m - 4 * s;
    hi = m + 4 * s;

    pdf = x => normalPDF(x, m, s);
  }

  if (type === "triangular") {
    const idx =
      h.counts.indexOf(Math.max(...h.counts));

    const mode = h.centers[idx];

    params = {
      a,
      b,
      mode
    };

    pdf = x => triangularPDF(x, a, b, mode);
  }

  if (type === "linear") {
    const centerMean = mean(h.centers);
    const densityMean = mean(h.densities);

    const corr = h.centers.reduce(
      (sum, center, i) =>
        sum +
        (center - centerMean) *
        (h.densities[i] - densityMean),
      0
    );

    const direction =
      corr >= 0 ? "increasing" : "decreasing";

    params = {
      a,
      b,
      direction
    };

    pdf = x =>
      linearPDF(
        x,
        a,
        b,
        direction === "increasing" ? "inc" : "dec"
      );
  }

  if (type === "piecewise") {
    const pieces = h.counts.map((count, i) => ({
      l: a + i * h.w,
      u: a + (i + 1) * h.w,
      d: count / (data.length * h.w)
    }));

    params = {
      pieces,
      bins: h.bins
    };

    pdf = x => {
      const p = pieces.find(q => x >= q.l && x <= q.u);
      return p ? p.d : 0;
    };
  }

  const x = [];
  const y = [];

  for (let i = 0; i <= 900; i++) {
    const v = lo + (hi - lo) * i / 900;

    x.push(v);
    y.push(pdf(v));
  }

  return {
    type,
    params,
    x,
    y
  };
}

function fitSelected() {
  if (data.length < 3) {
    $("fitParams").textContent = "Load data first.";
    return;
  }

  fitted = fitModel($("fitDist").value);

  showFit(fitted);
}

function paramHTML(fit) {
  if (fit.type === "piecewise") {
    return `Piecewise bins: ${fit.params.bins}`;
  }

  return Object.entries(fit.params)
    .map(([key, value]) =>
      `${key}: ${typeof value === "number" ? fmt(value) : value}`
    )
    .join("<br>");
}

function interpret(fit) {
  const m = mean(data);
  const sorted = [...data].sort((a, b) => a - b);
  const median = sorted[Math.floor(data.length / 2)];
  const s = sd(data) || 1;

  const skewMeasure =
    Math.abs(m - median) / s;

  if (fit.type === "normal") {
    if (skewMeasure < 0.25) {
      return "The normal model appears reasonable because the mean and median are close, suggesting approximate symmetry.";
    }

    return "The normal model may be weak because the mean and median differ, suggesting skewness.";
  }

  if (fit.type === "uniform") {
    return "The uniform model is appropriate only if the histogram has roughly similar density across the full range.";
  }

  if (fit.type === "triangular") {
    return "The triangular model is useful when the data has one dominant peak and bounded support.";
  }

  if (fit.type === "linear") {
    return "The linear model represents a simple increasing or decreasing density trend across the data range.";
  }

  return "The piecewise model is flexible because it follows the empirical histogram by estimating density in intervals.";
}

function showFit(fit) {
  $("fitParams").innerHTML = paramHTML(fit);

  Plotly.newPlot(
    "fitPlot",
    [
      {
        x: data,
        type: "histogram",
        histnorm: "probability density",
        name: "Histogram"
      },
      {
        x: fit.x,
        y: fit.y,
        type: "scatter",
        mode: "lines",
        name: `${fit.type} fitted PDF`,
        line: { width: 3 }
      }
    ],
    {
      title: `Histogram + ${fit.type} fitted PDF`,
      xaxis: { title: "x" },
      yaxis: { title: "density" }
    },
    {
      responsive: true
    }
  );

  $("interpretation").innerHTML = interpret(fit);
}

function fitAll() {
  if (data.length < 3) {
    $("allFits").textContent = "Load data first.";
    return;
  }

  const rows = [
    "uniform",
    "triangular",
    "linear",
    "piecewise",
    "normal"
  ].map(type => fitModel(type));

  $("allFits").innerHTML = `
    <table class="table">
      <tr>
        <th>Model</th>
        <th>Estimated parameters</th>
        <th>Interpretation</th>
      </tr>

      ${rows.map(fit => `
        <tr>
          <td>${fit.type}</td>
          <td>${paramHTML(fit)}</td>
          <td>${interpret(fit)}</td>
        </tr>
      `).join("")}
    </table>
  `;

  fitted = rows[4];

  showFit(fitted);
}

function calcFitProb() {
  if (!fitted) {
    $("fitProbResult").textContent =
      "Fit a model first.";
    return;
  }

  const lo = parseFloat($("fitLower").value);
  const hi = parseFloat($("fitUpper").value);

  if (!(lo < hi)) {
    $("fitProbResult").textContent =
      "Lower bound must be smaller than upper bound.";
    return;
  }

  const probability =
    trapz(fitted.x, fitted.y, lo, hi);

  $("fitProbResult").innerHTML =
    `P(${lo} < X < ${hi}) = <b>${fmt(probability)}</b>`;
}