import * as THREE from "three";
import { Globe } from "./globe.js";
import * as snd from "./sound.js";
import { ACT, STRIKE, WATCH, analyse, cities, cityOdds, demoObject, nearestCity, objects, track, vec } from "./model.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const start = Date.now();
const small = matchMedia("(max-width: 1000px)");
const globe = new Globe($("#globe"));
let selected = null;
let filter = "all";
let showBurn = false;
let demoStep = -1;

// ---------- formatting ----------
const pct = (p) => (p < 0.001 ? "under 0.1%" : `${(p * 100).toFixed(1)}%`);
const num = (n) => Math.round(n).toLocaleString("en-GB");
const oneIn = (p) => {
  const n = 1 / p;
  const mag = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return `1 in ${num(Math.round(n / mag) * mag)}`;
};
const span = (m) => (m < 90 ? `${Math.round(m)} min` : `${+(m / 60).toFixed(1)} hours`);
const utc = (min) => {
  const d = new Date(start + min * 60000);
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${day}, ${d.toISOString().slice(11, 16)} UTC`;
};
const place = ([lon, lat]) => `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(1)}° ${lon < 0 ? "W" : "E"}`;

// ---------- lit pixels ----------
const FONT = { O: "01110100011000110001100011000101110", P: "11110100011000111110100001000010000", E: "11111100001000011110100001000011111", N: "10001110011010110011100011000110001", C: "01110100011000010000100001000101110", L: "10000100001000010000100001000011111", S: "01111100001000001110000010000111110" };
const COLORS = ["#f1f5ff", "#ffbe3d", "#ff8357"];
// Draws glowing square dots, each 3 CSS pixels wide, sharp at any display density.
function pixels(rows, color, dot = 3) {
  const step = dot + 1, pad = 4, r = devicePixelRatio;
  const c = document.createElement("canvas");
  const w = rows[0].length * step + pad * 2, h = rows.length * step + pad * 2;
  c.width = w * r; c.height = h * r;
  c.style.cssText = `width:${w}px;height:${h}px;flex:none`;
  const x = c.getContext("2d");
  x.scale(r, r);
  x.fillStyle = x.shadowColor = color;
  rows.forEach((row, j) => [...row].forEach((v, i) => {
    if (v !== "1") return;
    x.shadowBlur = 5 * r;
    x.fillRect(pad + i * step, pad + j * step, dot, dot);
  }));
  return c;
}
function word(text, level) {
  const rows = Array.from({ length: 7 }, (_, j) => [...text].map((ch) => FONT[ch].slice(j * 5, j * 5 + 5)).join("0"));
  const c = pixels(rows, COLORS[level]);
  c.setAttribute("role", "img");
  c.setAttribute("aria-label", text);
  return c;
}
const LEVEL_ROWS = [["000", "010", "000"], ["010", "111", "010"], ["111", "111", "111"]];
const levelMark = (l) => { const c = pixels(LEVEL_ROWS[l], COLORS[l]); c.style.margin = "2px -2px"; return c; };
const LEVEL = ["Below 1%", "Watch level", "5% or more"];

// ---------- object list ----------
const top = (o) => o.calc.spaces[0];
const maxLevel = (o) => Math.max(0, ...o.calc.spaces.map((s) => s.level));
const visible = (o) => o.id !== "demo" && (o.type === "burn" ? showBurn : true) && (filter === "all" || o.type === filter || (filter === "sat" && (o.type === "iss" || o.type === "burn")));

function renderList() {
  $("#list").replaceChildren(...objects.filter(visible).map((o) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.setAttribute("aria-pressed", o === selected);
    const s = top(o);
    const text = document.createElement("span");
    text.innerHTML = o.type === "iss"
      ? `<b>${o.name}</b>Not falling`
      : `<b>${o.name}</b>In ${span(o.at)}, ± ${span(o.pm)}<br>${s ? (s.close ? `CLOSE over ${s.name}` : `${LEVEL[s.level]} over ${s.name}`) : "Open ocean"}`;
    b.append(levelMark(maxLevel(o)), text);
    b.onclick = () => select(o);
    li.append(b);
    return li;
  }));
  for (const { o, g } of globe.markers.values()) g.visible = demoStep >= 0 ? o.id === "demo" : visible(o);
}

// ---------- selecting ----------
function select(o) {
  if (demoStep >= 0) return;
  selected = o;
  globe.focus = o;
  globe.select(o);
  setDial(0);
  $("#dial").setAttribute("aria-disabled", false);
  hideDialHint();
  globe.go("object");
  snd.lock();
  if (o.calc.spaces.some((s) => s.close)) setTimeout(snd.alarm, 700);
  closePanels();
  showTools();
  renderList();
  renderCard();
  renderNear();
  layout();
}
function deselect() {
  selected = null;
  const at = globe.focus ? track(globe.focus, globe.focus.t) : null;
  globe.clearSelection();
  globe.focus = null;
  globe.go("home", { ...(at && { lon: at[0], lat: at[1] * 0.6 }), dist: 3.9 });
  $("#card").hidden = true;
  $("#dial").setAttribute("aria-disabled", true);
  $("#dial").value = 0;
  $("#dialout").textContent = "Select an object to move it through time.";
  objects.forEach((o) => globe.place(o, 0));
  showTools();
  renderList();
  renderNear();
  layout();
}

function renderCard() {
  const o = selected, card = $("#card");
  card.hidden = false;
  const spot = track(o, o.at);
  const near = nearestCity(...spot);
  const stats = o.type === "iss"
    ? [["Falling", "No"], ["Speed", "about 7.7 km/s"], ["Height", `about ${o.alt} km`], ["Size", o.size], ["Mass", o.mass]]
    : [["Estimated re-entry", utc(o.at)], ["Margin", `± ${span(o.pm)}`], ["Most likely spot", place(spot)], ["Nearest listed city", `${near.name}, ${num(near.d)} km`], ["Speed", "about 7.8 km/s"], ["Height", `about ${o.alt} km`], ["Size", o.size], ["Mass", o.mass]];
  card.innerHTML = `<button class="close" aria-label="Close card">X</button><h2>${o.name}</h2><p>${o.what}</p>`;
  const list = `<dl>${stats.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
  const s = top(o);
  if (s) {
    const call = document.createElement("div");
    call.className = "call";
    const p = document.createElement("p");
    p.textContent = `${s.name}: ${pct(s.p)} chance it falls there. ${s.close ? `About ${num(s.flights)} flights expected during the window.` : s.level === 2 ? "Risk to planes is below the limit." : s.level === 1 ? "Watch level." : ""}`;
    call.append(word(s.close ? "CLOSE" : "OPEN", s.level), p);
    card.append(call);
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `<button data-a="calc">Show the calculation</button><button data-a="view">${globe.mode === "ground" ? "Back to object" : "See landing zone"}</button>`;
    $("[data-a=calc]", row).onclick = () => { snd.relay(); showCalc(o); };
    $("[data-a=view]", row).onclick = () => {
      snd.lock();
      if (globe.mode === "ground") globe.go("object");
      else globe.go("ground", { az: 0.5, el: 0.75, dist: 1.25 });
      renderCard();
    };
    card.append(row);
  }
  card.insertAdjacentHTML("beforeend", list + (s ? `<p class="note">Educational estimate. Not aviation advice.</p>` : ""));
  $(".close", card).onclick = () => { snd.relay(); deselect(); };
}

// ---------- right bar ----------
function showTools() { $("#tools").hidden = false; $("#detail").hidden = true; }
function showDetail(html) {
  $("#tools").hidden = true;
  const d = $("#detail");
  d.hidden = false;
  d.innerHTML = `<button data-back>Back</button>${html}`;
  $("[data-back]", d).onclick = () => { snd.relay(); showTools(); };
  $("#right").scrollTop = 0;
  if (small.matches) openPanel("right");
}
function showCalc(o) {
  const s = top(o);
  const list = [...o.calc.spaces].sort((a, b) => b.p - a.p).slice(0, 8);
  const row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
  showDetail(`
    <h2>Chance over each airspace</h2>
    <p>${num(o.calc.samples.length)} possible fall times, weighted towards the most likely one. Each airspace gets its share.</p>
    <table>${list.map((x) => row(x.name, `${pct(x.p)}${x.close ? ", CLOSE" : x.level === 1 ? ", watch" : ""}`)).join("")}</table>
    <h2>The call for ${s.name}</h2>
    <table>
      ${row("Airspace chance", pct(s.p))}${row("Planes present", num(s.planes))}${row("Dangerous fragments", o.frags)}
      ${row("Exposed area, per plane and fragment", "0.0007 km²")}${row("Airspace area", `${num(s.area)} km²`)}
      ${row("Chance any plane is hit", oneIn(s.strike))}
    </table>
    <h2>The two tests</h2>
    <table>
      ${row("At least 5% over this airspace (UK level)", s.p >= ACT ? "Yes" : "No")}
      ${row("At least 1 in 1,000,000 that a plane is hit (US limit)", s.strike >= STRIKE ? "Yes" : "No")}
    </table>
    <p style="margin-top:12px">Both must be yes for CLOSE. Here the call is <b>${s.close ? "CLOSE" : "OPEN"}</b>.</p>
    <p>In this draft, country borders stand in for airspace, and plane and fragment counts are invented. The globe draws up to 45 planes per airspace.</p>`);
}
$("#how").onclick = () => {
  snd.relay();
  showDetail(`<h2>How it works</h2>
    <p>Rocket stages and dead satellites lose height as they brush the upper atmosphere. The path is predictable. The moment they drop is not.</p>
    <p>These objects cover nearly 8 km every second, so being 10 minutes off moves the landing spot by more than 4,000 km. That is why the site shows a glowing path as well as a pulse.</p>
    <h2>What the colours mean</h2>
    <p>White: below 1%. Amber: from 1%, watch level. Red-orange: from 5%, when the model checks whether to close.</p>
    <h2>About this draft</h2>
    <p>The objects are invented. The real site will use public orbit data and show how accurate its past predictions were.</p>`);
};

function setDial(t) {
  const o = selected;
  const end = o.type === "iss" ? 90 : o.at + o.pm;
  globe.place(o, t);
  $("#dial").value = (t / end) * 1000;
  const inside = o.type !== "iss" && t >= o.at - o.pm;
  $("#dialout").innerHTML = `${t < 0.5 ? "Now" : utc(t)}<br>${o.type === "iss" ? "One lap takes about 90 minutes." : inside ? "Inside the window. It could be falling here." : `Window opens ${utc(o.at - o.pm)}.`}`;
}
let lastTick = 0;
// With nothing selected the dial stays put and says why.
let hintTimer;
function hideDialHint() { clearTimeout(hintTimer); $("#dialhint").textContent = ""; }
function showDialHint() {
  if (!$("#dialhint").textContent) snd.beep();
  $("#dialhint").textContent = small.matches ? "Pick an object first. Tap Objects below to choose one." : "Pick an object first, from the list or the globe.";
  clearTimeout(hintTimer);
  hintTimer = setTimeout(hideDialHint, 5000);
}
$("#dial").onpointerdown = () => { if (!selected) showDialHint(); };
$("#dial").oninput = (e) => {
  const o = selected;
  if (!o) { e.target.value = 0; showDialHint(); return; }
  setDial((e.target.value / 1000) * (o.type === "iss" ? 90 : o.at + o.pm));
  if (Math.abs(e.target.value - lastTick) > 14) { lastTick = +e.target.value; snd.tick(); }
};

$("#city").innerHTML = `<option value="">Choose a city</option>${Object.keys(cities).map((c) => `<option>${c}</option>`).join("")}`;
function renderNear() {
  const name = $("#city").value, el = $("#near");
  if (!name) { el.innerHTML = `<p>See which paths cross your city, and the odds.</p>`; return; }
  const list = (selected && selected.type !== "iss" ? [selected] : objects.filter((o) => visible(o) && o.type !== "iss"))
    .map((o) => ({ o, ...cityOdds(o, cities[name]) })).sort((a, b) => b.p - a.p);
  const best = list[0];
  el.innerHTML = best.p < 1e-9
    ? `<p>${selected ? `${selected.name} does not pass` : "None of these objects pass"} within 200 km of ${name} in the window.</p>`
    : `<p><b>${best.o.name}</b> passes near ${name}. The chance it comes down within 10 km is about <b>${oneIn(best.p)}</b>.</p>
       <p>That is about as likely as flipping ${Math.round(Math.log2(1 / best.p))} heads in a row.</p>`;
}
$("#city").onchange = () => { snd.beep(); renderNear(); };

// ---------- settings and filters ----------
function setSound(v) {
  snd.setSound(v);
  $("#sound").textContent = `Sound: ${v ? "on" : "off"}`;
  $("#sound").setAttribute("aria-pressed", v);
}
function setStill(v) {
  globe.still = v;
  document.body.classList.toggle("still", v);
  $("#motion").textContent = `Reduce motion: ${v ? "on" : "off"}`;
  $("#motion").setAttribute("aria-pressed", v);
}
$("#sound").onclick = () => { setSound(!snd.on); snd.relay(); };
$("#motion").onclick = () => { setStill(!globe.still); snd.relay(); };
$("#oldbtn").onclick = (e) => {
  const off = $("#old").classList.toggle("off");
  e.target.textContent = `Old screen: ${off ? "off" : "on"}`;
  e.target.setAttribute("aria-pressed", !off);
  snd.relay();
};
$$("[data-filter]").forEach((b) => (b.onclick = () => {
  filter = b.dataset.filter;
  $$("[data-filter]").forEach((x) => x.setAttribute("aria-pressed", x === b));
  snd.relay();
  renderList();
}));
$("#burn").onclick = (e) => {
  showBurn = !showBurn;
  e.currentTarget.setAttribute("aria-pressed", showBurn);
  e.currentTarget.textContent = `${showBurn ? "Hide" : "Show"} objects designed to burn up`;
  snd.relay();
  renderList();
};
$("#home").onclick = () => { snd.relay(); closePanels(); deselect(); };
globe.onpick = (o) => select(o);
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (demoStep >= 0) exitDemo(); else if (selected) deselect(); else closePanels();
});

// ---------- phone panels ----------
function closePanels() { $$(".panel").forEach((p) => p.classList.remove("open")); $$("#mobile button").forEach((b) => b.setAttribute("aria-pressed", false)); }
function openPanel(id) { closePanels(); $(`#${id}`).classList.add("open"); $(`[data-open=${id}]`).setAttribute("aria-pressed", true); }
$$("[data-open]").forEach((b) => (b.onclick = () => { snd.relay(); if ($(`#${b.dataset.open}`).classList.contains("open")) closePanels(); else openPanel(b.dataset.open); }));

// ---------- demo ----------
const SRC = {
  space: ["SpaceNews", "https://spacenews.com/long-march-5b-stage-reenters-over-pacific-ocean-after-forcing-airspace-closures-in-europe/"],
  easa: ["EASA bulletin, since withdrawn", "https://ad.easa.europa.eu/blob/EASA_SIB_2022_09_withdrawn.pdf/SIB_2022-09_1"],
  aero: ["AeroTime", "https://www.aerotime.aero/articles/32577-spain-france-airspace-closure"],
  paper: ["Wright, Boley and Byers, 2025", "https://pmc.ncbi.nlm.nih.gov/articles/PMC11757734/"],
};
// t is minutes after 09:00 UTC, when the redrawn path crosses Spain.
const STEPS = [
  { title: "A rocket stage with no way to steer", t: -52, view: ["object", {}], text: "NOVEMBER 2022. THE CORE STAGE OF A LONG MARCH 5B ROCKET IS CIRCLING EARTH. IT WEIGHS ABOUT 21 TONNES. IT WILL FALL ON ITS OWN, AND NOBODY CONTROLS WHERE.", src: ["space"] },
  { title: "Europe is warned", t: -24, view: ["object", { az: -0.5, el: 0.4, dist: 1.15 }], text: "3 NOVEMBER. EUROPE'S AVIATION SAFETY AGENCY ISSUES A BULLETIN. IT ADVISES A BUFFER OF 70 TO 120 KM ON EACH SIDE OF THE EXPECTED PATH.", src: ["easa"] },
  { title: "The path crosses southern Europe", t: -3, view: ["object", { az: 0.6, el: 0.55, dist: 0.95 }], text: "4 NOVEMBER. ONE POSSIBLE PATH RUNS OVER SPAIN AND THE MEDITERRANEAN. THE STAGE COULD FALL ANYWHERE ALONG IT, OR ANYWHERE ELSE ON ITS ORBIT.", src: ["easa", "space"] },
  { title: "Spain and France restrict their skies", t: 0, view: ["object", { az: 0.2, el: 0.95, dist: 0.85 }], text: "REPORTED TIMES: SPAIN, 09:38 TO 10:18 LOCAL. FRANCE, SOUTH OF CORSICA, ABOUT 09:30 TO 10:30. SOURCES DIFFER ON SOME DETAILS.", src: ["aero", "space"] },
  { title: "Now it is your call", t: 1, view: ["object", { az: 0.2, el: 0.6, dist: 0.8 }], text: "PLANES ARE IN THE AIR. THE STAGE MAY OR MAY NOT COME DOWN HERE. CLOSE THE SKY AND DELAY HUNDREDS OF FLIGHTS, OR KEEP IT OPEN AND ACCEPT A SMALL RISK?", choice: true },
  { title: "What happened", t: 61, view: ["ground", { az: 0.4, el: 0.7, dist: 1.3 }], text: "THE STAGE CAME DOWN OVER THE SOUTH-CENTRAL PACIFIC AT 10:01 UTC. THAT WAS 11:01 IN SPAIN, ABOUT 43 MINUTES AFTER IT REOPENED. THE CLOSURES DELAYED 645 AIRCRAFT BY AN AVERAGE OF 29 MINUTES.", src: ["space", "aero", "paper"], reveal: true },
];
let choice = null;
let typing;
function startDemo() {
  deselect();
  closePanels();
  choice = null;
  document.body.dataset.state = "demo";
  demoStep = 0;
  globe.focus = demoObject;
  globe.clearSelection();
  globe.dotted(demoObject, -60, demoObject.at);
  $("#demo").hidden = false;
  snd.power();
  runStep();
}
function exitDemo() {
  clearInterval(typing);
  cancelAnimationFrame(demoAnim);
  demoStep = -1;
  document.body.dataset.state = "ready";
  $("#demo").hidden = true;
  deselect();
}
let demoAnim;
function flyDemo(to) {
  cancelAnimationFrame(demoAnim);
  const from = demoObject.t ?? to, t0 = performance.now(), len = globe.still ? 0 : 2600;
  const f = (now) => {
    const k = len ? Math.min(1, (now - t0) / len) : 1;
    globe.place(demoObject, from + (to - from) * (k * k * (3 - 2 * k)));
    if (k < 1) demoAnim = requestAnimationFrame(f);
  };
  f(t0);
}
function runStep() {
  const s = STEPS[demoStep], el = $("#demo");
  flyDemo(s.t);
  globe.go(...s.view);
  if (s.reveal && !globe.pulse) globe.addPulse(...track(demoObject, demoObject.at));
  el.innerHTML = `<button class="exit">Exit demo</button><h2 tabindex="-1">${s.title}</h2>
    ${s.reveal ? `<div class="verdicts"></div>` : ""}
    <p class="tele" aria-label="${s.text}"></p>
    ${s.src ? `<p class="src">Source: ${s.src.map((k) => `<a href="${SRC[k][1]}" target="_blank" rel="noopener">${SRC[k][0]}</a>`).join(", ")}. Path redrawn approximately.</p>` : ""}
    <div class="row ${s.choice ? "choice" : ""}">${s.choice ? `<button data-c="OPEN">OPEN</button><button data-c="CLOSE">CLOSE</button>` : `${demoStep ? "<button data-b>Back</button>" : ""}<button class="strong" data-n>${s.reveal ? "Finish" : "Next"}</button>`}<span class="count">Step ${demoStep + 1} of ${STEPS.length}</span></div>`;
  if (s.reveal) {
    const cell = (label, node) => { const d = document.createElement("div"); d.innerHTML = `<p>${label}</p>`; d.append(node); return d; };
    const wait = document.createElement("p");
    wait.textContent = "Not calculated yet. The real model will decide this, using only what was known that morning.";
    $(".verdicts", el).append(cell("You said", word(choice, choice === "CLOSE" ? 2 : 0)), cell("Spain and France", word("CLOSE", 2)), cell("The model", wait));
  }
  $(".exit", el).onclick = () => { snd.relay(); exitDemo(); };
  $("[data-n]", el)?.addEventListener("click", () => { snd.relay(); if (s.reveal) exitDemo(); else { demoStep++; runStep(); } });
  $("[data-b]", el)?.addEventListener("click", () => { snd.relay(); demoStep--; if (globe.pulse) { globe.clearSelection(); globe.dotted(demoObject, -60, demoObject.at); } runStep(); });
  $$("[data-c]", el).forEach((b) => (b.onclick = () => { choice = b.dataset.c; choice === "CLOSE" ? snd.alarm() : snd.lock(); demoStep++; runStep(); }));
  $("h2", el).focus({ preventScroll: true });
  clearInterval(typing);
  const tele = $(".tele", el);
  if (globe.still) tele.textContent = s.text;
  else {
    let i = 0;
    typing = setInterval(() => {
      i += 2;
      tele.textContent = s.text.slice(0, i);
      if (i % 4 === 0) snd.type();
      if (i >= s.text.length) clearInterval(typing);
    }, 34);
  }
  renderList();
  layout();
}
$("#play").onclick = startDemo;

// ---------- per-frame overlays ----------
const labels = new Map();
function label(id, text, cls, p, dx = 12, dy = -10) {
  let el = labels.get(id);
  if (!el) { el = document.createElement("span"); el.className = cls; $("#labels").append(el); labels.set(id, el); }
  if (el.textContent !== text) el.textContent = text;
  const s = p && globe.project(p);
  el.style.display = s?.visible ? "" : "none";
  if (s) el.style.transform = `translate(${Math.round(s.x + dx)}px, ${Math.round(s.y + dy)}px)`;
  return el;
}
function overlays() {
  for (const { o, g } of globe.markers.values())
    label(o.id, o.name, "obj", !selected && demoStep < 0 && g.visible ? g.position : null).onclick = () => select(o);
  const land = globe.pulse ? globe.pulse.point : null;
  label("pulse", selected ? `Most likely, ± ${span(selected.pm)}` : "10:01 UTC", "pulse", land, 16, 14);

  const line = $("#leader path"), card = $("#card"), box = $("#leader rect");
  const at = globe.focus && globe.mode !== "home" ? globe.project(globe.markers.get(globe.focus.id).g.position) : null;
  const side = at?.visible ? globe.frameSize() : 0;
  box.style.display = side ? "" : "none";
  if (side) for (const [k, v] of Object.entries({ x: at.x - side / 2, y: at.y - side / 2, width: side, height: side })) box.setAttribute(k, v.toFixed(1));
  if (!selected || small.matches) { line.setAttribute("d", ""); return; }
  const s = globe.project(globe.mode === "ground" ? globe.pulse.point : globe.markers.get(selected.id).g.position);
  // The card floats up and to the right of its object, kept clear of both bars.
  const w = card.offsetWidth, h = card.offsetHeight;
  const x = Math.min(innerWidth - 324 - w, Math.max(324, s.x + 150));
  const y = Math.min(innerHeight - h - 20, Math.max(60, s.y - h * 0.62));
  card.style.left = `${x}px`;
  card.style.top = `${y}px`;
  const ay = Math.min(y + h - 40, Math.max(y + 40, s.y - 40));
  line.setAttribute("d", s.x < x ? `M${s.x + (globe.mode === "ground" ? 26 : side / 2)} ${s.y} L${x - 34} ${ay} L${x} ${ay}` : "");
}
function layout() {
  globe.resize();
  if (demoStep >= 0) globe.shift = { x: 0, y: innerHeight * 0.17 };
  else if (small.matches) globe.shift = { x: 0, y: selected ? innerHeight * 0.24 : 0 };
  else globe.shift = { x: selected ? 162 : 0, y: 0 };
}
addEventListener("resize", () => { layout(); drawOldScreen(); });

let last = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  globe.frame(now, dt);
  overlays();
  requestAnimationFrame(loop);
}
// Each digit sits in its own slot so the clock does not shuffle as it ticks.
const tickClock = () => ($("#clock").innerHTML = `${new Date().toISOString().slice(11, 19).replace(/\d/g, "<i>$&</i>")} UTC`);

// Scan lines and grain, drawn at whole device pixels: a line every 3 CSS pixels on any display.
function drawOldScreen() {
  const r = devicePixelRatio;
  const tile = (el, w, h, paint) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    paint(c.getContext("2d"));
    el.style.background = `url(${c.toDataURL()}) 0 0 / ${w / r}px ${h / r}px`;
  };
  const gap = Math.max(3, Math.round(3 * r));
  tile($("#old .lines"), 1, gap, (x) => {
    x.fillStyle = "rgb(2 10 52 / .17)";
    x.fillRect(0, 0, 1, Math.max(1, Math.round(gap / 3)));
  });
  const cell = Math.max(1, Math.round(1.25 * r));
  const n = 180;
  tile($("#old .grain"), n * cell, n * cell, (x) => {
    for (let i = 0; i < n * n; i++) {
      const v = Math.random();
      x.fillStyle = v < 0.5 ? `rgb(2 10 52 / ${(v * 0.12).toFixed(3)})` : `rgb(235 241 255 / ${((v - 0.5) * 0.09).toFixed(3)})`;
      x.fillRect((i % n) * cell, Math.floor(i / n) * cell, cell, cell);
    }
  });
}

// ---------- loading: 12 real jobs, one per section ----------
const jobs = [
  () => Promise.all([document.fonts.load("16px Panel", "A1"), document.fonts.load("16px Poster")]),
  () => drawOldScreen(),
  () => globe.buildSphere(),
  () => globe.buildGrid(),
  () => globe.buildOutlines("coast"),
  () => globe.buildOutlines("border"),
  () => globe.buildLattice(),
  () => objects.slice(0, 3).forEach((o) => (o.calc = analyse(o))),
  () => objects.slice(3).forEach((o) => (o.calc = analyse(o))),
  () => [...objects, demoObject].forEach((o) => { globe.addObject(o); globe.place(o, 0); }),
  () => { renderList(); renderNear(); tickClock(); setInterval(tickClock, 1000); },
  () => { layout(); globe.go("home"); globe.frame(0, 0); },
];
async function boot() {
  const hash = location.hash.slice(1);
  const direct = hash === "demo" || objects.find((o) => o.id === hash);
  setStill(matchMedia("(prefers-reduced-motion: reduce)").matches);
  const bar = $("#bar");
  bar.append(...jobs.map(() => document.createElement("i")));
  for (let i = 0; i < jobs.length; i++) {
    // Hold each section briefly so the bar can be seen filling.
    await Promise.all([new Promise((r) => setTimeout(r, direct ? 20 : 170)), jobs[i]()]);
    bar.children[i].classList.add("lit");
    bar.setAttribute("aria-valuenow", i + 1);
  }
  requestAnimationFrame(loop);
  const enter = (sound) => {
    setSound(sound);
    document.body.dataset.state = "ready";
    $("#boot").classList.add("done");
    snd.power();
  };
  if (direct) {
    enter(false);
    if (hash === "demo") startDemo(); else select(direct);
    return;
  }
  await new Promise((r) => setTimeout(r, 350));
  $("#loader").hidden = true;
  $("#power").hidden = false;
  $("#on").focus({ focusVisible: false });
  $("#on").onclick = () => enter(true);
  $("#quiet").onclick = () => enter(false);
}
boot();
