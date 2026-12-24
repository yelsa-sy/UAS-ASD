/* =====================================================================
   app.js — Renderer Kanvas, Event UI, Timer, Hint BFS 3 Detik, & Animasi
   ===================================================================== */
(() => {
  "use strict";

  const L = window.LabirinASD;
  const HINT_DISPLAY_MS = 3000;
  const SLIDE_MS_PER_CELL = 55;
  const SLIDE_MAX_DURATION_MS = 1200;
  const FONT_MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Courier New", monospace';

  const state = {
    rows: 12,
    cols: 12,
    poolMode: "limited12", // "limited12" | "free500"
    poolIndex: 0,
    straightBias: 0.72,    // 0.72 (Lurus) | 0.45 (Berliku)
    activeSeed: L.LIMITED_SEED_POOL[0],
    rngCalls: 0,
    routeInfo: null,

    grid: [],
    startPos: { r: 0, c: 0 },
    finishPos: { r: 11, c: 11 },
    playerPos: { r: 0, c: 0 },
    visualPos: { r: 0, c: 0 },

    steps: 0,
    decisionNodesVisited: new Set(),
    allCellsVisited: new Set(),
    totalDecisionNodes: 0,
    stepHistory: [],

    isSliding: false,
    slideRafId: null,
    isWon: false,
    statusOpen: false,

    elapsedSeconds: 0,
    timerInterval: null,

    hintActive: false,
    hintTimeout: null,
    hintDeadline: 0,
    lastHintSec: 0,
    bfsPath: [],
    bfsCompressedSteps: 0,
    pulsePhase: 0
  };

  // Referensi elemen DOM
  const canvas = document.getElementById("mazeCanvas");
  const ctx = canvas.getContext("2d");
  const canvasWrapper = document.getElementById("canvasWrapper");

  const elTimer = document.getElementById("timerDisplay");
  const elBtnToggleStatus = document.getElementById("btnToggleStatus");
  const elStatusDrawer = document.getElementById("statusDrawer");

  const elBtnHintBFS = document.getElementById("btnHintBFS");
  const elHintBtnLabel = document.getElementById("hintBtnLabel");
  const elHintProgressFill = document.getElementById("hintProgressFill");

  const elWinModal = document.getElementById("winModal");
  const elWinSummary = document.getElementById("winSummary");
  const elAlgoModal = document.getElementById("algoModal");

  const isStartCell = (r, c) => r === state.startPos.r && c === state.startPos.c;
  const isFinishCell = (r, c) => r === state.finishPos.r && c === state.finishPos.c;

  function formatMMSS(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  function pickNextSeed() {
    if (state.poolMode === "limited12") {
      const seed = L.LIMITED_SEED_POOL[state.poolIndex % L.LIMITED_SEED_POOL.length];
      state.poolIndex = (state.poolIndex + 1) % L.LIMITED_SEED_POOL.length;
      return seed;
    }
    return Math.floor(Math.random() * 500) + 1;
  }

  function refreshBFS() {
    state.bfsPath = L.computeBFS(state.grid, state.rows, state.cols, state.playerPos, state.finishPos);
    state.bfsCompressedSteps = L.countCompressedStepsAlongPath(
      state.grid, state.rows, state.cols, state.bfsPath, state.finishPos
    );
  }

  function hideHintBFS() {
    if (state.hintTimeout !== null) {
      clearTimeout(state.hintTimeout);
      state.hintTimeout = null;
    }
    state.hintActive = false;
    state.hintDeadline = 0;
    state.lastHintSec = 0;
    elHintProgressFill.style.width = "0%";
    updateHintUI();
  }

  function showHintBFSFor3Seconds() {
    if (state.isWon) return;
    if (state.hintTimeout !== null) {
      clearTimeout(state.hintTimeout);
    }

    refreshBFS();
    state.hintActive = true;
    state.hintDeadline = performance.now() + HINT_DISPLAY_MS;
    state.lastHintSec = 3;
    elHintProgressFill.style.width = "100%";
    updateHintUI();
    updateStatusPanel();

    state.hintTimeout = setTimeout(() => {
      state.hintTimeout = null;
      state.hintActive = false;
      state.hintDeadline = 0;
      state.lastHintSec = 0;
      elHintProgressFill.style.width = "0%";
      updateHintUI();
    }, HINT_DISPLAY_MS);
  }

  function startTimer() {
    if (state.timerInterval !== null) clearInterval(state.timerInterval);
    elTimer.textContent = formatMMSS(state.elapsedSeconds);
    state.timerInterval = setInterval(() => {
      if (state.isWon) return;
      state.elapsedSeconds += 1;
      elTimer.textContent = formatMMSS(state.elapsedSeconds);
    }, 1000);
  }

  function generateNewMaze() {
    const seed = pickNextSeed();
    const prng = L.createSeededPRNG(seed);

    state.activeSeed = seed;
    state.grid = L.buildMazeWithPRNG(state.rows, state.cols, prng, state.straightBias);

    const routeInfo = L.pilihStartFinish(state.grid, state.rows, state.cols, prng);
    state.routeInfo = routeInfo;
    state.startPos = routeInfo.start;
    state.finishPos = routeInfo.finish;
    state.rngCalls = prng.getCalls();
    state.totalDecisionNodes = L.countTotalDecisionNodes(
      state.grid, state.rows, state.cols, state.startPos, state.finishPos
    );

    resetRoundState();
  }

  function resetRoundState() {
    if (state.slideRafId !== null) {
      cancelAnimationFrame(state.slideRafId);
      state.slideRafId = null;
    }

    state.isSliding = false;
    state.isWon = false;
    state.playerPos = { r: state.startPos.r, c: state.startPos.c };
    state.visualPos = { r: state.startPos.r, c: state.startPos.c };

    state.steps = 0;
    const startKey = L.keyOf(state.startPos.r, state.startPos.c);
    state.decisionNodesVisited = new Set([startKey]);
    state.allCellsVisited = new Set([startKey]);
    state.stepHistory = [{ r: state.startPos.r, c: state.startPos.c }];

    state.elapsedSeconds = 0;
    hideHintBFS();
    startTimer();
    refreshBFS();

    elWinModal.classList.remove("open");
    updateStatusPanel();
  }

  function updateHintUI() {
    elBtnHintBFS.disabled = state.isWon;
    elBtnHintBFS.classList.toggle("unlocked", !state.isWon);
    elBtnHintBFS.classList.toggle("active", state.hintActive && !state.isWon);

    if (state.hintActive && !state.isWon) {
      const sec = state.lastHintSec || 1;
      elHintBtnLabel.textContent = `Hint (${sec} dtk)`;
    } else {
      elHintBtnLabel.textContent = "Hint";
    }
  }

  function updateStatusPanel() {
    document.getElementById("statStart").textContent = `(${state.startPos.r}, ${state.startPos.c})`;
    document.getElementById("statFinish").textContent = `(${state.finishPos.r}, ${state.finishPos.c})`;
    document.getElementById("statPlayer").textContent = `(${state.playerPos.r}, ${state.playerPos.c})`;
    document.getElementById("statPlayerType").textContent = `Tipe: ${L.getCellTypeLabel(
      state.grid, state.rows, state.cols, state.playerPos.r, state.playerPos.c, state.startPos, state.finishPos
    )}`;

    document.getElementById("statSteps").textContent = String(state.steps);
    document.getElementById("statDecisionNodes").textContent =
      `${state.decisionNodesVisited.size} / ${state.totalDecisionNodes}`;
    document.getElementById("statAllCells").textContent =
      `${state.allCellsVisited.size} / ${state.rows * state.cols}`;

    const bfsCells = Math.max(0, state.bfsPath.length - 1);
    document.getElementById("statBfsDist").textContent =
      state.bfsPath.length > 0 ? `${bfsCells} sel` : "-";
    document.getElementById("statBfsSub").textContent =
      `Estimasi ~${state.bfsCompressedSteps} langkah lorong`;

    if (state.routeInfo) {
      const info = state.routeInfo;
      document.getElementById("statDifficulty").textContent =
        `Tingkat ${info.tier} (${info.jarakBFS} sel)`;
      document.getElementById("statDifficultySub").textContent =
        `Diam: ${info.diameter} | Detour: ${info.detourRatio.toFixed(1)}x | Area: ${Math.round(info.luasArea * 100)}%`;
    }

    document.getElementById("statRngMode").textContent =
      state.poolMode === "limited12" ? "Pool Terbatas (12 Pola)" : "Rentang Bebas (1-500)";
    document.getElementById("statRngDetail").textContent =
      `Seed: #${state.activeSeed} | Bias: ${Math.round(state.straightBias * 100)}% | random(): ${state.rngCalls}`;

    const histEl = document.getElementById("statHistory");
    histEl.innerHTML = "";
    const recent = state.stepHistory.slice(-24);
    recent.forEach((pt, idx) => {
      const chip = document.createElement("span");
      chip.className = `chip${idx === recent.length - 1 ? " current" : ""}`;
      chip.textContent = `(${pt.r},${pt.c})`;
      histEl.appendChild(chip);
    });
  }

  function triggerWallShake() {
    canvasWrapper.classList.remove("shake-feedback");
    void canvasWrapper.offsetWidth;
    canvasWrapper.classList.add("shake-feedback");
  }

  // Pergerakan Mode Lorong dengan durasi adaptif (diperlambat agar jelas terbaca)
  function attemptMove(dir) {
    if (state.isSliding || state.isWon) return;

    const openDirs = L.getOpenDirections(
      state.grid, state.rows, state.cols, state.playerPos.r, state.playerPos.c
    );
    if (!openDirs.includes(dir)) {
      triggerWallShake();
      return;
    }

    const segment = L.computeCorridorSegment(
      state.grid, state.rows, state.cols, state.playerPos.r, state.playerPos.c, dir, state.finishPos
    );
    if (segment.length === 0) return;

    state.isSliding = true;

    const originPos = { r: state.playerPos.r, c: state.playerPos.c };
    const totalDuration = Math.min(SLIDE_MAX_DURATION_MS, segment.length * SLIDE_MS_PER_CELL);
    const msPerCell = totalDuration / segment.length;
    let segIdx = 0;
    let startTime = null;

    function animateSlide(now) {
      if (!state.isSliding) {
        state.slideRafId = null;
        return;
      }

      if (startTime === null) startTime = now;

      const elapsed = Math.max(0, now - startTime);
      const exactIdx = elapsed / msPerCell;
      const currentStepIdx = Math.floor(exactIdx);
      const frac = exactIdx - currentStepIdx;

      while (segIdx <= Math.min(currentStepIdx, segment.length - 1)) {
        const p = segment[segIdx];
        state.allCellsVisited.add(L.keyOf(p.r, p.c));
        segIdx += 1;
      }

      if (currentStepIdx >= segment.length) {
        const dest = segment[segment.length - 1];
        state.playerPos = { r: dest.r, c: dest.c };
        state.visualPos = { r: dest.r, c: dest.c };
        state.steps += 1;
        state.stepHistory.push({ r: dest.r, c: dest.c });

        if (L.isDecisionNode(state.grid, state.rows, state.cols, dest.r, dest.c, state.startPos, state.finishPos)) {
          state.decisionNodesVisited.add(L.keyOf(dest.r, dest.c));
        }

        state.slideRafId = null;
        state.isSliding = false;
        refreshBFS();

        if (isFinishCell(dest.r, dest.c)) {
          state.isWon = true;
          if (state.timerInterval !== null) clearInterval(state.timerInterval);
          hideHintBFS();
          elWinSummary.textContent =
            `Selesai dalam ${formatMMSS(state.elapsedSeconds)} dengan ${state.steps} langkah `
            + `(${state.decisionNodesVisited.size} simpul keputusan, ${state.allCellsVisited.size} sel unik).`;
          elWinModal.classList.add("open");
        }

        updateStatusPanel();
        return;
      }

      const prev = currentStepIdx === 0 ? originPos : segment[currentStepIdx - 1];
      const next = segment[currentStepIdx];
      if (prev && next) {
        state.visualPos = {
          r: prev.r + (next.r - prev.r) * frac,
          c: prev.c + (next.c - prev.c) * frac
        };
      }

      state.slideRafId = requestAnimationFrame(animateSlide);
    }

    state.slideRafId = requestAnimationFrame(animateSlide);
  }

  /* -------------------------------------------------------------------
     RENDER KANVAS — TEMA MESIR KUNO
     ------------------------------------------------------------------- */
  let cssCanvasSize = 500;

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const size = Math.max(220, Math.floor(Math.min(rect.width, rect.height)));
    const dpr = window.devicePixelRatio || 1;
    cssCanvasSize = size;

    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawEgyptScenery(pad, cellSize) {
    const t = state.pulsePhase;
    ctx.save();

    for (let r = 1; r < state.rows - 1; r += 3) {
      for (let c = 1; c < state.cols - 1; c += 4) {
        if ((r * 7 + c * 3) % 5 !== 0) continue;
        if (isStartCell(r, c) || isFinishCell(r, c)) continue;

        const x = pad + (c + 0.5) * cellSize;
        const y = pad + (r + 0.5) * cellSize;
        const sway = Math.sin(t * 1.25 + r + c) * cellSize * 0.045;
        const h = Math.max(5, cellSize * 0.19);

        ctx.globalAlpha = 0.34;
        ctx.strokeStyle = "#79b86b";
        ctx.lineWidth = Math.max(1.2, cellSize * 0.035);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, y + h * 0.55);
        ctx.quadraticCurveTo(x + sway, y, x + sway * 1.5, y - h * 0.45);
        ctx.moveTo(x + sway * 0.35, y + h * 0.25);
        ctx.quadraticCurveTo(x - h * 0.35, y - h * 0.05, x - h * 0.48, y - h * 0.28);
        ctx.moveTo(x + sway * 0.6, y + h * 0.1);
        ctx.quadraticCurveTo(x + h * 0.35, y - h * 0.15, x + h * 0.48, y - h * 0.38);
        ctx.stroke();
      }
    }

    // Kumbang scarab mungil (dilewati jika bertepatan dengan Start / Finish)
    const sr = Math.min(state.rows - 2, 2);
    const sc = Math.min(state.cols - 2, 2);
    if (state.rows > 3 && state.cols > 3 && !isStartCell(sr, sc) && !isFinishCell(sr, sc)) {
      const x = pad + (sc + 0.5) * cellSize + Math.sin(t * 0.75) * cellSize * 0.16;
      const y = pad + (sr + 0.5) * cellSize + Math.cos(t * 1.1) * cellSize * 0.1;
      const scale = Math.max(0.55, Math.min(1, cellSize / 34));

      ctx.globalAlpha = 0.72;
      ctx.fillStyle = "#36b7a0";
      ctx.beginPath();
      ctx.ellipse(x, y, 4.2 * scale, 6 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#d8b45a";
      ctx.beginPath();
      ctx.arc(x, y - 5 * scale, 2.2 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#36b7a0";
      ctx.lineWidth = 1.1 * scale;
      ctx.beginPath();
      ctx.moveTo(x - 3 * scale, y - 1 * scale); ctx.lineTo(x - 6 * scale, y - 3 * scale);
      ctx.moveTo(x + 3 * scale, y - 1 * scale); ctx.lineTo(x + 6 * scale, y - 3 * scale);
      ctx.moveTo(x - 3 * scale, y + 2 * scale); ctx.lineTo(x - 6 * scale, y + 4 * scale);
      ctx.moveTo(x + 3 * scale, y + 2 * scale); ctx.lineTo(x + 6 * scale, y + 4 * scale);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawCellBadge(r, c, pad, cellSize, color, label) {
    const x = pad + c * cellSize;
    const y = pad + r * cellSize;
    const m = cellSize * 0.12;

    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.24;
    ctx.fillRect(x + m, y + m, cellSize - m * 2, cellSize - m * 2);

    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.font = `800 ${Math.max(10, Math.round(cellSize * 0.42))}px ${FONT_MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + cellSize / 2, y + cellSize / 2 + 1);
    ctx.restore();
  }

  function drawArrowHead(x, y, angle, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.7, -size * 0.65);
    ctx.lineTo(-size * 0.35, 0);
    ctx.lineTo(-size * 0.7, size * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawMazeFrame() {
    if (state.grid.length > 0) {
      state.pulsePhase += 0.08;

      // Perbarui progress bar & hitung mundur 3 detik Hint
      if (state.hintActive) {
        const remainMs = Math.max(0, state.hintDeadline - performance.now());
        elHintProgressFill.style.width = `${(remainMs / HINT_DISPLAY_MS) * 100}%`;
        const sec = Math.max(1, Math.ceil(remainMs / 1000));
        if (sec !== state.lastHintSec) {
          state.lastHintSec = sec;
          elHintBtnLabel.textContent = `Hint (${sec} dtk)`;
        }
      }

      const size = cssCanvasSize;
      const pad = 12;
      const drawArea = size - pad * 2;
      const cellSize = drawArea / state.cols;

      ctx.clearRect(0, 0, size, size);

      // Latar pasir gurun
      const sand = ctx.createLinearGradient(0, 0, size, size);
      sand.addColorStop(0, "#d9b477");
      sand.addColorStop(0.48, "#b88a50");
      sand.addColorStop(1, "#8a6035");
      ctx.fillStyle = sand;
      ctx.fillRect(0, 0, size, size);

      ctx.save();
      ctx.globalAlpha = 0.22;
      for (let i = 0; i < 150; i++) {
        const xx = (i * 73 + 19) % size;
        const yy = (i * 47 + 31) % size;
        ctx.fillStyle = i % 3 === 0 ? "#fff0bd" : "#70451e";
        ctx.beginPath();
        ctx.arc(xx, yy, 0.7 + (i % 3) * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Bibir cekungan batu pasir
      const pit = pad - 5;
      ctx.save();
      ctx.shadowColor = "rgba(34, 20, 8, 0.65)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 7;
      const frame = ctx.createLinearGradient(0, pit, size, size);
      frame.addColorStop(0, "#d6b078");
      frame.addColorStop(0.5, "#916337");
      frame.addColorStop(1, "#c49a60");
      ctx.fillStyle = frame;
      ctx.fillRect(pit, pit, drawArea + 10, drawArea + 10);
      ctx.restore();

      // Lantai lorong hijau tua berlumut
      ctx.save();
      const floor = ctx.createLinearGradient(pad, pad, size - pad, size - pad);
      floor.addColorStop(0, "#214a35");
      floor.addColorStop(0.5, "#102d22");
      floor.addColorStop(1, "#28543a");
      ctx.fillStyle = floor;
      ctx.fillRect(pad, pad, drawArea, drawArea);
      ctx.strokeStyle = "rgba(255, 224, 157, 0.85)";
      ctx.lineWidth = 2;
      ctx.strokeRect(pit + 1, pit + 1, drawArea + 8, drawArea + 8);
      ctx.restore();

      drawEgyptScenery(pad, cellSize);

      // Garis bantuan BFS (aktif 3 detik, tanpa titik percabangan & tanpa jejak pemain)
      if (state.hintActive && state.bfsPath.length > 1) {
        ctx.save();
        ctx.strokeStyle = "#facc15";
        ctx.shadowColor = "#facc15";
        ctx.shadowBlur = 10;
        ctx.lineWidth = Math.max(3, cellSize * 0.16);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.setLineDash([Math.max(5, cellSize * 0.24), Math.max(4, cellSize * 0.16)]);
        ctx.lineDashOffset = -(state.pulsePhase * 12);

        ctx.beginPath();
        state.bfsPath.forEach((pt, idx) => {
          const x = pad + (pt.c + 0.5) * cellSize;
          const y = pad + (pt.r + 0.5) * cellSize;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();

        const p0 = state.bfsPath[0];
        const p1 = state.bfsPath[1];
        const ax = pad + (p0.c + 0.5) * cellSize + (p1.c - p0.c) * cellSize * 0.36;
        const ay = pad + (p0.r + 0.5) * cellSize + (p1.r - p0.r) * cellSize * 0.36;
        drawArrowHead(
          ax, ay, Math.atan2(p1.r - p0.r, p1.c - p0.c), Math.max(6, cellSize * 0.22), "#facc15"
        );
      }

      // Penanda Start (S) dan Finish (F)
      drawCellBadge(state.startPos.r, state.startPos.c, pad, cellSize, "#27b58a", "S");
      drawCellBadge(state.finishPos.r, state.finishPos.c, pad, cellSize, "#e6a23c", "F");

      // Dinding batu pasir berlapis
      ctx.save();
      ctx.strokeStyle = "#392718";
      ctx.shadowColor = "rgba(0, 0, 0, 0.52)";
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2;
      ctx.lineWidth = Math.max(8, Math.min(16, cellSize * 0.31));
      ctx.lineCap = "square";
      ctx.lineJoin = "bevel";
      ctx.beginPath();

      for (let r = 0; r < state.rows; r++) {
        for (let c = 0; c < state.cols; c++) {
          const cell = state.grid[r][c];
          const x = pad + c * cellSize;
          const y = pad + r * cellSize;
          if (cell.walls.top) { ctx.moveTo(x, y); ctx.lineTo(x + cellSize, y); }
          if (cell.walls.right) { ctx.moveTo(x + cellSize, y); ctx.lineTo(x + cellSize, y + cellSize); }
          if (cell.walls.bottom) { ctx.moveTo(x, y + cellSize); ctx.lineTo(x + cellSize, y + cellSize); }
          if (cell.walls.left) { ctx.moveTo(x, y); ctx.lineTo(x, y + cellSize); }
        }
      }
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = "#b9874b";
      ctx.lineWidth = Math.max(4, Math.min(8, cellSize * 0.17));
      ctx.stroke();

      ctx.strokeStyle = "rgba(238, 202, 143, 0.72)";
      ctx.lineWidth = Math.max(1.3, Math.min(2.4, cellSize * 0.05));
      ctx.stroke();
      ctx.restore();

      // Panah arah terbuka di sekitar pemain saat diam
      if (!state.isSliding && !state.isWon) {
        const openDirs = L.getOpenDirections(
          state.grid, state.rows, state.cols, state.playerPos.r, state.playerPos.c
        );
        const pcx = pad + (state.playerPos.c + 0.5) * cellSize;
        const pcy = pad + (state.playerPos.r + 0.5) * cellSize;
        const offsetDist = cellSize * 0.34;

        openDirs.forEach((dir) => {
          const dx = L.DIRS[dir].dc;
          const dy = L.DIRS[dir].dr;
          drawArrowHead(
            pcx + dx * offsetDist,
            pcy + dy * offsetDist,
            Math.atan2(dy, dx),
            Math.max(4.5, cellSize * 0.14),
            "#42d6c4"
          );
        });
      }

      // Karakter pemain
      const px = pad + (state.visualPos.c + 0.5) * cellSize;
      const py = pad + (state.visualPos.r + 0.5) * cellSize;
      const radius = Math.max(5, cellSize * 0.25);

      ctx.save();
      ctx.shadowColor = "#e6b84a";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#fff0bd";
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#d9a441";
      ctx.stroke();
      ctx.restore();
    }

    requestAnimationFrame(drawMazeFrame);
  }

  /* -------------------------------------------------------------------
     EVENT LISTENER & INISIALISASI
     ------------------------------------------------------------------- */
  function setStatusDrawerOpen(open) {
    state.statusOpen = open;
    elStatusDrawer.classList.toggle("open", open);
    elBtnToggleStatus.classList.toggle("active", open);
    elBtnToggleStatus.setAttribute("aria-expanded", String(open));
    elBtnToggleStatus.textContent = open ? "Sembunyikan Status" : "Tampilkan Status";
    if (open) updateStatusPanel();
  }

  window.addEventListener("keydown", (e) => {
    const key = e.key;
    if (key === "Escape") {
      elAlgoModal.classList.remove("open");
      elWinModal.classList.remove("open");
      return;
    }

    if (elAlgoModal.classList.contains("open")) return;

    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) {
      e.preventDefault();
    }
    if (e.repeat) return;

    if (key === "ArrowUp" || key === "w" || key === "W") attemptMove("top");
    else if (key === "ArrowDown" || key === "s" || key === "S") attemptMove("bottom");
    else if (key === "ArrowLeft" || key === "a" || key === "A") attemptMove("left");
    else if (key === "ArrowRight" || key === "d" || key === "D") attemptMove("right");
  });

  elBtnToggleStatus.addEventListener("click", () => {
    setStatusDrawerOpen(!state.statusOpen);
  });

  elBtnHintBFS.addEventListener("click", showHintBFSFor3Seconds);

  document.querySelectorAll("#sizeSelector .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const newSize = Number(btn.dataset.size);
      if (newSize === state.rows) return;
      state.rows = newSize;
      state.cols = newSize;
      document.querySelectorAll("#sizeSelector .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      generateNewMaze();
    });
  });

  document.querySelectorAll("#poolSelector .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.pool;
      if (mode === state.poolMode) return;
      state.poolMode = mode;
      document.querySelectorAll("#poolSelector .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      generateNewMaze();
    });
  });

  document.querySelectorAll("#biasSelector .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const bias = Number(btn.dataset.bias);
      if (bias === state.straightBias) return;
      state.straightBias = bias;
      document.querySelectorAll("#biasSelector .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      generateNewMaze();
    });
  });

  document.getElementById("btnNewMaze").addEventListener("click", generateNewMaze);
  document.getElementById("btnResetPos").addEventListener("click", resetRoundState);

  document.getElementById("btnWinNewMaze").addEventListener("click", generateNewMaze);
  document.getElementById("btnWinReplay").addEventListener("click", resetRoundState);
  document.getElementById("btnWinShowStatus").addEventListener("click", () => {
    elWinModal.classList.remove("open");
    setStatusDrawerOpen(true);
    elStatusDrawer.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });

  document.getElementById("btnOpenAlgoModal").addEventListener("click", () => {
    elAlgoModal.classList.add("open");
  });
  document.getElementById("btnCloseAlgoModal").addEventListener("click", () => {
    elAlgoModal.classList.remove("open");
  });
  elAlgoModal.addEventListener("click", (e) => {
    if (e.target === elAlgoModal) elAlgoModal.classList.remove("open");
  });

  window.addEventListener("resize", resizeCanvas);

  // Inisialisasi
  if (ctx) {
    resizeCanvas();
    generateNewMaze();
    requestAnimationFrame(drawMazeFrame);
  }
})();