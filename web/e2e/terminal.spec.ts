import { expect, test } from "@playwright/test";
import { card, catalogued, down, enter, feedOf, iss, located, noSideways, passed, pick, serve, told, tooEarly, unconfirmed, usual } from "./helpers";

test("loading fills 12 sections, then offers POWER ON", async ({ page }) => {
  await serve(page);
  await page.goto("/");
  const bar = page.getByRole("progressbar");
  await expect(bar.locator("i")).toHaveCount(12);
  await expect(bar.locator("i.lit").nth(3)).toBeAttached();
  await page.getByRole("button", { name: "POWER ON" }).click();
  await expect(page.getByRole("button", { name: "Sound: on" })).toBeVisible();
});

test("the screen is black until POWER ON, then blue", async ({ page }) => {
  await serve(page);
  await page.goto("/");
  const colour = () => page.evaluate(() => [
    getComputedStyle(document.querySelector("#boot")!).visibility === "visible" ? getComputedStyle(document.querySelector("#boot")!).backgroundColor : getComputedStyle(document.body).backgroundColor,
    document.querySelector('meta[name="theme-color"]')!.getAttribute("content"),
  ]);
  expect(await colour()).toEqual(["rgb(0, 0, 0)", "#000000"]);
  const power = page.getByRole("button", { name: "POWER ON" });
  await expect(power).toHaveCSS("color", "rgb(0, 0, 0)");
  expect((await colour())[0]).toBe("rgb(0, 0, 0)");
  await power.click();
  await expect.poll(colour).toEqual(["rgb(19, 55, 165)", "#1337a5"]);
});

test("entering without sound leaves sound off", async ({ page }) => {
  await enter(page);
  await expect(page.getByRole("button", { name: "Sound: off" })).toBeVisible();
});

test("the terminal warms up in parts, then settles", async ({ page }) => {
  await enter(page);
  const terminal = page.locator("#terminal");
  await expect(terminal).toHaveClass(/waking/);
  await expect(terminal).not.toHaveClass(/waking/);
  await expect(page.locator("#left")).toHaveCSS("opacity", "1");
  await expect(page.locator("#globe")).toHaveCSS("clip-path", "none");
});

test("with reduced motion the terminal is simply there", async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await enter(page);
  await expect(page.locator("#terminal")).toHaveAttribute("data-state", "ready");
  await expect(page.locator("#terminal")).not.toHaveClass(/waking/, { timeout: 1 });
  await page.close();
});

test("buttons sound once per press, and are silent with sound off", async ({ page }) => {
  await page.addInitScript(() => {
    const real = AudioScheduledSourceNode.prototype.start;
    Object.assign(window, { sounds: 0 });
    AudioBufferSourceNode.prototype.start = OscillatorNode.prototype.start = function (this: AudioScheduledSourceNode, when?: number) {
      (window as unknown as { sounds: number }).sounds++;
      real.call(this, when);
    };
  });
  const added = async (act: () => Promise<unknown>) => {
    const count = () => page.evaluate(() => (window as unknown as { sounds: number }).sounds);
    const before = await count();
    await act();
    return (await count()) - before;
  };
  await serve(page);
  await page.goto("/");
  await page.getByRole("button", { name: "POWER ON" }).click();
  await page.getByRole("button", { name: /^Old screen/ }).hover();
  expect(await added(() => page.mouse.down())).toBeGreaterThan(0);
  expect(await added(() => page.mouse.up())).toBe(0);
  expect(await added(() => page.keyboard.press("Enter"))).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Sound: on" }).click();
  await page.getByRole("button", { name: /^Old screen/ }).hover();
  expect(await added(async () => { await page.mouse.down(); await page.mouse.up(); await page.keyboard.press("Enter"); })).toBe(0);
});

test("turning the sound off cuts short what is still ringing, and turning it on again brings the sound back", async ({ page }) => {
  await page.addInitScript(() => {
    const real = AudioNode.prototype.connect as (...to: unknown[]) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
      if (this instanceof GainNode && to[0] instanceof DynamicsCompressorNode) Object.assign(window, { volume: this.gain });
      return real.apply(this, to);
    } as typeof AudioNode.prototype.connect;
  });
  const volume = () => page.evaluate(() => (window as unknown as { volume: AudioParam }).volume.value);
  await serve(page);
  await page.goto("/");
  await page.getByRole("button", { name: "POWER ON" }).click();
  expect(await volume()).toBeGreaterThan(0.4);
  await page.getByRole("button", { name: "Sound: on" }).click();
  await expect.poll(volume).toBeLessThan(0.001);
  await page.getByRole("button", { name: "Sound: off" }).click();
  await expect.poll(volume).toBeGreaterThan(0.4);
});

test("with sound on, an iPhone is asked to play it whatever its ringer switch says", async ({ page }) => {
  await page.addInitScript(() => {
    // Only Safari has this, so stand in for it.
    const session = { type: "auto" };
    Object.defineProperty(navigator, "audioSession", { value: session });
    const Real = window.AudioContext;
    window.AudioContext = class extends Real { constructor() { super(); Object.assign(window, { typeAtStart: session.type }); } };
  });
  const type = () => page.evaluate(() => (navigator as unknown as { audioSession: { type: string } }).audioSession.type);
  await serve(page);
  await page.goto("/");
  await page.getByRole("button", { name: "POWER ON" }).click();
  expect(await page.evaluate(() => (window as unknown as { typeAtStart: string }).typeAtStart)).toBe("playback");
  await page.getByRole("button", { name: "Sound: on" }).click();
  expect(await type()).toBe("auto");
  await page.getByRole("button", { name: "Sound: off" }).click();
  expect(await type()).toBe("playback");
});

for (const [what, act] of [["cut off", "suspend"], ["left silent, though it claims to be running", "nothing"]] as const) {
  test(`sound comes back after leaving the page and returning, when it was ${what}`, async ({ page }) => {
    await page.addInitScript(() => {
      const used: BaseAudioContext[] = [];
      Object.assign(window, { used });
      const real = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (when) { used.push(this.context); real.call(this, when); };
    });
    await serve(page);
    await page.goto("/");
    await page.getByRole("button", { name: "POWER ON" }).click();
    await page.evaluate(async (act) => {
      const w = window as unknown as { used: AudioContext[]; old: AudioContext };
      w.old = w.used.at(-1)!;
      const show = (state: string) => {
        Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      };
      show("hidden");
      if (act === "suspend") await w.old.suspend(); // as a phone does
      show("visible");
    }, act);
    await page.getByRole("button", { name: /^Old screen/ }).click();
    // A phone can leave the old audio dead whatever it says, so the first press after returning starts afresh.
    await expect.poll(() => page.evaluate(() => {
      const w = window as unknown as { used: AudioContext[]; old: AudioContext };
      const now = w.used.at(-1)!;
      return now !== w.old && now.state === "running" && now.currentTime > 0 && w.old.state === "closed";
    })).toBe(true);
    // And only that press: the next one uses the same audio.
    await page.evaluate(() => { const w = window as unknown as { used: AudioContext[]; old: AudioContext }; w.old = w.used.at(-1)!; });
    await page.getByRole("button", { name: /^Old screen/ }).click();
    expect(await page.evaluate(() => { const w = window as unknown as { used: AudioContext[]; old: AudioContext }; return w.used.at(-1) === w.old; })).toBe(true);
  });
}

test("the speakers are held open while the page is in use, and let go when it is not", async ({ page }) => {
  test.slow(); // the skipped minutes take a slow machine nearly one real minute
  // Browsers close a silent page's output after 30 seconds, and the next short sound is lost while it opens again.
  await page.clock.install();
  await page.addInitScript(() => {
    const w = Object.assign(window, { open: new Set<AudioNode>(), made: 0 });
    const { start, stop } = ConstantSourceNode.prototype;
    ConstantSourceNode.prototype.start = function () { if (this.offset.value) w.open.add(this); start.call(this); };
    ConstantSourceNode.prototype.stop = function () { w.open.delete(this); stop.call(this); };
    const Real = window.AudioContext;
    window.AudioContext = class extends Real { constructor() { super(); w.made++; } };
  });
  const held = () => page.evaluate(() => (window as unknown as { open: Set<AudioNode> }).open.size);
  const made = () => page.evaluate(() => (window as unknown as { made: number }).made);
  const show = (state: string) => page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
  await serve(page);
  await page.goto("/");
  await page.getByRole("button", { name: "POWER ON" }).click();
  expect(await held()).toBe(1);
  await page.clock.fastForward(4 * 60_000);
  await page.mouse.move(700, 400);
  await page.clock.fastForward(4 * 60_000);
  expect(await held()).toBe(1); // still in use
  await page.clock.fastForward(2 * 60_000);
  expect(await held()).toBe(0); // an open output keeps the computer awake
  await page.mouse.move(720, 420);
  expect(await held()).toBe(1); // ready before the press
  expect(await made()).toBe(1);
  const button = page.getByRole("button", { name: /^Old screen/ });
  await button.click();
  expect([await made(), await held()]).toEqual([2, 1]); // after a long rest, the press starts afresh
  await show("hidden");
  expect(await held()).toBe(0);
  await show("visible");
  expect(await held()).toBe(1);
  await page.getByRole("button", { name: "Sound: on" }).click();
  await page.mouse.move(700, 400);
  expect(await held()).toBe(0);
});

test("pressing a button again and again never repeats the same sound", async ({ page }) => {
  await page.addInitScript(() => {
    const heard: number[] = [];
    Object.assign(window, { heard });
    const real = OscillatorNode.prototype.start;
    const set = AudioParam.prototype.setValueAtTime;
    let first: number | null = null; // the first pitch set since the last sound started
    AudioParam.prototype.setValueAtTime = function (value, when) { if (value > 60) first ??= value; return set.call(this, value, when); };
    OscillatorNode.prototype.start = function (when) { heard.push(first ?? 0); first = null; real.call(this, when); };
  });
  await serve(page);
  await page.goto("/");
  await page.getByRole("button", { name: "POWER ON" }).click();
  const button = page.getByRole("button", { name: /^Old screen/ });
  await button.focus();
  const heard = () => page.evaluate(() => (window as unknown as { heard: number[] }).heard);
  const before = (await heard()).length;
  for (let i = 0; i < 12; i++) await page.keyboard.press("Enter");
  const pitches = (await heard()).slice(before);
  expect(pitches).toHaveLength(12);
  for (let i = 1; i < 12; i++) expect(pitches[i]).not.toBe(pitches[i - 1]);
  expect(new Set(pitches).size).toBeGreaterThan(3);
});

test("dragging the time dial fast does not pile up ticks", async ({ page }) => {
  await page.addInitScript(() => {
    const real = OscillatorNode.prototype.start;
    Object.assign(window, { sounds: 0 });
    OscillatorNode.prototype.start = function (when) { (window as unknown as { sounds: number }).sounds++; real.call(this, when); };
  });
  await serve(page);
  await page.goto("/");
  await page.getByRole("button", { name: "POWER ON" }).click();
  await pick(page, "SL-3 R/B");
  const { ticks, ms } = await page.evaluate(async () => {
    const w = window as unknown as { sounds: number };
    const dial = document.querySelector<HTMLInputElement>("#dial")!;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const before = w.sounds, start = performance.now();
    for (let i = 1; i <= 50; i++) {
      set.call(dial, String(i * 20));
      dial.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 5));
    }
    return { ticks: w.sounds - before, ms: performance.now() - start };
  });
  expect(ticks).toBeGreaterThan(0);
  expect(ticks).toBeLessThanOrEqual(Math.ceil(ms / 70) + 1);
});

test("a link opens its object directly, with sound off", async ({ page }) => {
  await serve(page);
  await page.goto("/#5118");
  await expect(card(page).getByRole("heading", { name: "SL-3 R/B" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sound: off" })).toBeVisible();
});

test("a link to an unknown object still opens the terminal", async ({ page }) => {
  await serve(page);
  await page.goto("/#999");
  await expect(page.getByRole("button", { name: "POWER ON" })).toBeVisible();
});

test("the card states chance, level, time, margin and the label", async ({ page }) => {
  await enter(page);
  await pick(page, "SL-3 R/B");
  const c = card(page);
  await expect(c.getByRole("img", { name: "9.5%" })).toBeVisible();
  for (const text of ["San Francisco Oceanic", "Watch level", "not unusual", "Estimated re-entry", "± 2 hours", "Educational estimate. Not aviation advice."])
    await expect(c).toContainText(text);
  await expect(c).toContainText(/Mass\s*about 1,440 kg empty/);
  await expect(c).not.toContainText(/OPEN|CLOSE|ETA|landing time/);
});

test("a smaller airspace at the high level leads, ahead of a likelier huge one", async ({ page }) => {
  const base = located();
  const chances = [...base.fall!.chances.slice(0, 1), { id: "LECM", name: "Madrid", p: 0.061 }];
  await enter(page, feedOf([{ ...base, fall: { ...base.fall!, chances } }]));
  await expect(page.getByRole("list")).toContainText("High level over Madrid");
  await pick(page, "SL-3 R/B");
  await expect(card(page).getByRole("img", { name: "6.1%" })).toBeVisible();
  await expect(card(page)).toContainText("San Francisco Oceanic is likelier, at 9.5%, but that is normal for its size.");
});

test("too early to say where: no percentage and no place", async ({ page }) => {
  await enter(page);
  await pick(page, "PEGASUS R/B");
  const c = card(page);
  await expect(c).toContainText("Too early to say where");
  await expect(c).toContainText(/Size\s*Unknown/);
  await expect(c).not.toContainText("%");
  await expect(c).not.toContainText("°");
  await expect(page.locator("#labels .pulse")).toBeHidden();
});

test("Starlinks are behind their button, and the station is not falling", async ({ page }) => {
  await enter(page);
  await expect(page.getByRole("list").getByText("STARLINK-1043")).toHaveCount(0);
  await page.getByRole("button", { name: "Show objects designed to burn up" }).click();
  await expect(page.getByRole("list").getByText("STARLINK-1043")).toBeVisible();
  await pick(page, "ISS (ZARYA)");
  await expect(card(page)).toContainText("Not falling");
});

test("the filters choose what is listed", async ({ page }) => {
  await enter(page);
  await page.getByRole("button", { name: "Rockets" }).click();
  await expect(page.getByRole("list").getByRole("button")).toHaveCount(2);
  await page.getByRole("button", { name: "Satellites" }).click();
  await expect(page.getByRole("list").getByRole("button")).toHaveCount(1);
});

test("nothing due to fall points to the demo", async ({ page }) => {
  await enter(page, feedOf([iss()]));
  await expect(page.getByText("Nothing we track is predicted to fall in the next 30 days. Play the demo to see how it works.")).toBeVisible();
});

test("objects that could not be predicted are mentioned", async ({ page }) => {
  await enter(page, { ...feedOf([iss()]), leftOut: 2 });
  await expect(page.getByText("2 objects could not be predicted.")).toBeVisible();
});

test("old or missing data never reads as nothing falling", async ({ page }) => {
  await enter(page, feedOf([iss()], 72));
  await expect(page.locator("#left")).toContainText("No current predictions. Last updated 3 days ago.");
  await expect(page.locator("#left")).not.toContainText("Nothing");
});

test("a database that has never been filled says so", async ({ page }) => {
  await enter(page, { items: [], updatedAt: null, stale: true, leftOut: 0 });
  await expect(page.locator("#left")).toContainText("No current predictions.");
  await expect(page.locator("#left")).not.toContainText("Nothing");
});

test("the card says how old its prediction is", async ({ page }) => {
  await enter(page);
  await pick(page, "SL-3 R/B");
  await expect(card(page)).toContainText("Predicted 60 min ago.");
  await expect(card(page)).not.toContainText("could not be used");
});

test("a prediction that could not be renewed is marked", async ({ page }) => {
  const old = located();
  await enter(page, feedOf([{ ...old, fall: { ...old.fall!, outdated: true } }]));
  await pick(page, "SL-3 R/B");
  await expect(card(page)).toContainText("The newest orbit could not be used, so this may be out of date.");
});

test("once the likeliest moment has passed, it says how likely it is to be down, and names no spot or airspace", async ({ page }) => {
  await enter(page, feedOf([passed()]));
  await expect(page.getByRole("list")).not.toContainText("Watch level");
  await pick(page, "SL-3 R/B");
  const c = card(page);
  await expect(page.getByRole("list")).toContainText("About 80% likely to be down already");
  await expect(c).toContainText("About 80% likely to be down already.");
  await expect(c).toContainText("no fall has been reported yet");
  await expect(page.locator("output")).toContainText("Its likeliest moment has passed.");
  for (const gone of ["Chance it falls over", "Height", "°", "See likely spot", "Show the calculation"]) await expect(c).not.toContainText(gone);
  await expect(page.locator("#labels .pulse")).toBeHidden();
});

test("while the window is open, the card says it may be down already", async ({ page }) => {
  const now = Date.now(), at = (h: number) => new Date(now + h * 3600_000).toISOString(), base = located();
  await enter(page, feedOf([{ ...base, orbit: { ...base.orbit, epoch: at(-20) }, fall: { ...base.fall!, lowAt: at(-4), nominalAt: at(1.5), highAt: at(8), marginH: 6 } }]));
  await pick(page, "SL-3 R/B");
  await expect(card(page).locator("dl")).toContainText("Down already");
  await expect(card(page)).toContainText("about 30% likely");
  await expect(card(page)).toContainText("Chance it falls over San Francisco Oceanic, the likeliest airspace, if it is still up.");
});

test("the label is beside every prediction shown", async ({ page }) => {
  const advice = "Educational estimate. Not aviation advice.";
  await enter(page);
  await expect(page.locator("#left")).toContainText(advice);
  await pick(page, "SL-3 R/B");
  await page.getByRole("button", { name: "Show the calculation" }).click();
  await expect(page.locator("#right")).toContainText(advice);
});

test("a font and a globe that fail to download do not stop the terminal", async ({ page }) => {
  await serve(page);
  // The globe's code is the script that draws with WebGL.
  await page.route(/\.(woff2|ttf)$/, (r) => r.abort());
  await page.route("**/_next/static/chunks/*.js", async (r) => {
    const got = await r.fetch();
    return (await got.text()).includes("WebGLRenderer") ? r.abort() : r.fulfill({ response: got });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Enter without sound" }).click();
  await expect(page.getByText("This browser can't draw the globe. The list still works.")).toBeVisible();
  await pick(page, "SL-3 R/B");
  await expect(card(page)).toContainText("San Francisco Oceanic");
});

test("map files that fail to download do not stop the terminal", async ({ page }) => {
  const asked: string[] = [];
  await page.route(/(airspaces\.geojson|relief\.json)$/, (r) => { asked.push(new URL(r.request().url()).pathname); return r.abort(); });
  await enter(page);
  await pick(page, "SL-3 R/B");
  await expect(card(page)).toContainText("San Francisco Oceanic");
  expect(asked.sort()).toEqual(["/airspaces.geojson", "/relief.json"]);
});

test("a feed that never answers is given up on", async ({ page }) => {
  await page.route("**/api/objects", () => {}); // left hanging
  await page.goto("/");
  await page.getByRole("button", { name: "Enter without sound" }).click({ timeout: 45_000 }); // it waits 10 seconds for the feed, and loads the rest first
  await expect(page.getByText("Live objects could not be loaded.")).toBeVisible();
});

test("the time dial comes and goes with the selected object", async ({ page }) => {
  await enter(page);
  const dial = page.getByRole("slider", { name: "Move through time" });
  await expect(dial).toHaveCount(0);
  await pick(page, "SL-3 R/B");
  await expect(dial).toBeVisible();
  await expect(page.getByRole("img", { name: /Chart of when it is likely to fall/ })).toBeVisible();
  await pick(page, "PEGASUS R/B"); // too early to say where, so there is nothing to chart
  await expect(dial).toBeVisible();
  await expect(page.getByRole("img", { name: /Chart of when/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dial).toHaveCount(0);
});

test("dragging the marker to the likeliest moment on the chart gets there", async ({ page }) => {
  await enter(page);
  await pick(page, "SL-3 R/B");
  const chart = (await page.getByRole("img", { name: /Chart of when/ }).boundingBox())!;
  const y = chart.y + chart.height;
  await page.mouse.move(chart.x, y);
  await page.mouse.down();
  await page.mouse.move(chart.x + chart.width * 0.75, y, { steps: 5 }); // 6 of the 8 hours until the window closes
  await page.mouse.up();
  const value = async () => Number(await page.getByRole("slider", { name: "Move through time" }).inputValue());
  expect(await value()).toBeGreaterThan(985);
  await page.mouse.move(chart.x + chart.width * 0.75, y);
  await page.mouse.down();
  await page.mouse.move(chart.x + chart.width * 0.375, y, { steps: 5 });
  await page.mouse.up();
  expect(Math.abs((await value()) - 500)).toBeLessThan(15);
});

for (const [width, height] of [[1610, 772], [1280, 720], [1024, 700]]) {
  test(`nothing is cut off or overlaps at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enter(page);
    await expect(page.locator("#terminal")).not.toHaveClass(/waking/);
    const inView = async (...names: (string | RegExp)[]) => {
      for (const name of names) await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
    };
    const settings = [/^Sound/, /^Reduce motion/, /^Old screen/];
    await inView("Play Demo", "How it works", "Show objects designed to burn up", ...settings);
    await pick(page, "SL-3 R/B");
    await inView("Play Demo", "Whole Earth view", "Close card", ...settings);
    const boxes = await Promise.all(["#left", "#band", "#card", "#keys"].map(async (s) => (await page.locator(s).boundingBox())!));
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    }));
    await noSideways(page);
  });
}

test("the time dial ends on the pulse", async ({ page }) => {
  await enter(page);
  await pick(page, "SL-3 R/B");
  const dial = page.getByRole("slider", { name: "Move through time" });
  await expect(page.locator("output")).toContainText("Now");
  await dial.focus();
  await page.keyboard.press("End");
  await expect(page.locator("output")).toContainText("Most likely moment");
});

test("the calculation lists the runs and each airspace's share", async ({ page }) => {
  await enter(page);
  await pick(page, "SL-3 R/B");
  await page.getByRole("button", { name: "Show the calculation" }).click();
  const right = page.locator("#right");
  await expect(right).toContainText("4,000");
  await expect(right.getByRole("row", { name: /Tahiti/ })).toContainText("2.1%");
  await right.getByRole("button", { name: "Close" }).click();
  await expect(card(page)).toBeVisible();
});

test("How it works covers method, accuracy, sources and licences", async ({ page }) => {
  await enter(page);
  await page.getByRole("button", { name: "How it works" }).click();
  for (const text of ["4,000", "Accuracy", "91 rocket bodies", "96% of 491 predictions", "80 km", "3 hours to 10 days", "Space-Track", "CelesTrak", "VAT-Spy", "NOAA", "CC BY-SA 4.0", "not an official source", "NRLMSIS", "SIL Open Font License"])
    await expect(page.locator("#right")).toContainText(text);
});

test("works by keyboard alone", async ({ page }) => {
  await serve(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "POWER ON" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter"); // enter without sound
  const row = page.getByRole("list").getByRole("button", { name: "SL-3 R/B" });
  for (let i = 0; i < 12 && !(await row.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();
});

test("reduced motion is respected from the start", async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await enter(page, usual());
  await expect(page.getByRole("button", { name: "Reduce motion: on" })).toBeVisible();
  await page.close();
});

test("a huge ocean airspace named after a city says where it is", async ({ page }) => {
  await enter(page);
  await expect(page.getByRole("list")).toContainText("San Francisco Oceanic (the North Pacific Ocean)");
  await pick(page, "SL-3 R/B");
  await expect(card(page)).toContainText("San Francisco Oceanic covers 47 million km² of the North Pacific Ocean, about 9% of the Earth's surface.");
  await page.getByRole("button", { name: "Show the calculation" }).click();
  await expect(page.locator("#right").getByRole("row", { name: /San Francisco/ })).toContainText("the North Pacific Ocean");
  await expect(page.locator("#right").getByRole("row", { name: /Madrid/ })).toHaveText("Madrid0.4%");
});

test("a reported fall whose details may not be shown says only that it fell", async ({ page }) => {
  await enter(page, feedOf([down(false), iss()]));
  await expect(page.getByRole("list")).toContainText("Reported to have fallen");
  await expect(page.locator("#left")).toContainText("Nothing we track is predicted to fall in the next 30 days.");
  await pick(page, "SL-3 R/B");
  const c = card(page);
  await expect(c).toContainText("Reported to have fallen");
  for (const gone of ["%", "°", "Speed", "Designed to burn up", "guess"]) await expect(c).not.toContainText(gone);
  await expect(page.locator("#labels .pulse")).toBeHidden();
});

test("a fall with its details shows where, when and how close the last guess was", async ({ page }) => {
  await enter(page, feedOf([down(true), iss()]));
  await expect(page.getByRole("list")).toContainText(/Fell \d+ \w+, \d\d:\d\d UTC/);
  await pick(page, "SL-3 R/B");
  const c = card(page);
  for (const text of ["12.5° S, 9.5° W", "± 1 min", "Space-Track", "2 hours too late", "Yes", "60 min before it fell"]) await expect(c).toContainText(text);
  for (const gone of ["%", "Speed", "See likely spot"]) await expect(c).not.toContainText(gone);
  await expect(page.locator("#labels .pulse")).toHaveText("Fell here, ± 1 min");
  await expect(page.locator("#labels .pulse")).toBeVisible();
  await expect(page.locator("#labels .guess")).toBeVisible();
  // Both labels are readable: clear of the panels and of each other.
  await expect.poll(async () => {
    const [fell, guess, left, right] = await Promise.all(["#labels .pulse", "#labels .guess", "#left", "#card"].map(async (q) => (await page.locator(q).boundingBox())!));
    const clear = [fell, guess].every((b) => b.x >= left.x + left.width && b.x + b.width <= right.x);
    return clear && (fell.y + fell.height <= guess.y || guess.y + guess.height <= fell.y || fell.x + fell.width <= guess.x || guess.x + guess.width <= fell.x);
  }).toBe(true);
  await expect(c).toContainText(/Distance apart\s*about [\d,]+ km/);
  await expect(page.getByRole("region", { name: "Time dial" })).toHaveCount(0);
});

test("past falls stand in a list of their own, with what we estimated", async ({ page }) => {
  await enter(page, feedOf([tooEarly(), iss(), down(true, { norad: 1, name: "TIMED R/B" }), catalogued({ norad: 2, name: "DAY ONLY R/B" }), unconfirmed({ norad: 3, name: "SILENT R/B" })]));
  const list = page.getByRole("list");
  await expect(list.locator(".group").last()).toHaveText("Past falls");
  const row = (name: string) => list.getByRole("button", { name });
  await expect(row("TIMED R/B")).toContainText(/Fell \d+ \w+, \d\d:\d\d UTC.*We estimated \d+ \w+, \d\d:\d\d UTC/);
  await expect(row("DAY ONLY R/B")).toContainText(/Fell \d+ \w+Place not reportedWe estimated \d+ \w+, 11:00 UTC, (over|off) /);
  await expect(row("TIMED R/B")).toContainText("Came down over the South Atlantic");
  await expect(row("TIMED R/B")).toContainText("Our guess: pieces probably landed");
  await expect(row("SILENT R/B")).not.toContainText("landed");
  await expect(row("SILENT R/B")).toContainText("No fall confirmed");
});

test("a fall known only by its day claims no time or place for it", async ({ page }) => {
  await enter(page, feedOf([catalogued()]));
  await pick(page, "SL-3 R/B");
  const c = card(page);
  for (const text of ["says the public satellite catalogue", "Right day", "Time not known", "Our likeliest spot", "before"]) await expect(c).toContainText(text);
  for (const gone of ["Distance apart", "Space-Track", "Speed"]) await expect(c).not.toContainText(gone);
  await expect(page.locator("#labels .guess")).toHaveText("We estimated here");
  await expect(page.locator("#labels .guess")).toBeVisible();
  await expect(page.locator("#labels .pulse")).toBeHidden();
});

test("an object nobody has confirmed down is not called fallen", async ({ page }) => {
  await enter(page, feedOf([unconfirmed()]));
  await pick(page, "SL-3 R/B");
  await expect(card(page)).toContainText("No fall confirmed.");
  await expect(card(page)).toContainText("does not count as a fall");
  await expect(card(page)).not.toContainText("Expected to have fallen");
});

test("a fall told by GCAT names it, with no margin and a rough place", async ({ page }) => {
  await enter(page, feedOf([told([-8, 31], { pieces: { chance: "possible", massKg: 250, found: null } })]));
  await expect(page.getByRole("list")).toContainText("Came down over Morocco");
  await pick(page, "SL-3 R/B");
  const c = card(page);
  for (const text of ["over Morocco, near 31° N, 8° W, says GCAT", "Some pieces may have landed.", "about 250 kg", "This is our estimate, not a report.", "2 hours too late"]) await expect(c).toContainText(text);
  await expect(c).not.toContainText("Space-Track");
  await expect(page.locator("#labels .pulse")).toHaveText("Fell about here");
  await expect(page.locator("#labels .pulse")).toBeVisible();
});

test("with no place reported, ours is given as a guess", async ({ page }) => {
  await enter(page, feedOf([told(null, { pieces: { chance: "unlikely", massKg: 43, found: null } })]));
  await expect(page.getByRole("list")).toContainText("Place not reported");
  await pick(page, "SL-3 R/B");
  for (const text of ["It gives no place.", "Our best guess for where:", "Probably burned up."]) await expect(card(page)).toContainText(text);
  await expect(card(page)).not.toContainText("Distance apart");
  await expect(page.locator("#labels .guess")).toBeVisible();
  await expect(page.locator("#labels .pulse")).toBeHidden();
});

test("an object still up says whether pieces are likely to land", async ({ page }) => {
  await enter(page);
  await pick(page, "SL-3 R/B");
  await expect(card(page)).toContainText("Pieces will probably land.");
});

test("the Past button lists past falls alone", async ({ page }) => {
  await enter(page, feedOf([tooEarly(), iss(), catalogued({ norad: 2, name: "DAY ONLY R/B" })]));
  await page.getByRole("button", { name: "Past", exact: true }).click();
  await expect(page.locator("#left h2")).toHaveText("Past falls");
  await expect(page.locator("#list li")).toHaveCount(1);
  await expect(page.locator("#list li")).toContainText("DAY ONLY R/B");
});

test("the Past button says so when there are none", async ({ page }) => {
  await enter(page);
  await page.getByRole("button", { name: "Past", exact: true }).click();
  await expect(page.locator("#left")).toContainText("None yet.");
});
