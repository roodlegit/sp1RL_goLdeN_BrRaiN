// main.js
// Front-end harness for SP1RL Golden Brain Codex

let lastRunDescriptor = null;
let lastRibbon = null;

function hashStringToUint32(str) {
  // simple deterministic hash (FNV-1a style-ish)
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function toHex8(u32) {
  return ("00000000" + u32.toString(16)).slice(-8);
}

function buildRun(seedPrompt, personaId) {
  const nowIso = new Date().toISOString();
  const hashBase = `${personaId}::${seedPrompt}::${nowIso}`;
  const h = hashStringToUint32(hashBase);
  const seedPromptHash = toHex8(h);

  const primeLoopZ = "10174369575431281"; // canonical Z
  const wobbleOmega = 0.000437;
  const goldenStep = 1.0 - (1.0 / ((1 + Math.sqrt(5)) / 2) ** 2); // 1 - 1/phi^2, just to vary
  // keep startLoopIndex small enough for safe integer
  const startLoopIndex = String(h % 100000000);
  const startBeatIndex = h % 437;
  const startZ = (h % 1000000) / 1000000;

  // Build ribbon as pseudo-random sequence in [0,1)
  const ribbonLength = 128;
  const ribbon = [];
  let lcg = h || 1;
  for (let i = 0; i < ribbonLength; i++) {
    // LCG
    lcg = (1664525 * lcg + 1013904223) >>> 0;
    ribbon.push((lcg & 0xffffffff) / 0x100000000);
  }

  const runDescriptor = {
    runId: `${personaId}-${nowIso}`,
    personaId,
    seedPromptHash,
    primeLoopZ,
    wobbleOmega,
    goldenStep,
    startBeatIndex,
    startLoopIndex,
    startZ,
    ribbonLength,
    compileTimestamp: nowIso,
  };

  return { runDescriptor, ribbon };
}

async function callDeliverable(runDescriptor, ribbon, focus) {
  const res = await fetch("/.netlify/functions/golden_brain_deliverable", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ runDescriptor, ribbon, focus }),
  });

  if (!res.ok) {
    let errText;
    try {
      const j = await res.json();
      errText = j.error || j.detail || JSON.stringify(j);
    } catch {
      errText = await res.text();
    }
    throw new Error(`Deliverable error: ${errText}`);
  }

  return res.json();
}

function initUI() {
  const personaIdInput = document.getElementById("personaId");
  const seedPromptInput = document.getElementById("seedPrompt");
  const compileRunBtn = document.getElementById("compileRunBtn");
  const runDescriptorOutput = document.getElementById("runDescriptorOutput");
  const ribbonOutput = document.getElementById("ribbonOutput");

  const focusSelect = document.getElementById("focusSelect");
  const generateDeliverableBtn = document.getElementById(
    "generateDeliverableBtn"
  );
  const deliverableMeta = document.getElementById("deliverableMeta");
  const filesList = document.getElementById("filesList");

  compileRunBtn.addEventListener("click", () => {
    const personaId = (personaIdInput.value || "").trim() || "N1Q.rood.su";
    const seedPrompt = (seedPromptInput.value || "").trim();

    if (!seedPrompt) {
      alert("Give the Golden Brain at least a one-line seed prompt.");
      return;
    }

    const { runDescriptor, ribbon } = buildRun(seedPrompt, personaId);
    lastRunDescriptor = runDescriptor;
    lastRibbon = ribbon;

    runDescriptorOutput.textContent = JSON.stringify(runDescriptor, null, 2);
    ribbonOutput.textContent =
      JSON.stringify(ribbon.slice(0, 32), null, 2) + "\n…";
  });

  generateDeliverableBtn.addEventListener("click", async () => {
    if (!lastRunDescriptor || !lastRibbon) {
      alert("Compile a run first, then ask for a deliverable.");
      return;
    }

    const focus = focusSelect.value;
    generateDeliverableBtn.disabled = true;
    generateDeliverableBtn.textContent = "Generating…";

    deliverableMeta.textContent = "";
    filesList.innerHTML = "";

    try {
      const result = await callDeliverable(
        lastRunDescriptor,
        lastRibbon,
        focus
      );

      const meta = {
        deliverable_type: result.deliverable_type,
        description: result.description,
        file_count: Array.isArray(result.files) ? result.files.length : 0,
      };
      deliverableMeta.textContent = JSON.stringify(meta, null, 2);

      if (Array.isArray(result.files)) {
        result.files.forEach((f) => {
          const item = document.createElement("div");
          item.className = "file-item";

          const pathEl = document.createElement("div");
          pathEl.className = "file-path";
          pathEl.textContent = f.path || "(no path)";

          const previewEl = document.createElement("div");
          previewEl.className = "file-preview";
          const content = typeof f.content === "string" ? f.content : "";
          previewEl.textContent =
            content.length > 500
              ? content.slice(0, 500) + " …"
              : content || "(empty)";

          item.appendChild(pathEl);
          item.appendChild(previewEl);
          filesList.appendChild(item);
        });
      }
    } catch (err) {
      console.error(err);
      deliverableMeta.textContent = JSON.stringify(
        { error: err.message || String(err) },
        null,
        2
      );
    } finally {
      generateDeliverableBtn.disabled = false;
      generateDeliverableBtn.textContent = "Generate Deliverable Bundle";
    }
  });
}

document.addEventListener("DOMContentLoaded", initUI);