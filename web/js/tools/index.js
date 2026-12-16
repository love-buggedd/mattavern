// Tools tab: a list of tools on the left, the open tool on the right.
import { esc, icon } from "../util.js";
import * as wheel from "./wheel.js";
import * as dice from "./dice.js";
import * as number from "./number.js";
import * as teams from "./teams.js";
import * as timer from "./timer.js";
import * as notes from "./notes.js";

export const TOOLS = [
  {
    id: "wheel",
    name: "Wheel picker",
    desc: "Spin to choose between options",
    icon: "wheel",
    keywords: ["spinner", "random", "decide"],
    mod: wheel,
  },
  {
    id: "dice",
    name: "Dice & coin",
    desc: "Roll any dice or flip a coin",
    icon: "dice",
    keywords: ["d20", "roll", "coin flip"],
    mod: dice,
  },
  {
    id: "number",
    name: "Random number",
    desc: "Numbers in any range, no repeats",
    icon: "hash",
    keywords: ["rng", "generator", "random"],
    mod: number,
  },
  {
    id: "teams",
    name: "Team maker",
    desc: "Split names into teams or pick someone",
    icon: "users",
    keywords: ["split", "groups", "picker", "choose"],
    mod: teams,
  },
  {
    id: "timer",
    name: "Timer",
    desc: "Stopwatch with laps and a countdown",
    icon: "timer",
    keywords: ["stopwatch", "countdown", "clock", "alarm"],
    mod: timer,
  },
  {
    id: "notes",
    name: "Notes",
    desc: "A scratchpad saved in your browser",
    icon: "note",
    keywords: ["notepad", "text", "write"],
    mod: notes,
  },
];

export function buildToolsTab() {
  const tab = document.createElement("div");
  tab.className = "page tools-page";
  tab.innerHTML = `
    <div class="page-head">
      <h1>Tools</h1>
      <p>Small helpers for deciding, counting and keeping track.</p>
    </div>
    <div class="tools-layout">
      <nav class="tool-list" aria-label="Tools">
        ${TOOLS.map(
          (t) => `
          <button class="tool-item" data-tool="${t.id}">
            <span class="tool-icon">${icon(t.icon, 20)}</span>
            <span class="tool-text"><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></span>
          </button>`,
        ).join("")}
      </nav>
      <section class="tool-panel">
        ${TOOLS.map((t) => `<div class="tool-pane" data-pane="${t.id}" hidden><h2 class="tool-title">${icon(t.icon, 20)} ${esc(t.name)}</h2><div class="tool-mount"></div></div>`).join("")}
      </section>
    </div>`;

  const mounted = new Set();
  let currentTool = null;

  function select(id) {
    const tool = TOOLS.find((t) => t.id === id) || TOOLS[0];
    currentTool = tool.id;
    tab
      .querySelectorAll(".tool-item")
      .forEach((b) => b.classList.toggle("active", b.dataset.tool === tool.id));
    tab.querySelectorAll(".tool-pane").forEach((p) => (p.hidden = p.dataset.pane !== tool.id));
    if (!mounted.has(tool.id)) {
      mounted.add(tool.id);
      tool.mod.mount(tab.querySelector(`[data-pane="${tool.id}"] .tool-mount`));
    }
  }

  return {
    el: tab,
    select,
    current: () => currentTool,
    // Clicking a tool goes through the router so links and Back work.
    bind(onPick) {
      tab
        .querySelectorAll(".tool-item")
        .forEach((b) => b.addEventListener("click", () => onPick(b.dataset.tool)));
    },
  };
}
