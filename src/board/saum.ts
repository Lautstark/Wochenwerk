/* The month lies on the week: a soft layer across the top of every column — snow,
   grass, water, a field, leaves — and on it the few things a child knows from that
   month. It starts at the very top edge of the screen, with nothing behind it, so
   the season is carried by what lies there and never by a background of its own.

   Drawn rather than fetched, the way the daypart marks are: the forms are the ones
   a child knows from METACOM, flattened, so they never compete with an appointment,
   and the strip is there before any folder has been read. Nothing moves. */

const W = 1300;
export const SAUM_H = 52;
const SKY = 4;
const LAYER = 24;

/* Deterministic scatter, so the board draws the same strip on every render. */
const rnd = (n: number) => Math.abs(Math.sin(n * 12.9898 + 4.1414) * 43758.5453) % 1;

type Month = { layer: string; edge: string; grass?: string; deep?: number; over?: string; every: number; item: (x: number, y: number, n: number) => string };

const circle = (x: number, y: number, r: number, fill: string, extra = "") =>
  `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${fill}"${extra}/>`;
const star = (x: number, y: number, r: number, fill: string) => {
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r;
    points.push(`${(x + Math.cos(a) * rr).toFixed(1)},${(y + Math.sin(a) * rr).toFixed(1)}`);
  }
  return `<polygon points="${points.join(" ")}" fill="${fill}"/>`;
};
const leaf = (x: number, y: number, n: number, fill: string, size = 1) =>
  `<ellipse cx="${x}" cy="${y.toFixed(1)}" rx="${9 * size}" ry="${4.6 * size}" fill="${fill}" transform="rotate(${Math.round(rnd(n) * 80 - 40)} ${x} ${y.toFixed(1)})"/>`;
const flower = (x: number, y: number, petal: string) =>
  `<path d="M${x} ${y + 4}V${y - 10}" stroke="#5f9a3e" stroke-width="2.2"/>` +
  [0, 72, 144, 216, 288].map(a => circle(x + Math.cos(a / 57.3) * 5, y - 14 + Math.sin(a / 57.3) * 5, 4, petal)).join("") +
  circle(x, y - 14, 3, "#ffa53c");

const GOLD = "#ffc94a", RED = "#e2453c", FIR = "#3b8a4f", DOUGH = "#cf9152", ICING = "#fff6e6";
const tree = (x: number, y: number) =>
  `<path d="M${x} ${y - 24}L${x + 9} ${y - 12}H${x + 5}L${x + 12} ${y - 1}H${x - 12}L${x - 5} ${y - 12}H${x - 9}Z" fill="${FIR}"/>` +
  `<rect x="${x - 1.6}" y="${y - 1}" width="3.2" height="4" fill="#8a5a2b"/>` + star(x, y - 25, 3.6, GOLD) +
  circle(x - 4, y - 7, 1.4, RED) + circle(x + 3, y - 14, 1.4, GOLD);
const cookie = (x: number, y: number) => star(x, y - 8, 8.5, DOUGH) + star(x, y - 8, 3.4, ICING);
const gift = (x: number, y: number, n: number) =>
  `<rect x="${x - 7}" y="${y - 12}" width="14" height="12" rx="1.5" fill="${n % 8 === 2 ? RED : "#45b6f2"}"/>` +
  `<rect x="${x - 1.3}" y="${y - 12}" width="2.6" height="12" fill="${GOLD}"/>` +
  `<path d="M${x} ${y - 12}q-6 -6 -7 0zM${x} ${y - 12}q6 -6 7 0z" fill="${GOLD}"/>`;
const heart = (x: number, y: number) =>
  `<path d="M${x} ${y}C${x - 11} ${y - 8} ${x - 6} ${y - 17} ${x} ${y - 10}C${x + 6} ${y - 17} ${x + 11} ${y - 8} ${x} ${y}Z" fill="${DOUGH}"/>` +
  `<path d="M${x - 4} ${y - 9}q4 2.5 8 0" stroke="${ICING}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`;

const ICE = ["#f4bad6", "#fff3d6", "#8a5a2b", "#9fcf5a", "#f4584f"];
const duck = (x: number, y: number) =>
  `<ellipse cx="${x}" cy="${y - 6}" rx="11" ry="7" fill="#ffc94a"/>${circle(x + 7, y - 15, 5.5, "#ffc94a")}` +
  `<path d="M${x + 12} ${y - 16}l6 2-6 2z" fill="#ffa53c"/>${circle(x + 8, y - 16, 1.2, "#131820")}`;
const cone = (x: number, y: number, scoop: string, top?: string) =>
  `<path d="M${x - 7} ${y - 10}L${x} ${y + 7}L${x + 7} ${y - 10}Z" fill="#d9a55a"/>` +
  `<path d="M${x - 5} ${y - 6}h10M${x - 3} ${y - 1}h6" stroke="#b98536" stroke-width="1"/>` +
  circle(x, y - 13, 7, scoop) + (top ? circle(x, y - 22, 6, top) : "");
/* The lake lies over the sand: water to just above the shore, with a few white waves. */
const lake = (() => {
  let edge = `M0 0H${W}V20`;
  for (let x = W, n = 0; x > 0; x -= 40, n++) edge += `Q${x - 20} ${(22 + rnd(n + 50) * 4).toFixed(1)} ${x - 40} 20`;
  let waves = "";
  for (let x = 30, n = 0; x < W; x += 90, n++) waves += `M${x} ${(8 + rnd(n) * 5).toFixed(1)}q7 -5 14 0t14 0`;
  return `<path d="${edge}Z" fill="#9fd6f0" stroke="#6fb8de" stroke-width="1.4"/>` +
    `<path d="${waves}" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
})();
const lantern = (x: number, y: number, light: string) =>
  `<path d="M${x} 0V${y - 18}" stroke="#6b4a2b" stroke-width="1"/>` + circle(x, y, 16, light, ` opacity=".25"`) +
  `<path d="M${x - 8} ${y - 11}Q${x} ${y - 22} ${x + 8} ${y - 11}" stroke="#6b4a2b" stroke-width="1.3" fill="none"/>` +
  `<rect x="${x - 9}" y="${y - 11}" width="18" height="22" rx="2" fill="${light}"/>` +
  `<rect x="${x - 10}" y="${y - 12}" width="20" height="3" rx="1" fill="#6b4a2b"/><rect x="${x - 10}" y="${y + 9}" width="20" height="3" rx="1" fill="#6b4a2b"/>` +
  `<path d="M${x} ${y - 5}l1.6 3.4 3.6.4-2.7 2.5.8 3.6-3.3-1.8-3.3 1.8.8-3.6-2.7-2.5 3.6-.4z" fill="#fff" opacity=".85"/>`;

const snow = { layer: "#fbfdff", edge: "#c9d6e6" };
const meadow = { layer: "#bfe3a0", edge: "#8fbf6a", grass: "#7fb35a" };

const months: Month[] = [
  /* Januar: tiefer Schnee, ab und zu ein Schneemann. */
  { ...snow, every: 150, item: (x, y, n) => n % 3 === 0
    ? circle(x, y - 4, 10, "#fff", ` stroke="#b9c8da" stroke-width="1.6"`) + circle(x, y - 19, 7, "#fff", ` stroke="#b9c8da" stroke-width="1.6"`) + `<path d="M${x} ${y - 19}h8l-7 2.4z" fill="#ffa53c"/>`
    : circle(x, y - 22 - rnd(n) * 8, 3, "#fff", ` stroke="#c9d6e6"`) },
  /* Februar: Schnee mit Konfetti — Fasching. */
  { ...snow, every: 34, item: (x, y, n) =>
    `<rect x="${x}" y="${(y - 12 - rnd(n) * 16).toFixed(1)}" width="6" height="6" rx="1" fill="${["#f4584f", "#45b6f2", "#ffc94a", "#3fd3a5"][n % 4]}" transform="rotate(${Math.round(rnd(n + 1) * 90)} ${x + 3} ${y - 14})"/>` },
  /* März: erstes Gras, Schneeglöckchen. */
  { layer: "#cfe8b6", edge: "#9cc47c", grass: "#8fbf6a", every: 70, item: (x, y) =>
    `<path d="M${x} ${y + 2}V${y - 14}q0 -4 5 -4" stroke="#6fa04c" stroke-width="2" fill="none"/><ellipse cx="${x + 6}" cy="${y - 12}" rx="4" ry="6" fill="#fff" stroke="#c9d6e6"/>` },
  /* April: Gras mit Ostereiern. */
  { ...meadow, every: 90, item: (x, y, n) =>
    `<ellipse cx="${x}" cy="${y - 6}" rx="7" ry="9" fill="${["#f4bad6", "#ffc94a", "#45b6f2", "#3fd3a5"][n % 4]}"/><path d="M${x - 6} ${y - 7}h12" stroke="#fff" stroke-width="2"/>` },
  /* Mai: Blumenwiese. */
  { layer: "#a9db86", edge: "#7fb35a", grass: "#6fa04c", every: 46, item: (x, y, n) => flower(x, y, n % 2 ? "#f4bad6" : "#ffd76a") },
  /* Juni: Wiese mit Erdbeeren. */
  { ...meadow, every: 64, item: (x, y) =>
    `<path d="M${x - 7} ${y - 12}Q${x} ${y + 6} ${x + 7} ${y - 12}Z" fill="#f4584f"/><path d="M${x - 7} ${y - 12}l4 -5 3 4 3 -4 4 5z" fill="#5f9a3e"/>` },
  /* Juli: Badesee — Wasser mit Badeente, davor ein Streifen Sand mit Eistüten. */
  { layer: "#f6e2b3", edge: "#e0c486", deep: 14, over: lake, every: 60, item: (x, _y, n) => n % 3 === 0
    ? duck(x, 23)
    : cone(x, LAYER + 11, ICE[n % ICE.length]!, n % 2 ? ICE[(n + 2) % ICE.length] : undefined) },
  /* August: Kornfeld mit Sonnenblumen. */
  { layer: "#ecd27a", edge: "#cfae4a", grass: "#d9b64f", every: 80, item: (x, y) =>
    `<path d="M${x} ${y + 2}V${y - 18}" stroke="#5f9a3e" stroke-width="2.4"/>${circle(x, y - 22, 9, "#ffc94a")}${circle(x, y - 22, 4, "#8a5a2b")}` },
  /* September: Gras mit Äpfeln. */
  { ...meadow, every: 62, item: (x, y, n) =>
    circle(x, y - 6, 7, n % 3 ? "#f4584f" : "#9fcf5a") + `<path d="M${x} ${y - 13}l2 -5" stroke="#6b4a2b" stroke-width="2"/>` + leaf(x + 6, y - 16, n, "#6fa04c", .55) },
  /* Oktober: bunter Laubhaufen, ab und zu ein Kürbis. */
  { layer: "#eaa257", edge: "#c97a34", every: 30, item: (x, y, n) => n % 9 === 4
    ? `<ellipse cx="${x}" cy="${y - 8}" rx="13" ry="10" fill="#ffa53c" stroke="#d67a1f" stroke-width="1.4"/><path d="M${x} ${y - 18}v-5" stroke="#5f7a2e" stroke-width="3"/>`
    : leaf(x, y - 4 - rnd(n) * 6, n, ["#f4584f", "#ffc94a", "#d67a1f", "#b5502f"][n % 4]!) },
  /* November: braunes Laub und Laternen — Sankt Martin. Die Laterne ist die aus
     der Kita: eine Papierdose mit Bügel und einem Stern im Licht, an einem
     Faden von oben, damit sie keine Kugel und kein Apfel ist. */
  { layer: "#b98a5e", edge: "#8f6440", every: 34, item: (x, y, n) => n % 5 === 2
    ? lantern(x, 22, ["#ffa53c", "#ffd76a", "#f4584f"][n % 3]!)
    : leaf(x, y - 3 - rnd(n) * 5, n, ["#8a5a2b", "#a66a36", "#c9743a"][n % 3]!) },
  /* Dezember: Weihnachten im Schnee — Tanne, Sternplätzchen, Geschenk,
     Herzplätzchen, immer in dieser Folge, und alles teilt sich Gold, damit es
     eins ist und kein Wimmelbild. Der Schnee liegt tiefer und alles ist etwas größer
     als in den anderen Monaten: eine Tanne braucht die Höhe, und an der Wand
     müssen die Plätzchen noch Plätzchen sein. */
  { ...snow, deep: 10, every: 64, item: (x, y, n) =>
    `<g transform="translate(${x} ${LAYER + 12}) scale(1.2) translate(${-x} ${-y})">${[tree, cookie, gift, heart][n % 4]!(x, y, n)}</g>` },
];

/** The strip for the month an ISO date falls in, as one SVG. */
export function saum(date: string): string {
  const month = months[Number(date.slice(5, 7)) - 1]!;
  const layer = LAYER + (month.deep ?? 0);
  let edge = `M0 0H${W}V${layer}`;
  for (let x = W, n = 0; x > 0; x -= 36, n++) edge += `Q${x - 18} ${(layer + 6 + rnd(n) * 10).toFixed(1)} ${x - 36} ${layer}`;
  let grass = "";
  if (month.grass) for (let x = 4, n = 0; x < W; x += 9, n++)
    grass += `M${x} ${LAYER - 2}l${(rnd(n) * 6 - 3).toFixed(1)} ${(-(8 + rnd(n + 7) * 8)).toFixed(1)}`;
  let items = "";
  for (let x = 20, n = 0; x < W; x += month.every * (.7 + rnd(n) * .6), n++)
    items += month.item(Math.round(x), layer + 2 + Math.round(rnd(n + 3) * 4), n);
  return `<svg viewBox="0 0 ${W} ${SAUM_H}" preserveAspectRatio="xMidYMin slice" aria-hidden="true">` +
    `<path d="${edge}Z" fill="${month.layer}" stroke="${month.edge}" stroke-width="1.4" transform="translate(0 ${SKY - 4})"/>` +
    (month.over ? `<g transform="translate(0 ${SKY - 4})">${month.over}</g>` : "") +
    (grass ? `<path d="${grass}" stroke="${month.grass}" stroke-width="1.8" stroke-linecap="round" fill="none" transform="translate(0 ${SKY - 4})"/>` : "") +
    `<g transform="translate(0 ${SKY - 4})">${items}</g></svg>`;
}
