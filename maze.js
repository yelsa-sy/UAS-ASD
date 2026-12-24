/* =====================================================================
   labirin.js — Logika Murni ASD (Graf, PRNG, DFS, BFS, Mode Lorong)
   ===================================================================== */
(() => {
  "use strict";

  const LIMITED_SEED_POOL = [104, 117, 132, 148, 163, 179, 205, 224, 241, 268, 289, 312];

  const DIRS = {
    top:    { dr: -1, dc: 0,  opp: "bottom" },
    right:  { dr: 0,  dc: 1,  opp: "left"   },
    bottom: { dr: 1,  dc: 0,  opp: "top"    },
    left:   { dr: 0,  dc: -1, opp: "right"  }
  };
  const DIR_KEYS = ["top", "right", "bottom", "left"];

  // Kunci string untuk Set & Map karena objek { r, c } berbeda referensi di JS
  const keyOf = (r, c) => `${r},${c}`;

  // PRNG Mulberry32 dengan penghitung jumlah pemanggilan random()
  function createSeededPRNG(seedValue) {
    let a = seedValue >>> 0;
    let callCount = 0;

    return {
      random() {
        callCount += 1;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      },
      getCalls() {
        return callCount;
      }
    };
  }

  function getOpenDirections(grid, rows, cols, r, c) {
    const cell = grid[r][c];
    const open = [];
    for (const dir of DIR_KEYS) {
      if (!cell.walls[dir]) {
        const nr = r + DIRS[dir].dr;
        const nc = c + DIRS[dir].dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
          open.push(dir);
        }
      }
    }
    return open;
  }

  function getDegree(grid, rows, cols, r, c) {
    return getOpenDirections(grid, rows, cols, r, c).length;
  }

  function isDecisionNode(grid, rows, cols, r, c, startPos, finishPos) {
    if (r === startPos.r && c === startPos.c) return true;
    if (r === finishPos.r && c === finishPos.c) return true;
    const deg = getDegree(grid, rows, cols, r, c);
    return deg >= 3 || deg === 1;
  }

  function getCellTypeLabel(grid, rows, cols, r, c, startPos, finishPos) {
    if (r === startPos.r && c === startPos.c) return "Start";
    if (r === finishPos.r && c === finishPos.c) return "Finish";
    const deg = getDegree(grid, rows, cols, r, c);
    if (deg >= 3) return `Percabangan (derajat ${deg})`;
    if (deg === 1) return "Jalan Buntu";
    return "Lorong";
  }

  function countTotalDecisionNodes(grid, rows, cols, startPos, finishPos) {
    let total = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (isDecisionNode(grid, rows, cols, r, c, startPos, finishPos)) {
          total += 1;
        }
      }
    }
    return total;
  }

  // DFS Iteratif menggunakan Stack eksplisit untuk membangun perfect maze (1 rute)
  function buildMazeWithPRNG(rows, cols, prng, straightBias) {
    const grid = [];
    const visited = [];

    for (let r = 0; r < rows; r++) {
      const rowArr = [];
      const visArr = [];
      for (let c = 0; c < cols; c++) {
        rowArr.push({
          r,
          c,
          walls: { top: true, right: true, bottom: true, left: true }
        });
        visArr.push(false);
      }
      grid.push(rowArr);
      visited.push(visArr);
    }

    const startR = Math.floor(prng.random() * rows);
    const startC = Math.floor(prng.random() * cols);
    const stack = [{ r: startR, c: startC, lastDir: null }];
    visited[startR][startC] = true;

    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const candidates = [];

      for (const dir of DIR_KEYS) {
        const nr = top.r + DIRS[dir].dr;
        const nc = top.c + DIRS[dir].dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr][nc]) {
          candidates.push({ dir, nr, nc });
        }
      }

      if (candidates.length === 0) {
        stack.pop(); // Backtrack
        continue;
      }

      let chosen = null;
      const straight = top.lastDir
        ? candidates.find((item) => item.dir === top.lastDir)
        : null;

      if (straight && candidates.length > 1 && prng.random() < straightBias) {
        chosen = straight;
      } else {
        chosen = candidates[Math.floor(prng.random() * candidates.length)];
      }

      grid[top.r][top.c].walls[chosen.dir] = false;
      grid[chosen.nr][chosen.nc].walls[DIRS[chosen.dir].opp] = false;
      visited[chosen.nr][chosen.nc] = true;
      stack.push({ r: chosen.nr, c: chosen.nc, lastDir: chosen.dir });
    }

    return grid;
  }

  // 1x BFS dari satu sumber: hitung jarak, percabangan tengah, dan batas area jalur
  function infoPohonBFS(grid, rows, cols, sumber) {
    const startKey = keyOf(sumber.r, sumber.c);
    const queue = [sumber];
    let head = 0;

    const infoMap = new Map();
    infoMap.set(startKey, {
      r: sumber.r,
      c: sumber.c,
      jarak: 0,
      cabangTengah: 0,
      minR: sumber.r,
      maxR: sumber.r,
      minC: sumber.c,
      maxC: sumber.c
    });

    let terjauh = sumber;
    let jarakMaks = 0;

    while (head < queue.length) {
      const curr = queue[head++];
      const currInfo = infoMap.get(keyOf(curr.r, curr.c));
      const bukanSumber = curr.r !== sumber.r || curr.c !== sumber.c;
      const currCabang = bukanSumber && getDegree(grid, rows, cols, curr.r, curr.c) >= 3 ? 1 : 0;

      if (currInfo.jarak > jarakMaks) {
        jarakMaks = currInfo.jarak;
        terjauh = curr;
      }

      const cell = grid[curr.r][curr.c];
      for (const dir of DIR_KEYS) {
        if (cell.walls[dir]) continue;
        const nr = curr.r + DIRS[dir].dr;
        const nc = curr.c + DIRS[dir].dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;

        const nKey = keyOf(nr, nc);
        if (infoMap.has(nKey)) continue;

        infoMap.set(nKey, {
          r: nr,
          c: nc,
          jarak: currInfo.jarak + 1,
          cabangTengah: currInfo.cabangTengah + currCabang,
          minR: Math.min(currInfo.minR, nr),
          maxR: Math.max(currInfo.maxR, nr),
          minC: Math.min(currInfo.minC, nc),
          maxC: Math.max(currInfo.maxC, nc)
        });
        queue.push({ r: nr, c: nc });
      }
    }

    return { infoMap, terjauh, jarakMaks };
  }

  // Start & Finish acak memakai diameter 2x BFS + filter 3 tingkat + skor kesulitan
  function pilihStartFinish(grid, rows, cols, prng) {
    const totalSel = rows * cols;
    const ujungA = infoPohonBFS(grid, rows, cols, { r: 0, c: 0 }).terjauh;
    const infoDiam = infoPohonBFS(grid, rows, cols, ujungA);
    const ujungB = infoDiam.terjauh;
    const diameter = Math.max(1, infoDiam.jarakMaks);

    // Ambil K = 12 sel awal acak unik (partial shuffle)
    const semuaSel = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        semuaSel.push({ r, c });
      }
    }
    const jumlahSampel = Math.min(12, semuaSel.length);
    for (let i = 0; i < jumlahSampel; i++) {
      const j = i + Math.floor(prng.random() * (semuaSel.length - i));
      const tmp = semuaSel[i];
      semuaSel[i] = semuaSel[j];
      semuaSel[j] = tmp;
    }

    const minLangkahT1 = rows <= 12 ? 6 : 8;
    const minDetourT1 = rows <= 12 ? 2.5 : 3.0;
    const minLangkahT2 = rows <= 12 ? 4 : 6;

    const tingkat1 = [];
    const tingkat2 = [];
    const tingkat3 = [];

    for (let i = 0; i < jumlahSampel; i++) {
      const s = semuaSel[i];
      const hasil = infoPohonBFS(grid, rows, cols, s);

      for (const item of hasil.infoMap.values()) {
        if (item.r === s.r && item.c === s.c) continue;

        const jarakBFS = item.jarak;
        const rasioDiam = jarakBFS / diameter;
        if (rasioDiam < 0.5) continue;

        const cabang = item.cabangTengah;
        const langkahLorong = cabang + 1;
        const manhattan = Math.abs(s.r - item.r) + Math.abs(s.c - item.c);
        const detourRatio = jarakBFS / Math.max(1, manhattan);
        const luasArea = ((item.maxR - item.minR + 1) * (item.maxC - item.minC + 1)) / totalSel;

        const skor = jarakBFS
          + 10 * cabang
          + 6 * Math.min(detourRatio, 8)
          + 25 * luasArea;

        const kandidat = {
          start: { r: s.r, c: s.c },
          finish: { r: item.r, c: item.c },
          diameter,
          jarakBFS,
          langkahLorong,
          detourRatio,
          luasArea,
          skor
        };

        if (rasioDiam >= 0.65 && langkahLorong >= minLangkahT1 && detourRatio >= minDetourT1 && luasArea >= 0.5) {
          kandidat.tier = 1;
          tingkat1.push(kandidat);
        } else if (rasioDiam >= 0.55 && langkahLorong >= minLangkahT2 && detourRatio >= 2.0) {
          kandidat.tier = 2;
          tingkat2.push(kandidat);
        } else {
          kandidat.tier = 3;
          tingkat3.push(kandidat);
        }
      }
    }

    const daftarPilih = tingkat1.length > 0
      ? tingkat1
      : tingkat2.length > 0
        ? tingkat2
        : tingkat3;

    if (daftarPilih.length === 0) {
      const infoUjung = infoDiam.infoMap.get(keyOf(ujungB.r, ujungB.c));
      const manhattan = Math.abs(ujungA.r - ujungB.r) + Math.abs(ujungA.c - ujungB.c);
      return {
        start: ujungA,
        finish: ujungB,
        diameter,
        jarakBFS: diameter,
        langkahLorong: (infoUjung ? infoUjung.cabangTengah : 0) + 1,
        detourRatio: diameter / Math.max(1, manhattan),
        luasArea: 1,
        skor: diameter,
        tier: 3
      };
    }

    daftarPilih.sort((a, b) => b.skor - a.skor);
    const batasAtas = Math.max(1, Math.ceil(daftarPilih.length * 0.15));
    return daftarPilih[Math.floor(prng.random() * batasAtas)];
  }

  // BFS jalur terpendek dari posisi pemain ke Finish (Queue FIFO + Set + Map parent)
  function computeBFS(grid, rows, cols, startPos, finishPos) {
    const startKey = keyOf(startPos.r, startPos.c);
    const targetKey = keyOf(finishPos.r, finishPos.c);

    if (startKey === targetKey) {
      return [{ r: startPos.r, c: startPos.c }];
    }

    const queue = [{ r: startPos.r, c: startPos.c }];
    let head = 0;
    const visited = new Set([startKey]);
    const parentMap = new Map();

    while (head < queue.length) {
      const curr = queue[head++]; // Dequeue O(1)
      const currKey = keyOf(curr.r, curr.c);

      if (currKey === targetKey) {
        const path = [];
        let node = curr;
        while (node) {
          path.push(node);
          node = parentMap.get(keyOf(node.r, node.c));
        }
        path.reverse();
        return path;
      }

      const cell = grid[curr.r][curr.c];
      for (const dir of DIR_KEYS) {
        if (cell.walls[dir]) continue;
        const nr = curr.r + DIRS[dir].dr;
        const nc = curr.c + DIRS[dir].dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;

        const nKey = keyOf(nr, nc);
        if (!visited.has(nKey)) {
          visited.add(nKey);
          parentMap.set(nKey, curr);
          queue.push({ r: nr, c: nc }); // Enqueue
        }
      }
    }

    return [];
  }

  function countCompressedStepsAlongPath(grid, rows, cols, path, finishPos) {
    if (path.length <= 1) return 0;
    let count = 0;
    for (let i = 1; i < path.length; i++) {
      const p = path[i];
      const isLast = i === path.length - 1;
      const isFinish = p.r === finishPos.r && p.c === finishPos.c;
      if (isLast || isFinish || getDegree(grid, rows, cols, p.r, p.c) >= 3) {
        count += 1;
      }
    }
    return count;
  }

  // Mode Lorong: meluncur melewati belokan tunggal sampai cabang/buntu/Finish
  function computeCorridorSegment(grid, rows, cols, startR, startC, initialDir, finishPos) {
    const path = [];
    const sudahLewat = new Set([keyOf(startR, startC)]);
    let currR = startR + DIRS[initialDir].dr;
    let currC = startC + DIRS[initialDir].dc;
    let incomingDir = initialDir;

    while (currR >= 0 && currR < rows && currC >= 0 && currC < cols) {
      const key = keyOf(currR, currC);
      if (sudahLewat.has(key)) break;

      sudahLewat.add(key);
      path.push({ r: currR, c: currC });

      // Berhenti segera bila mencapai Finish (termasuk bila berada di tengah lorong)
      if (currR === finishPos.r && currC === finishPos.c) break;

      const reverseDir = DIRS[incomingDir].opp;
      const nextDirs = getOpenDirections(grid, rows, cols, currR, currC)
        .filter((d) => d !== reverseDir);

      if (nextDirs.length !== 1) break; // Jalan buntu (0) atau percabangan (>= 2)

      incomingDir = nextDirs[0];
      currR += DIRS[incomingDir].dr;
      currC += DIRS[incomingDir].dc;
    }

    return path;
  }

  window.LabirinASD = {
    LIMITED_SEED_POOL,
    DIRS,
    DIR_KEYS,
    keyOf,
    createSeededPRNG,
    getOpenDirections,
    getDegree,
    isDecisionNode,
    getCellTypeLabel,
    countTotalDecisionNodes,
    buildMazeWithPRNG,
    pilihStartFinish,
    computeBFS,
    countCompressedStepsAlongPath,
    computeCorridorSegment
  };
})();