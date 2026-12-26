// Replays saved market days. The chart itself comes from chart.js, which is
// the one the real app uses; its show() and chart are called here.
(() => {
  const $ = (id) => document.getElementById(id);
  const SHIFT = 25; // how many candles the cloud runs ahead of the price
  const SPEEDS = [1, 2, 4];
  const PLAY = "M7 4.5v15l12.5-7.5z", PAUSE = "M6 4.5h4.5v15H6zM13.5 4.5H18v15h-4.5z";
  const wide = matchMedia("(min-width: 56rem)");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  const fa = (text) => String(text).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
  const money = (n) => Math.round(n).toLocaleString("fa-IR");
  const percent = (n) => Math.abs(n).toLocaleString("fa-IR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const longDay = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  const dayName = (n) => {
    const parts = longDay.formatToParts(Date.UTC(Math.floor(n / 1e4), (Math.floor(n / 100) % 100) - 1, n % 100));
    const get = (type) => parts.find((p) => p.type === type).value;
    return `${get("weekday")} ${get("day")} ${get("month")}`;
  };
  // Step 1 is the first closed candle, at 09:05.
  const timeOf = (step) => {
    const m = 9 * 60 + step * 5;
    return fa(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  };

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }
  function svg(tag, attributes) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
    return node;
  }

  let data = null; // the open day
  let step = 1;
  let selected = null; // code of the stock on the chart
  let timer = null;
  let speed = SPEEDS[0];
  let opening = 0; // counts opened days, so a slow answer never replaces a newer one
  const rows = new Map(); // stock code -> its element in the list

  // ---- What was known at a step ----

  function visible(stock, at) {
    const { candles, cloud, levels, marks } = stock.chart;
    const n = stock.before + at, last = candles[n - 1].time;
    const known = (p) => p.time <= last;
    return {
      candles: candles.slice(0, n),
      levels: levels.filter(known),
      marks: marks.filter(known),
      cloud: [...cloud.filter(known), ...cloud.filter((p) => !known(p)).slice(0, SHIFT)],
    };
  }
  const priceOf = (stock) => stock.chart.candles[stock.before + step - 1].close;
  const stateOf = (stock) => stock.steps[step - 1];
  const arrivals = (at) => data.stocks.flatMap((stock) =>
    stock.signals.filter((s) => s.step === at).map((s) => ({ ...s, code: stock.code, name: stock.name })));
  const signalSteps = () => [...new Set(data.stocks.flatMap((s) => s.signals.map((x) => x.step)))].sort((a, b) => a - b);

  // ---- List ----

  function spark(stock) {
    const W = 104, H = 40, pad = 4;
    const closes = stock.chart.candles.slice(stock.before, stock.before + step).map((c) => c.close);
    const { high } = stateOf(stock);
    const low = Math.min(high, ...closes), top = Math.max(high, ...closes);
    const x = (i) => pad + (i / (data.steps - 1)) * (W - 2 * pad);
    const y = (p) => H - pad - ((p - low) / (top - low || 1)) * (H - 2 * pad);
    const out = svg("svg", { class: "spark", viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    out.append(
      svg("line", { x1: 0, x2: W, y1: y(high), y2: y(high) }),
      svg("path", { d: closes.map((c, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(c).toFixed(1)}`).join("") + (closes.length === 1 ? "h.1" : "") }),
    );
    for (const s of stock.signals) {
      if (s.step <= step) out.append(svg("circle", { cx: x(s.step - 1), cy: y(closes[s.step - 1]), r: 4 }));
    }
    return out;
  }

  function gapText(stock) {
    const gap = (priceOf(stock) / stateOf(stock).high - 1) * 100;
    if (Math.abs(gap) < 0.05) return "هم‌قیمت سقف دیروز";
    return `${percent(gap)}٪ ${gap > 0 ? "بالای" : "زیر"} سقف دیروز`;
  }

  function drawRows(isNew) {
    const list = $("rows");
    const before = new Map([...rows].map(([code, li]) => [code, li.offsetTop]));
    const focused = document.activeElement;
    // The same order as the real app; equal stocks stay as they were.
    const sorted = [...data.stocks].sort((a, b) => {
      const p = stateOf(a), q = stateOf(b);
      return (q.stage === 3) - (p.stage === 3) || q.live - p.live || q.stage - p.stage;
    });
    for (const stock of sorted) {
      const now = stateOf(stock), above = priceOf(stock) > now.high;
      const link = rows.get(stock.code).firstElementChild;
      link.classList.toggle("signal", now.stage === 3);
      link.classList.toggle("live", now.live);
      link.classList.toggle("new", isNew && stock.signals.some((s) => s.step === step));
      if (stock.code === selected) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
      link.replaceChildren(
        el("span", {}, el("b", { textContent: stock.name }), el("small", { textContent: fa(now.label) })),
        spark(stock),
        el("span", { className: "num" },
          el("b", { textContent: money(priceOf(stock)) }),
          el("small", { className: above ? "up" : "", textContent: `${percent((priceOf(stock) / now.high - 1) * 100)}٪ ${above ? "بالاتر" : "پایین‌تر"}`, title: gapText(stock) })),
      );
    }
    const order = sorted.map((s) => rows.get(s.code));
    if (order.some((li, i) => list.children[i] !== li)) {
      list.append(...order);
      focused?.focus({ preventScroll: true });
      if (!calm.matches) {
        for (const [code, li] of rows) {
          const moved = (before.get(code) ?? 0) - li.offsetTop;
          if (moved) li.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], { duration: 350, easing: "ease-out" });
        }
      }
    }
  }

  // ---- One stock ----

  function rung(done, title, text, at) {
    return el("li", { className: done ? "done" : "" },
      el("b", { textContent: title }), el("time", { textContent: at ? timeOf(at) : "" }), el("p", { textContent: text }));
  }

  // Show some of the day before, this whole day, and some of the cloud ahead.
  function fit() {
    const stock = data?.stocks.find((s) => s.code === selected);
    if (!stock || !$("chart").clientWidth) return;
    const back = wide.matches ? data.steps / 2 : 10;
    chart.timeScale().setVisibleLogicalRange({ from: stock.before - back, to: stock.before + data.steps + 4 });
  }

  function drawStock(reset) {
    const stock = data.stocks.find((s) => s.code === selected);
    if (!stock) return;
    const now = stateOf(stock);
    // New candles would push the view along, but the day should stay put.
    const range = chart.timeScale().getVisibleLogicalRange();
    show(visible(stock, step));
    if (reset) fit();
    else if (range) chart.timeScale().setVisibleLogicalRange(range);
    $("name").textContent = stock.name;
    $("price").textContent = `${money(priceOf(stock))} ریال`;
    $("gap").textContent = gapText(stock);
    $("label").textContent = fa(now.label);
    const signal = stock.signals.filter((s) => s.step <= step).at(-1);
    $("ladder").replaceChildren(
      rung(now.stage >= 1, "شکست", "قیمت از سقف دیروز و ابر رد شد و ابر سبزه.", now.breakout),
      rung(now.stage >= 2, "تأیید", "دو کندل بعدی هم بالا موندن.", now.confirmed),
      rung(now.stage === 3, "کندل خرید", now.stage === 3 ? `شکل کندل مناسب ورود بود. قیمت ${money(signal.price)} ریال.` : "کندل بعد از تأیید باید شکل مناسب ورود داشته باشه.", now.signal),
    );
    if (!now.stage) {
      $("ladder").children[0].querySelector("p").textContent = "قیمت باید از سقف دیروز و ابر سبز رد بشه.";
    }
    if (now.stage < 2) $("ladder").children[1].querySelector("p").textContent = "دو کندل بعدی هم باید بالا بمونن.";
  }

  function draw({ isNew = false, reset = false } = {}) {
    $("clock").textContent = timeOf(step);
    $("step").value = step;
    $("step").setAttribute("aria-valuetext", timeOf(step));
    const count = data.stocks.reduce((n, s) => n + s.signals.filter((x) => x.step <= step).length, 0);
    const waiting = data.stocks.filter((s) => stateOf(s).live).length;
    const closed = step === data.steps;
    $("headline").textContent = count ? `${fa(count)} سیگنال خرید` : closed ? "این روز سیگنالی نداشت" : "هنوز سیگنالی نیومده";
    $("sub").textContent = closed ? `بازار بسته شد. ${fa(data.stocks.length)} سهم بررسی شد.`
      : waiting ? `${fa(waiting)} سهم در راه سیگنال` : `${fa(data.stocks.length)} سهم زیر نظر`;
    $("skip").disabled = !signalSteps().some((s) => s > step);
    drawRows(isNew);
    drawStock(reset);
  }

  // ---- Notifications ----

  // Turn the signals of one candle into the messages the phone shows.
  // signals: [{ code, name, price, high, step }], at least one.
  // Returns [{ code, title, body }]; code is the stock that a tap opens.
  function toMessages(signals) {
    // TODO(human): several stocks often signal at 09:20. Decide how that reads.
    return signals.map((s) => ({
      code: s.code,
      title: `سیگنال خرید: ${s.name}`,
      body: `قیمت ${money(s.price)} ریال، ساعت ${timeOf(s.step)}`,
    }));
  }

  function toast({ code, title, body }) {
    const link = el("a", { href: `#${code}` }, el("b", { textContent: title }), el("span", { textContent: body }));
    link.addEventListener("click", () => link.remove());
    $("toasts").append(link);
    setTimeout(() => link.remove(), 5000);
  }

  async function announce(signals) {
    const messages = toMessages(signals);
    messages.forEach(toast);
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try {
      const registration = await navigator.serviceWorker.ready;
      for (const { code, title, body } of messages) {
        await registration.showNotification(title, {
          // Nobody should take an old signal for a live one.
          body: `${body}\nبازپخش ${dayName(data.date)}، سیگنال زنده نیست`,
          icon: "icons/icon-192.png", badge: "icons/badge.png",
          lang: "fa", dir: "rtl", tag: `${data.date}-${code}`, renotify: true, data: { code },
        });
      }
    } catch (e) {
      console.error(e); // the message inside the app was shown anyway
    }
  }

  // ---- Installing and permission ----

  let installer = null;
  const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  function drawInvite() {
    const able = "Notification" in window && "serviceWorker" in navigator;
    const ask = able && Notification.permission === "default" && !(apple && !installed());
    const texts = [];
    if (apple && !installed()) texts.push("برای نصب و گرفتن اعلان روی آیفون، توی Safari از منوی Share گزینه Add to Home Screen رو بزن و اپ رو از اونجا باز کن.");
    else if (ask) texts.push("وقتی سیگنال بیاد، گوشی خبرت می‌کنه.");
    else if (able && Notification.permission === "denied") texts.push("اعلان این اپ بسته‌ست. از تنظیمات مرورگر یا گوشی بازش کن.");
    else if (installer) texts.push("این اپ رو می‌تونی روی گوشی نصب کنی.");
    $("invite-text").textContent = texts.join(" ");
    $("allow").hidden = !ask;
    $("install").hidden = !installer;
    $("invite").hidden = !texts.length || drawInvite.dismissed;
  }

  // ---- Playback ----

  // How long to rest on a step, in milliseconds.
  const restTime = (at) => (arrivals(at).length ? 4500 : 900) / speed;

  function setPlaying(on) {
    clearTimeout(timer);
    timer = on ? setTimeout(advance, step === 1 ? 500 : restTime(step) / 2) : null;
    const over = data && step === data.steps;
    $("play-text").textContent = on ? "توقف" : over ? "از اول" : "پخش";
    $("play-icon").setAttribute("d", on ? PAUSE : PLAY);
  }

  function advance() {
    if (step >= data.steps) return setPlaying(false);
    step += 1;
    const signals = arrivals(step);
    draw({ isNew: true });
    if (signals.length) announce(signals);
    if (step === data.steps) setPlaying(false);
    else timer = setTimeout(advance, restTime(step));
  }

  function moveTo(to) {
    step = to;
    setPlaying(false);
    draw();
  }

  // ---- Opening things ----

  function openFromAddress() {
    const code = location.hash.slice(1);
    const known = data.stocks.some((s) => s.code === code);
    const wasOpen = document.body.classList.contains("open");
    document.body.classList.toggle("open", known);
    if (known) selected = code;
    draw({ reset: true });
    if (!wide.matches && known !== wasOpen) scrollTo(0, 0);
  }

  async function openDay(date) {
    const mine = ++opening;
    if (data) setPlaying(false);
    try {
      const r = await fetch(`data/${date}.json`);
      if (!r.ok) throw new Error(r.status);
      const loaded = await r.json();
      if (mine !== opening) return;
      data = loaded;
    } catch (e) {
      console.error(e);
      if (mine !== opening) return;
      $("headline").textContent = "داده این روز باز نشد";
      $("sub").textContent = "اینترنت رو چک کن و دوباره روز رو انتخاب کن.";
      return;
    }
    step = 1;
    $("step").max = data.steps;
    rows.clear();
    $("rows").replaceChildren(...data.stocks.map((s) => {
      const li = el("li", {}, el("a", { href: `#${s.code}` }));
      rows.set(s.code, li);
      return li;
    }));
    // Wide screens always show a chart, so start with one worth watching.
    selected = (data.stocks.find((s) => s.signals.length) ?? data.stocks[0]).code;
    setPlaying(false);
    openFromAddress();
  }

  chart.applyOptions({
    localization: { priceFormatter: money, timeFormatter: (t) => fa(`${day.format(date(t))}  ${clock.format(date(t))}`) },
    timeScale: { tickMarkFormatter: (t, type) => fa((type <= 2 ? day : clock).format(date(t))) },
    // Let a finger scroll the page past the chart.
    handleScroll: { vertTouchDrag: false },
  });

  // A hidden chart has no width, so the range is set again once it gets one.
  // The chart watches its own size and was there first, so it is ready by then.
  let width = 0;
  new ResizeObserver(([{ contentRect }]) => {
    if (contentRect.width !== width) {
      width = contentRect.width;
      fit();
    }
  }).observe($("chart"));

  $("speed").textContent = `${fa(speed)}×`;
  $("speed").addEventListener("click", () => {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    $("speed").textContent = `${fa(speed)}×`;
  });
  $("play").addEventListener("click", () => {
    if (!data) return;
    if (timer === null && step === data.steps) { step = 1; draw(); }
    setPlaying(timer === null);
  });
  // Stop just short of the signal and play on, so that it is seen arriving.
  $("skip").addEventListener("click", () => {
    const next = signalSteps().find((s) => s > step);
    if (!next) return;
    step = next - 1;
    draw();
    setPlaying(true);
  });
  $("step").addEventListener("input", (e) => data && moveTo(Number(e.target.value)));
  $("day").addEventListener("change", (e) => openDay(e.target.value));
  addEventListener("hashchange", () => data && openFromAddress());
  wide.addEventListener("change", () => data && draw({ reset: true }));
  document.addEventListener("visibilitychange", () => { if (document.hidden && timer !== null) setPlaying(false); });

  $("dismiss").addEventListener("click", () => { drawInvite.dismissed = true; drawInvite(); });
  $("allow").addEventListener("click", async () => { await Notification.requestPermission(); drawInvite(); });
  $("install").addEventListener("click", async () => {
    const prompt = installer;
    installer = null;
    await prompt.prompt();
    drawInvite();
  });
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installer = e; drawInvite(); });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(console.error);
    navigator.serviceWorker.addEventListener("message", (e) => { if (e.data.code) location.hash = e.data.code; });
  }

  setPlaying(false);
  drawInvite();
  fetch("data/days.json").then((r) => r.json()).then((days) => {
    $("day").replaceChildren(...days.map((d) => new Option(`${dayName(d.date)}، ${d.signals ? `${fa(d.signals)} سیگنال` : "بدون سیگنال"}`, d.date)));
    return openDay(days[0].date);
  }).catch((e) => {
    console.error(e);
    $("headline").textContent = "داده باز نشد";
    $("sub").textContent = "اینترنت رو چک کن و اپ رو دوباره باز کن.";
  });
})();
