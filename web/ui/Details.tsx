// What the right bar shows in place of its tools.
import { airspaceName } from "@/lib/places";
import { BACKTEST } from "@/lib/results";
import type { Item } from "@/lib/types";
import { ADVICE, LEVEL_WORDS, MOST_SURE, RUNS, SIZE_FACTOR, chancesNow, levelOver, oneDecimalPct } from "@/lib/view";

const LISTED = 8;

export function Calculation({ item, now }: { item: Item; now: Date }) {
  const chances = item.fall ? chancesNow(item.fall, now) : [];
  const rest = chances.slice(LISTED).reduce((sum, c) => sum + c.p, 0);
  const none = Math.max(0, 1 - chances.reduce((sum, c) => sum + c.p, 0));
  return (
    <>
      <h2>Chance over each airspace</h2>
      <p>The model simulated {RUNS.toLocaleString("en-GB")} falls of {item.name}, each with slightly different drag. An airspace&rsquo;s chance is the share that came down over it. Falls whose time has already passed are not counted, so these are the chances if it is still up.</p>
      <table>
        <tbody>
          {chances.slice(0, LISTED).map((c) => (
            <tr key={c.id}><td>{airspaceName(c)}</td><td>{oneDecimalPct(c.p)}{["", ", watch", ", high"][levelOver(c)]}</td></tr>
          ))}
          {rest > 0 && <tr><td>{chances.length - LISTED} other airspaces</td><td>{oneDecimalPct(rest)}</td></tr>}
          {none >= 0.001 && <tr><td>Outside every airspace</td><td>{oneDecimalPct(none)}</td></tr>}
        </tbody>
      </table>
      <h2>What the levels mean</h2>
      <p>{LEVEL_WORDS[0]}: white. {LEVEL_WORDS[1]}: amber, from 1%. {LEVEL_WORDS[2]}: red-orange, from 5%, which is where the UK considers closing airspace.</p>
      <p>A few ocean airspaces are so big that almost any falling object has a chance of 5% or more there. Those stay amber unless the chance is at least {SIZE_FACTOR} times what their size alone would give.</p>
      <p>This is the chance of the object coming down there, not the chance of a plane being hit. An OPEN or CLOSE call needs flight data, which will be added later.</p>
      <p>{ADVICE}</p>
    </>
  );
}

const Out = ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to} target="_blank" rel="noopener">{children}</a>;

export function HowItWorks() {
  return (
    <>
      <h2>How it works</h2>
      <p>Rocket stages and dead satellites lose height as they brush the upper atmosphere. The path is predictable. The moment they drop is not.</p>
      <p>These objects cover nearly 8 km every second, so being 10 minutes off moves the spot by more than 4,000 km. That is why the site shows thin lines through every place it could fall, one for each lap of the Earth it might still make, as well as a pulse, and says &ldquo;too early to say where&rdquo; while the margin is over 12 hours. The bold line is the likeliest lap, amber or orange where it runs over an airspace at that level.</p>
      <h2>The method</h2>
      <p>About every hour, the model reads each object&rsquo;s latest public orbit, and how fast it has been sinking over the last two days. It works out the drag, then simulates {RUNS.toLocaleString("en-GB")} falls through a model of the upper atmosphere (NRLMSIS 2.1). Storms on the Sun thicken that air for a day or two, so it changes each day with the Sun&rsquo;s activity, measured and then forecast.</p>
      <p>95% of the simulated falls land inside the window. The spread between runs was set from past falls. Every prediction is saved and never edited. They stop once Space-Track reports that the object has fallen.</p>
      <p>That report often comes hours after the fall. Until then, the estimate hardly moves unless a newer orbit arrives, and the site says how likely the object is to be down already: the share of simulated falls whose time has passed. It never says more than {MOST_SURE * 100}%, because on past falls anything surer was wrong too often.</p>
      <p>Here, a fall is counted where the object drops below 80 km, about where it breaks up. Surviving pieces travel on along the same path, and can land hundreds of kilometres further on.</p>
      <h2>Past falls</h2>
      <p>The list keeps the newest falls, up to five, of objects this site had predicted. An object counts as fallen only when Space-Track or the public catalogue says so, never because our window closed. If neither has 48 hours after the window, it is listed as &ldquo;no fall confirmed&rdquo;.</p>
      <p>The time and place come from GCAT, a public catalogue that often adds them some days later. Until then only the day is known, and the fall is set beside our last estimate made before that day began, so it cannot have been made after the fall. A place marked as our guess is only that.</p>
      <h2>Does it burn up?</h2>
      <p>Most of a falling object burns up, but tanks and engine parts can reach the ground. The site guesses which, in words, because there is no record of confirmed burn-ups to check a percentage against. It cannot know: most falls are over sea, where nobody looks.</p>
      <p>If pieces of the same kind of stage have been found before, pieces probably land. Otherwise it goes by weight without fuel. Under 100 kg, it probably burns up: the lightest stage we know to have left pieces weighed 132 kg. From 500 kg, pieces probably land, since 10 to 40% is thought to survive. Speed makes little difference, as everything falling out of a low orbit comes in at nearly the same one.</p>
      <h2>Accuracy</h2>
      <p>Checked on {BACKTEST.objects} rocket bodies that had already fallen, using only what had been published at the time, from 3 hours to 10 days before each fall. The true time was inside the stated window in {Math.round(BACKTEST.insideWindow * 100)}% of {BACKTEST.predictions} predictions. The typical error was {Math.round(BACKTEST.medianErrorPct)}% of the time left.</p>
      <p>Large satellites have not been checked this way, and neither have the airspace chances.</p>
      <h2>What is tracked</h2>
      <p>Rocket stages, and satellites with a radar size of at least 5 m². Starlinks are designed to burn up, so they have their own button. Satellites whose size is not published can be missed. Objects in stretched orbits are left out until the orbit rounds out, because the model does badly on them.</p>
      <p>Each is drawn as the kind of part it is, such as a core stage, an upper stage, a small kick stage or a solid motor. The catalogue names the rocket but not the stage, so this is worked out from the name, and a rocket the site does not know gets an ordinary upper stage. Stages have roughly the proportions of the real ones, estimated where no size is published. The drawings are simplified, far larger than life, and not to scale with each other.</p>
      <h2>Sources</h2>
      <p>Orbits, catalogue and solar activity: <Out to="https://celestrak.org">CelesTrak</Out>. Its solar forecasts, and the past ones for the accuracy check, are by <Out to="https://www.swpc.noaa.gov">NOAA</Out>. Newest orbits, and past ones for the accuracy check and the demo: <Out to="https://www.space-track.org">Space-Track</Out>.</p>
      <p>Weights, and when and where objects fell: <Out to="https://planet4589.org/space/gcat">GCAT</Out> by Jonathan McDowell, <Out to="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Out>. Pieces found on the ground: mostly the <Out to="https://www.unoosa.org/oosa/en/treatyimplementation/arra-art-v/unlfd.html">UN&rsquo;s list</Out>.</p>
      <p>Airspace boundaries: adapted from the <Out to="https://github.com/vatsimnetwork/vatspy-data-project">VAT-Spy Data Project</Out>, <Out to="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</Out>. Flight-simulation volunteers made them. They are not an official source.</p>
      <p>Country outlines: <Out to="https://www.naturalearthdata.com">Natural Earth</Out>, public domain, drawn softer than they really are.</p>
      <p>Faint height and depth lines: <Out to="https://www.ncei.noaa.gov/products/etopo-global-relief-model">NOAA ETOPO1</Out>, simplified. For looks only.</p>
      <p>Lettering: <Out to="/fonts/routed-gothic-LICENSE.md">Routed Gothic</Out>, <Out to="/fonts/josefin-sans-LICENSE.txt">Josefin Sans</Out> and <Out to="/fonts/overpass-LICENSE.txt">Overpass</Out>, under the SIL Open Font License.</p>
      <h2>Please note</h2>
      <p>Educational estimate. Not aviation advice. This site has no link to any space or aviation agency.</p>
    </>
  );
}
