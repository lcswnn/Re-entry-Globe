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
