// The page is complete without a backend. This file finds one, connects to it, and says so when there is none.
import { api, backend, esc, live } from "./util.js";
import { KEYS } from "./config.js";
import { ROOT } from "./kit/address.js";
import { get, set } from "./kit/saved.js";

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const button = document.getElementById("backend-button"), dialog = document.getElementById("backend-dialog");
const lamps = document.getElementById("lamps"), office = document.getElementById("lamp-office"), temporal = document.getElementById("lamp-temporal");
let stream, retry, version, onChange = () => {}, onNewVersion = () => {};

/** "1997", "localhost:1997" and "http://localhost:1997/" all mean the same thing. */
export function readAddress(text) {
  let address = text.trim();
  if (/^\d+$/.test(address)) address = `localhost:${address}`;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(address)) address = `http://${address}`;
  const url = new URL(address);
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname) throw new Error("not a web address");
  return url.origin + url.pathname.replace(/\/+$/, "");
}

const short = (base) => base.replace(/^https?:\/\//, "");
const command = () => (LOCAL.test(location.hostname) ? "./backend" : `./backend --allow ${location.origin}`);

async function isOurs(base) {
  const response = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(60000), cache: "no-store" });
  if ((await response.json()).app !== "dragon-adoption-agency") throw new Error("Something else answered at that address.");
}

function paint() {
  const on = backend.connected;
  button.textContent = on ? "Connected" : "Connect";
  button.ariaLabel = on ? `Connected to ${short(backend.base)}` : "Connect a backend";
  button.classList.toggle("on", on);
  lamps.hidden = !on;
  if (on) {
    office.classList.toggle("on", !!live.office?.alive); office.textContent = live.office?.alive ? "Office open" : "Office dark";
    temporal.classList.toggle("on", live.temporal); temporal.textContent = live.temporal ? "Temporal on" : "Temporal off";
  }
  dispatchEvent(new Event("agency-live"));
}

const here = () => ROOT.href.replace(/\/$/, "");

function disconnect() {
  clearTimeout(retry);
  stream?.close();
  stream = version = undefined;
  const was = backend.connected;
  Object.assign(backend, { connected: false, base: null });
  Object.assign(live, { office: null, temporal: false });
  paint();
  if (was) onChange();
}

async function connect(base) {
  await isOurs(base);
  disconnect();
  Object.assign(backend, { connected: true, base });
  Object.assign(live, await api("state"));
  paint();
  await onChange();
  stream = new EventSource(`${base}/api/live`);
  stream.onmessage = (e) => {
    const state = JSON.parse(e.data);
    if (version && version !== state.version) return onNewVersion();
    version = state.version;
    Object.assign(live, { office: state.office, temporal: state.temporal });
    paint();
  };
  stream.onerror = () => { const lost = backend.base; disconnect(); keepTrying(lost); };
}

/** Only for an address that has worked, or that you typed: strangers reading the site are never probed for one. */
function keepTrying(base) {
  clearTimeout(retry);
  retry = setTimeout(() => connect(base).catch(() => keepTrying(base)), 1500);
}

function say(text, bad) {
  const status = dialog.querySelector(".status");
  status.innerHTML = text;
  status.classList.toggle("bad", !!bad);
}

export function openBackendDialog() {
  const saved = get(KEYS.backend);
  dialog.innerHTML = `<form><h2>${backend.connected ? "Backend connected" : "Connect a backend"}</h2>
    <p>You can read everything without one. A backend on your own computer runs the offices and the examples for real.</p>
    <ol><li>In the project folder, run <pre class="code" tabindex="0">${esc(command())}</pre></li>
    <li><label for="backend-address">Enter its address</label>
      <div class="row"><input id="backend-address" autofocus value="${esc(saved ? short(saved) : "localhost:1997")}" autocomplete="off" spellcheck="false"><button class="main">Connect</button></div></li></ol>
    <p class="status" role="status"></p>
    <div class="row end">${backend.connected && backend.base !== here() ? '<button type="button" data-off>Disconnect</button>' : ""}<button type="button" data-close>Close</button></div></form>`;
  if (backend.connected) say(`Connected to <code>${esc(short(backend.base))}</code>.`);
  dialog.showModal();
}

dialog.addEventListener("click", (e) => {
  if (e.target === dialog || e.target.closest("[data-close]")) dialog.close();
  if (e.target.closest("[data-off]")) { set(KEYS.backend, null); disconnect(); dialog.close(); }
});
dialog.addEventListener("submit", async (e) => {
  e.preventDefault();
  let base;
  try { base = readAddress(dialog.querySelector("input").value); } catch { return say("That is not an address. Try <code>localhost:1997</code>.", true); }
  const go = dialog.querySelector(".main");
  go.disabled = true;
  say("Connecting… If your browser asks to reach devices on your local network, allow it.");
  try {
    await connect(base);
    set(KEYS.backend, base);
    dialog.close();
  } catch (error) {
    say(error instanceof TypeError || error.name === "TimeoutError"
      ? `No answer from <code>${esc(short(base))}</code>. Check that the backend is running, that it was started with <code>${esc(command())}</code>, and that your browser allows this page to reach your local network. Safari blocks this from https pages, so use Chrome, Edge or Firefox there.`
      : esc(error instanceof SyntaxError ? "Something else answered at that address." : error.message), true);
  } finally { go.disabled = false; }
});
button.addEventListener("click", openBackendDialog);
addEventListener("click", (e) => { if (e.target.closest("[data-connect]")) openBackendDialog(); });

/** Use the saved address, or else the server this page came from, if that is a backend. */
export async function findBackend(handlers) {
  ({ onChange, onNewVersion } = handlers);
  paint();
  const saved = get(KEYS.backend);
  // The public site only serves files, so there is nothing to ask there
  if (!saved && location.hostname === "ai-frameworks.promptuary.in") return;
  try { await connect(saved || here()); } catch { if (saved) keepTrying(saved); }
}
