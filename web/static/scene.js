// The agency, drawn as a cutaway building. Each framework has a room, lit while it is in use.
// People and dragons keep their own colours in every theme; the building uses --scene-* from style.css.

const person = (x, y, { skin, hair, coat, extra = "" }) => `
  <g transform="translate(${x} ${y})">
    <path d="M-23 52C-23 22-13 13 0 13s23 9 23 39z" fill="${coat}"/>
    <path d="M6 14c11 3 17 14 17 38H9z" fill="#0002"/>
    <circle cy="-3" r="16" fill="${skin}"/><path d="${hair[1]}" fill="${hair[0]}"/>
    <circle cx="-5" cy="-2" r="1.9" fill="#1b1b1b"/><circle cx="6" cy="-2" r="1.9" fill="#1b1b1b"/>
    <path d="M-4 5q5 4 9 0" stroke="#1b1b1b" stroke-width="1.6" fill="none" stroke-linecap="round"/>${extra}
  </g>`;

export const dragon = (body = "#21A98D", dark = "#12826C") => `
  <path d="M34 60C8 70-14 56-20 34c10 12 24 14 50 8z" fill="${dark}"/><path d="M-20 34l-9-4 4-9 9 6z" fill="#FEAA02"/>
  <path d="M22 54c0-16 16-24 32-22 8-4 8-20 20-26 14-7 32 0 36 10 3 8-8 13-20 12-4 14-6 40-34 42-20 1-34-4-34-16z" fill="${body}"/>
  <path d="M34 62c10 5 30 4 38-10 5-9 6-18 8-24 6 1 8 0 10 0-4 14-6 40-34 42-8 0-16-2-22-8z" fill="#FFD27D"/>
  <path d="M76 7l-9-13 15 8zM86 3l-3-13 10 12z" fill="${dark}"/>
  <circle cx="92" cy="13" r="4.2" fill="#fff"/><circle cx="93.5" cy="13" r="2.3" fill="#13111F"/>
  <path d="M96 24q6 1 10-3" stroke="${dark}" stroke-width="2" fill="none" stroke-linecap="round"/>
  <path class="wing" d="M54 42C46 8 22-12-6-14c10 8 11 16 9 22 11-4 18 2 18 10 10-5 16 0 17 8 6-2 12 4 16 16z" fill="${dark}"/>`;

const room = (id, x, y, w, h, sign, inside, closed = "Not used") => `
  <g class="room" data-room="${id}"><rect class="wall" x="${x}" y="${y}" width="${w}" height="${h}"/>
    <g class="who">${inside}</g>
    <text class="sign" x="${x + 14}" y="${y + 24}">${sign}</text>
    <text class="closed" x="${x + w / 2}" y="${y + h / 2 + 12}" text-anchor="middle">${closed}</text>
    <rect class="ring" x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${h - 6}"/></g>`;

const desk = (x, y, w) => `<path d="M${x} ${y}h${w}v9H${x}z" fill="var(--scene-wood)"/><path d="M${x + 7} ${y + 9}h9v26h-9zM${x + w - 16} ${y + 9}h9v26h-9z" fill="var(--scene-wood-dark)"/>`;
const APPLICANT = {
  greta: { skin: "#e9b48f", hair: ["#d9dcdc", "M-17-5C-18-24 17-24 17-5 9-13-6-14-17-5z"], coat: "#6b4a3a", extra: '<path d="M-12 24h24v26h-24z" fill="#3c2a21"/>' },
  milo: { skin: "#a86b45", hair: ["#2b1a12", "M-16-7C-20-14 20-14 16-7z"], coat: "#f3f1ea", extra: '<path d="M-15-10c-9-3-7-17 3-15 3-9 21-9 24 0 10-2 12 12 3 15z" fill="#fff"/>' },
  ash: { skin: "#f0d2c0", hair: ["#1f1a22", "M-17-3C-18-22 17-22 17-3 12-12 2-9 0-14-2-9-12-12-17-3z"], coat: "#5c1530", extra: '<path d="M-19 52L-25 8l14 8zM19 52L25 8l-14 8z" fill="#2c0a18"/>' },
};
APPLICANT.custom = { skin: "#c98d66", hair: ["#ff6a3d", "M-17-2C-20-26 20-26 17-2 10-14-8-15-17-2z"], coat: "#2c6fb0" };

export function drawScene(applicant = "greta") {
  const map = [[430, 178], [500, 196], [566, 172], [566, 218], [634, 196]];
  return `<svg viewBox="0 0 1000 476" role="img" aria-label="A cutaway drawing of the agency building">
    <circle cx="905" cy="64" r="30" fill="var(--scene-moon)"/><path d="M-1500 270C-900 210-400 330 0 300C140 236 220 290 330 250S640 260 760 236s160 20 240-6C1500 200 2000 290 2500 250v226H-1500z" fill="var(--scene-hill)"/>
    <path d="M-1500 372h4000v104h-4000z" fill="var(--scene-ground)"/><path d="M-1500 366h4000v9h-4000z" fill="var(--scene-grass)"/>
    <path d="M208 146L462 26l254 120z" fill="var(--scene-roof)"/><path d="M462 26l254 120h-60L440 37z" fill="var(--scene-roof-dark)"/>
    <path d="M226 144h472v322H226z" fill="var(--scene-frame)"/>
    <path d="M720 150h64v222h-64z" fill="var(--scene-roof-dark)"/><path d="M706 142h92v12h-92z" fill="var(--scene-wood)"/>
    <text x="752" y="136" text-anchor="middle" fill="#fff" font-size="14" font-weight="600">Launch pad</text>
    ${room("boss", 372, 74, 180, 68, "Boss", person(498, 99, { skin: "#8a5636", hair: ["#111", "M-17-4C-17-23 17-23 17-4 8-12-8-12-17-4z"], coat: "#24324f", extra: '<path d="M-3 15h6l2 24-5 6-5-6z" fill="#ff6a3d"/>' }))}
    ${room("map", 236, 152, 452, 98, "Steps: LangGraph", `
      <path d="M${map[0]}L${map[1]}L${map[2]}L${map[4]}M${map[1]}L${map[3]}L${map[4]}" fill="none" stroke="#0B7560" stroke-width="4"/>
      ${map.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10" fill="#fff" stroke="#0B7560" stroke-width="4"/>`).join("")}`, "Not used: the order is ordinary code")}
    ${room("clerk", 236, 258, 222, 108, "AI: Pydantic AI", person(352, 302, { skin: "#f0c4a0", hair: ["#7a3414", "M-18 2C-22-26 22-26 18 2 14-12 0-10-6-14-8-8-14-8-18 2z"], coat: "#D41A75" }) + desk(286, 340, 132) + '<path d="M298 322h34v18h-34z" fill="#fff"/><path d="M303 328h22M303 333h16" stroke="#8aa" stroke-width="2"/>')}
    ${room("specialist", 466, 258, 222, 108, "AI: LangChain", person(582, 302, { skin: "#d9a066", hair: ["#26231f", "M-17-1C-19-24 19-24 17-1 14-11-10-13-17-1z"], coat: "#581CF9", extra: '<g fill="none" stroke="#222" stroke-width="2"><circle cx="-6" cy="-2" r="5"/><circle cx="7" cy="-2" r="5"/></g>' }) + desk(516, 340, 132) + '<path d="M612 320h28v20h-28z" fill="#d44520"/><path d="M620 320v-6h12v6" fill="none" stroke="#7b1f0a" stroke-width="3"/>')}
    ${room("vault", 236, 378, 452, 82, "History: Temporal", `<g transform="translate(24 0)"><path d="M400 442l62-9 62 9v-42l-62-8-62 8z" fill="#fff"/><path d="M462 392v41" stroke="#b9a16a" stroke-width="3"/><path d="M394 444l68-10 68 10v7H394z" fill="#C97A00"/></g><text class="count" x="572" y="430" font-size="17" font-weight="700" fill="#3b2c05"></text>`, "Not used: no history is kept")}
    <g class="applicant">${person(130, 320, APPLICANT[applicant] || APPLICANT.custom)}</g>
    <g class="dragons"></g>
  </svg>`;
}

const HAS = { clerk: "pydantic_ai", specialist: "langchain", map: "langgraph", vault: "temporal" };

function busyRoom(view, arch) {
  if (!view || !["working", "waiting"].includes(view.case.status)) return null;
  if (view.case.status === "waiting") return "boss";
  const last = view.trace.findLast((t) => !["you", "office"].includes(t.layer));
  if (!last) return null;
  if (last.stage === "ask_boss" || last.stage === "phone_boss" || last.stage === "boss_decision") return "boss";
  if (last.layer === "langgraph") return "map";
  if (last.layer === "langchain") return "specialist";
  if (last.layer === "pydantic_ai") return "clerk";
  if (last.stage === "investigate") return ["clerk", "specialist", "map", "vault"].find((r) => arch.frameworks.includes(HAS[r])) || "clerk";
  return arch.frameworks.includes("langgraph") ? "map" : null;
}

// Repaint from the latest facts. Nothing here decides anything; it only shows state.
export function lightScene(sky, arch, view, office) {
  const powered = office?.alive ?? true;
  sky.classList.toggle("dark", !powered);
  const busy = powered ? busyRoom(view, arch) : null;
  for (const el of sky.querySelectorAll(".room")) {
    const id = el.dataset.room;
    const present = id === "boss" || arch.frameworks.includes(HAS[id]) || (id === "clerk" && !arch.frameworks.some((f) => f === "langchain" || f === "pydantic_ai"));
    // The Temporal server is a different process, so its lamp survives an office power cut.
    el.classList.toggle("lit", present && (powered || id === "vault"));
    el.classList.toggle("shut", !present);
    el.classList.toggle("busy", id === busy);
  }
  const plainClerk = !arch.frameworks.includes("pydantic_ai");
  sky.querySelector('[data-room="clerk"] .sign').textContent = plainClerk ? "By hand" : "AI: Pydantic AI";
  const pages = view?.history?.events.length;
  sky.querySelector(".count").textContent = pages ? `${pages} entries` : "";

  const flying = sky.querySelector(".dragons");
  const count = Math.min(view?.shipments.length || 0, 4);
  while (flying.children.length > count) flying.lastChild.remove();
  while (flying.children.length < count) {
    const n = flying.children.length;
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.innerHTML = n ? dragon("#F75153", "#BC2A2D") : dragon();
    g.classList.add("dragon-out");
    g.style.transform = "translate(720px,96px) scale(.6)";
    flying.append(g);
    g.getBoundingClientRect();
    g.style.transform = `translate(${842 - (n % 2) * 24}px,${168 + n * 96}px) scale(1)`;
  }
}
