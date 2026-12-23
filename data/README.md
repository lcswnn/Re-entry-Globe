# Airspace boundaries

`airspaces.geojson` holds the main flight information regions used to work out airspace chances.

- **Source:** [VAT-Spy Data Project](https://github.com/vatsimnetwork/vatspy-data-project), commit `40db44c1bf67738cf99bbe38c6b1540a93103bbb` (26 November 2026)
- **Licence:** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). This file is a changed version and is shared under the same licence.
- **Not official.** Flight-simulation volunteers made these boundaries. Do not use them for real aviation.

## What was changed

- Kept only main regions: sectors, whose id contains `-`, were left out.
- Joined features that share an id into one region, giving 421 regions.
- Took names from `VATSpy.dat` and shortened them. Regions that share a name also show their code.
- Rounded coordinates to 3 decimal places and added each region's area.

Rebuild it with `node scripts/build-airspaces.mjs`.

## Known limits

- About 2% of the globe is in no region.
- About 18% is in more than one. There, a point counts towards the smallest region only.
- Some countries, such as Australia, are split into smaller regions than others. A smaller region collects a smaller percentage.

# Height and depth lines

`relief.json` holds the globe's faint contours: 400, 1,000, 1,800, 2,800 and 4,200 m on land, and 1,500, 3,200, 4,500 and 5,500 m deep at sea. They are for looks only, and no prediction uses them.

- **Source:** NOAA's ETOPO1 global relief model, one point every quarter of a degree, downloaded 23 December 2026 from [NOAA ERDDAP](https://coastwatch.pfeg.noaa.gov/erddap/info/etopo180/index.html)
- **Terms:** "The data may be used and redistributed for free but is not intended for legal use, since it may contain inaccuracies."
- **What was changed:** blurred by 0.6 degrees, turned into lines, short lines left out, and the areas within 4 degrees of the poles left out.

`scripts/build-relief.py` says how to rebuild it.
