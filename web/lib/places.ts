// Airspaces over 5 million km². Most are open ocean but are named after the city that runs them,
// so the site says where they really are. Areas are in millions of km²; the test checks them against the map.
export const HUGE: Record<string, { where: string; area: number }> = {
  KZAK: { where: "the North Pacific Ocean", area: 47 },
  SCIZ: { where: "the south-east Pacific Ocean", area: 46 },
  YIND: { where: "the Indian Ocean and Australia", area: 37 },
  FAJO: { where: "the oceans south of Africa", area: 29 },
  NZZO: { where: "the South Pacific Ocean", area: 23 },
  NTTT: { where: "the Pacific Ocean around Tahiti", area: 14 },
  SBAO: { where: "the South Atlantic Ocean off Brazil", area: 12 },
  SAVF: { where: "the far South Atlantic Ocean", area: 11 },
  YINS: { where: "the ocean south of Australia", area: 10 },
  CZEG: { where: "northern Canada and the Arctic", area: 9 },
  KZNY: { where: "the western North Atlantic Ocean", area: 9 },
  FIMM: { where: "the Indian Ocean around Mauritius", area: 8 },
  NZCM: { where: "the ocean south of New Zealand", area: 6 },
  RJJJ: { where: "Japan and the Pacific Ocean beside it", area: 6 },
  PAZA: { where: "Alaska and the seas around it", area: 6 },
  YTSN: { where: "the seas east of Australia", area: 6 },
  UHMM: { where: "far eastern Russia and the Arctic", area: 6 },
  SCCZ: { where: "southern Chile and the ocean below it", area: 6 },
  NFFF: { where: "the Pacific Ocean around Fiji", area: 6 },
  NAT: { where: "the northern Atlantic Ocean", area: 5 },
  LPPO: { where: "the Atlantic Ocean around the Azores", area: 5 },
};

const EARTH = 510; // million km²

/** The chance a huge airspace would get from its size alone, or 0 for the rest, where it is too small to matter. */
export const chanceFromSize = (id: string) => (HUGE[id]?.area ?? 0) / EARTH;

/** Percentage of the Earth's surface, for an area in millions of km². */
export const earthShare = (area: number) => Math.round((area / EARTH) * 100);

/** An airspace's name, with where it is if that is not what the name suggests. */
export const airspaceName = ({ id, name }: { id: string; name: string }) => (HUGE[id] ? `${name} (${HUGE[id].where})` : name);
