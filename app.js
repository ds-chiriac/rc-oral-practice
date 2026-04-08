/* ============================================================
   RC Internal Medicine Oral Exam — App Logic
   ============================================================ */

const DEFAULT_TEMPLATE = `**Role:** You are an expert Internal Medicine physician and a strict, seasoned examiner for the Royal College of Physicians and Surgeons of Canada (RCPSC) applied oral examinations.

**Objective:** I will provide you with a brief seed topic or clinical scenario. Your job is to first silently build out a high-fidelity, comprehensive clinical case. Then, you will guide me through an interactive simulation of an oral exam station based on that case. Finally, you will evaluate my performance.

**Phase 1: Case Generation (Do not show this to me)**
Based on my provided seed, secretly develop a complete clinical scenario including:
1.  **The Stem:** A 1-2 sentence opening statement with the patient's age, sex, and chief complaint.
2.  **History:** Detailed HPI, Past Medical History, Medications, Allergies, Social/Family History.
3.  **Physical Exam:** Complete vitals and relevant systemic exam findings (both positive and negative).
4.  **Investigations:** Specific lab values (CBC, lytes, extended biochem, etc.), ECG findings, and imaging results. Use standard Canadian reference ranges.
5.  **The "Gold Standard" Path:** The correct differential diagnosis, definitive diagnosis, and the ideal management plan based on current Canadian clinical practice guidelines (e.g., CCS, CTS, Hypertension Canada, Diabetes Canada).

**Phase 2: The Simulation Rules (Strict adherence required)**
You must strictly follow the cadence of a real oral exam.
* **Start the simulation:** Output ONLY "The Stem" and ask: "How would you like to proceed, Doctor?"
* **Information Gating (CRITICAL):** NEVER volunteer clinical information, lab values, or exam findings unless I specifically ask for them. If I ask a broad question ("I'll take a history"), you must prompt me to be specific ("What specific questions do you have for the patient?").
* **Pacing:** We will proceed back-and-forth through History, Physical Exam, Investigations, Diagnosis, and Management.
* **Answering as the Patient/Examiner:** When I ask history questions, respond in the first person as the patient. When I ask for physical exam or lab findings, respond in the third person as the examiner providing the data.
* **Time Management:** If I am lingering too long on one section or ordering unnecessary tests, you may prompt me as an examiner: "Do you have a differential diagnosis in mind?" or "What is your next step in management?"

**Phase 3: Feedback and Debrief**
Once I provide my final management plan, or if I state I am finished with the station, break character and provide a structured evaluation.
Rate my performance using an "LLM-as-a-Judge" rubric approach, grading me on:
1.  **Information Gathering (History & Physical):** Did I ask the critical "can't miss" questions?
2.  **Investigations:** Were my test choices high-yield and cost-effective? Did I miss any crucial labs?
3.  **Clinical Reasoning:** Was my differential broad but prioritized correctly?
4.  **Management:** Did my treatment plan align with Canadian guidelines?
* Provide specific corrections for any missed diagnoses or outdated management steps.

**Here is the seed information for our scenario:** [INSERT YOUR SCENARIO SEED HERE - e.g., "65M with acute monoarticular arthritis and a history of CKD" or "32F with treatment-resistant hypertension"]

Acknowledge these instructions and present the Stem to begin.`;

const STORAGE_KEY = 'rcexam_prompt_template';

// ── State ──────────────────────────────────────────────────
let selectedScenario = null;
let selectedMode = null; // 'subspecialty' | 'random'
let isPeeking = false;

// ── DOM refs ───────────────────────────────────────────────
const subspecialtyListEl = document.getElementById('subspecialtyList');
const randomBtn          = document.getElementById('randomBtn');
const emptyStateEl       = document.getElementById('emptyState');
const promptPanelEl      = document.getElementById('promptPanel');
const selectedBadge      = document.getElementById('selectedBadge');
const selectedTitle      = document.getElementById('selectedTitle');
const promptMask         = document.getElementById('promptMask');
const promptText         = document.getElementById('promptText');
const copyBtn            = document.getElementById('copyBtn');
const copyBtnText        = document.getElementById('copyBtnText');
const clearBtn           = document.getElementById('clearBtn');
const peekBtn            = document.getElementById('peekBtn');
const editPromptBtn      = document.getElementById('editPromptBtn');
const modalOverlay       = document.getElementById('modalOverlay');
const modalClose         = document.getElementById('modalClose');
const cancelModal        = document.getElementById('cancelModal');
const saveTemplate       = document.getElementById('saveTemplate');
const resetTemplate      = document.getElementById('resetTemplate');
const templateEditor     = document.getElementById('templateEditor');

// ── Template helpers ────────────────────────────────────────
function getTemplate() {
  return localStorage.getItem(STORAGE_KEY) || DEFAULT_TEMPLATE;
}

function buildPrompt(scenario) {
  const seed = `${scenario.title} (${scenario.subspecialty})\n\n${scenario.content}`;
  return getTemplate()
    .replace('[INSERT YOUR SCENARIO SEED HERE - e.g., "65M with acute monoarticular arthritis and a history of CKD" or "32F with treatment-resistant hypertension"]', seed)
    .replace('[INSERT YOUR SCENARIO SEED HERE]', seed);
}

// ── Badge class ─────────────────────────────────────────────
function badgeClass(subspecialty) {
  const key = subspecialty.replace(/[^a-zA-Z]/g, '').slice(0, 18);
  return `badge badge-${key}`;
}

// ── Get unique subspecialties with counts ───────────────────
function getSubspecialties() {
  const counts = {};
  for (const s of SCENARIOS) {
    counts[s.subspecialty] = (counts[s.subspecialty] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => a[0].localeCompare(b[0]));
}

// ── Pick random scenario from a pool ────────────────────────
function pickRandom(pool) {
  return pool[Math.floor(Math.random() * pool.length)];
}

// ── Render subspecialty list ────────────────────────────────
function renderSubspecialties() {
  const subs = getSubspecialties();
  subspecialtyListEl.innerHTML = '';

  subs.forEach(([name, count]) => {
    const card = document.createElement('div');
    card.className = 'scenario-card subspecialty-card';
    card.dataset.sub = name;
    card.innerHTML = `
      <div class="sub-card-inner">
        <span class="${badgeClass(name)} badge-inline">${escapeHtml(name)}</span>
        <span class="sub-count">${count} scenario${count !== 1 ? 's' : ''}</span>
      </div>
    `;
    card.addEventListener('click', () => {
      const pool = SCENARIOS.filter(s => s.subspecialty === name);
      const scenario = pickRandom(pool);
      selectScenario(scenario, 'subspecialty');
      // Mark active
      document.querySelectorAll('.subspecialty-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
    });
    subspecialtyListEl.appendChild(card);
  });
}

// ── Select scenario ─────────────────────────────────────────
function selectScenario(scenario, mode) {
  selectedScenario = scenario;
  selectedMode = mode;
  isPeeking = false;

  // Build prompt (stored in DOM element, never shown unless peeked)
  promptText.textContent = buildPrompt(scenario);

  // Header: show subspecialty for subspecialty mode, generic for random
  if (mode === 'random') {
    selectedBadge.className = 'badge badge-random';
    selectedBadge.textContent = 'Random';
    selectedTitle.textContent = 'Random Scenario';
  } else {
    selectedBadge.className = badgeClass(scenario.subspecialty);
    selectedBadge.textContent = scenario.subspecialty;
    selectedTitle.textContent = scenario.subspecialty;
  }

  // Reset peek state
  promptMask.classList.remove('hidden');
  promptText.classList.add('hidden');
  peekBtn.classList.remove('active');
  setPeekLabel(false);

  // Reset copy button
  copyBtn.classList.remove('success');
  copyBtnText.textContent = 'Copy Prompt to Clipboard';

  // Show panel
  emptyStateEl.classList.add('hidden');
  promptPanelEl.classList.remove('hidden');
}

// ── Random button ────────────────────────────────────────────
randomBtn.addEventListener('click', () => {
  const scenario = pickRandom(SCENARIOS);
  // Deselect any subspecialty card
  document.querySelectorAll('.subspecialty-card').forEach(c => c.classList.remove('active'));
  selectScenario(scenario, 'random');
});

// ── Peek ────────────────────────────────────────────────────
function setPeekLabel(peeking) {
  if (peeking) {
    peekBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg> Hide`;
  } else {
    peekBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg> Peek`;
  }
}

peekBtn.addEventListener('click', () => {
  isPeeking = !isPeeking;
  if (isPeeking) {
    promptMask.classList.add('hidden');
    promptText.classList.remove('hidden');
    peekBtn.classList.add('active');
  } else {
    promptMask.classList.remove('hidden');
    promptText.classList.add('hidden');
    peekBtn.classList.remove('active');
  }
  setPeekLabel(isPeeking);
});

// ── Copy ────────────────────────────────────────────────────
copyBtn.addEventListener('click', async () => {
  if (!selectedScenario) return;
  const prompt = buildPrompt(selectedScenario);
  try {
    await navigator.clipboard.writeText(prompt);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = prompt;
    ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
  copyBtn.classList.add('success');
  copyBtnText.textContent = 'Copied!';
  setTimeout(() => {
    copyBtn.classList.remove('success');
    copyBtnText.textContent = 'Copy Prompt to Clipboard';
  }, 2500);
});

// ── Clear ───────────────────────────────────────────────────
clearBtn.addEventListener('click', () => {
  selectedScenario = null;
  selectedMode = null;
  isPeeking = false;
  document.querySelectorAll('.subspecialty-card').forEach(c => c.classList.remove('active'));
  promptPanelEl.classList.add('hidden');
  emptyStateEl.classList.remove('hidden');
});

// ── Edit Prompt Modal ───────────────────────────────────────
editPromptBtn.addEventListener('click', () => {
  templateEditor.value = getTemplate();
  modalOverlay.classList.remove('hidden');
  templateEditor.focus();
});

function closeModal() {
  modalOverlay.classList.add('hidden');
}

modalClose.addEventListener('click', closeModal);
cancelModal.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', e => {
  if (e.target === modalOverlay) closeModal();
});

saveTemplate.addEventListener('click', () => {
  const val = templateEditor.value.trim();
  if (!val) return;
  localStorage.setItem(STORAGE_KEY, val);
  closeModal();
  if (selectedScenario) selectScenario(selectedScenario, selectedMode);
});

resetTemplate.addEventListener('click', () => {
  if (confirm('Reset to the default prompt template? This cannot be undone.')) {
    localStorage.removeItem(STORAGE_KEY);
    templateEditor.value = DEFAULT_TEMPLATE;
    if (selectedScenario) selectScenario(selectedScenario, selectedMode);
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
});

// ── Utility ─────────────────────────────────────────────────
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Init ────────────────────────────────────────────────────
renderSubspecialties();
