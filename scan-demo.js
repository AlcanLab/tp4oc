/* ================================================================
 * Interactive parallel-scan demo, shared across three slides.
 *
 * Notation (matches the slides):
 *   - per-step leaf k:  f_{k,k+1}   with  F = a_k,  c = b_k * u_k
 *   - position holds:   f_{i,j}     i.e. takes  x_i -> x_j
 *   - combine:   f_{j,k} ⊕ f_{i,j} = f_{i,k}      (left = later, right = earlier)
 *                F_{i,k} = F_{j,k} · F_{i,j}
 *                c_{i,k} = F_{j,k} · c_{i,j} + c_{j,k}
 *
 * Hillis–Steele scan: round r replaces pos[i] with pos[i] ← pos[i-2^(r-1)] ⊕ pos[i]
 * (here ⊕ is interpreted with later=pos[i], earlier=pos[i-2^(r-1)], so the
 *  resulting affine map is f_{ earlier.lo , later.hi }).
 * ================================================================ */

(function () {
  // ------- helpers -------
  const fmt = (v) => {
    if (v === null || v === undefined || Number.isNaN(v)) return '—';
    if (Number.isInteger(v)) return v.toString();
    return v.toFixed(3);
  };

  function combine(later, earlier) {
    // later = f_{j,k}, earlier = f_{i,j}, result = f_{i,k}
    return {
      F:  later.F * earlier.F,
      c:  later.F * earlier.c + later.c,
      lo: earlier.lo,
      hi: later.hi,
    };
  }

  function mulberry32(seed) {
    let t = seed >>> 0;
    return function () {
      t = (t + 0x6D2B79F5) >>> 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  const r3 = (v) => Math.round(v * 1000) / 1000;

  function makeLeaves(T, x0, opts) {
    const { coefMode, uMode, seed } = opts;
    const rand = mulberry32(seed | 0);
    const leaves = [];
    const us = [], as = [], bs = [];
    for (let k = 0; k < T; k++) {
      const a = coefMode === 'random' ? r3(0.6 + rand() * 0.5) : 0.9;
      const b = coefMode === 'random' ? r3(0.3 + rand() * 0.6) : 0.5;
      const u = uMode === 'random' ? r3(-1 + rand() * 2) : (k % 2 === 0 ? 1 : -1);
      as.push(a); bs.push(b); us.push(u);
      // leaf k = f_{k, k+1}
      leaves.push({ F: a, c: r3(b * u), lo: k, hi: k + 1 });
    }
    return { leaves, us, as, bs, x0 };
  }

  function sequentialRollout(setup) {
    const { leaves, x0 } = setup;
    const xs = [x0];
    for (let k = 0; k < leaves.length; k++) {
      xs.push(leaves[k].F * xs[k] + leaves[k].c);
    }
    return xs;
  }

  // ------- shared state -------
  const SD = {
    T: 8, x0: 1,
    coefMode: 'uniform', uMode: 'alt', seed: 42,
    setup: null, state: null,
    rounds: 0, round: 0,
    pendingOps: [], doneOps: [], lastOp: null, roundSnapshot: null,
    combinesSoFar: 0,
  };

  // ------- scan operations -------
  function build() {
    SD.setup = makeLeaves(SD.T, SD.x0, {
      coefMode: SD.coefMode,
      uMode:    SD.uMode,
      seed:     SD.seed,
    });
    SD.state = SD.setup.leaves.map((e) => ({ ...e }));
    SD.rounds = Math.max(1, Math.ceil(Math.log2(SD.T)));
    SD.round = 0;
    SD.pendingOps = [];
    SD.doneOps = [];
    SD.lastOp = null;
    SD.roundSnapshot = null;
    SD.combinesSoFar = 0;
    renderAll();
  }

  function startNextRound() {
    if (SD.round >= SD.rounds) return false;
    SD.round += 1;
    const r = SD.round;
    const step = 1 << (r - 1);
    SD.pendingOps = [];
    SD.roundSnapshot = SD.state.map((e) => ({ ...e }));
    for (let i = step; i < SD.T; i++) {
      SD.pendingOps.push({ round: r, i, leftIdx: i - step });
    }
    return true;
  }

  function nextStep() {
    if (!SD.setup) return false;
    if (SD.pendingOps.length === 0) {
      if (!startNextRound()) return false;
    }
    const op = SD.pendingOps.shift();
    const earlier = SD.roundSnapshot[op.leftIdx];
    const later   = SD.roundSnapshot[op.i];
    const out = combine(later, earlier);
    op.earlier = earlier;
    op.later   = later;
    op.out     = out;
    SD.state[op.i] = out;
    SD.doneOps.push(op);
    SD.lastOp = op;
    SD.combinesSoFar += 1;
    renderAll();
    return true;
  }

  function nextRound() {
    if (!SD.setup) return;
    if (SD.pendingOps.length === 0) {
      if (!startNextRound()) return;
    }
    while (SD.pendingOps.length > 0) nextStep();
  }

  function runAll() {
    if (!SD.setup) return;
    let safety = 1024;
    while (safety-- > 0) {
      if (SD.pendingOps.length === 0 && !startNextRound()) break;
      while (SD.pendingOps.length > 0) nextStep();
    }
  }

  function restart() {
    if (!SD.setup) return;
    SD.state = SD.setup.leaves.map((e) => ({ ...e }));
    SD.round = 0;
    SD.pendingOps = [];
    SD.doneOps = [];
    SD.lastOp = null;
    SD.roundSnapshot = null;
    SD.combinesSoFar = 0;
    renderAll();
  }

  function resetDefaults() {
    SD.T = 8;
    SD.x0 = 1;
    SD.coefMode = 'uniform';
    SD.uMode = 'alt';
    SD.seed = 42;
    build();
  }

  function reroll() {
    SD.seed += 1;
    if (SD.coefMode === 'uniform' && SD.uMode === 'alt') {
      SD.coefMode = 'random';
      SD.uMode = 'random';
    }
    build();
  }

  // ------- renderers -------
  function renderAll() {
    syncSettingsInputs();
    renderLeafTable();
    renderStatusLine();
    renderOpBox();
    renderStateGrid();
    renderTree();
    renderVerifyTable();
  }

  function $(id) { return document.getElementById(id); }

  function syncSettingsInputs() {
    if ($('sd-x0'))   $('sd-x0').value   = SD.x0;
    if ($('sd-T'))    $('sd-T').value    = String(SD.T);
    if ($('sd-coef')) $('sd-coef').value = SD.coefMode;
    if ($('sd-u'))    $('sd-u').value    = SD.uMode;
    if ($('sd-seed')) $('sd-seed').value = SD.seed;
  }

  // f-subscripts in dynamic HTML stay as plain Unicode + <sub>.
  const fij = (lo, hi) => `<i>f</i><sub>${lo},${hi}</sub>`;
  const Fij = (lo, hi) => `<i>F</i><sub>${lo},${hi}</sub>`;
  const cij = (lo, hi) => `<i>c</i><sub>${lo},${hi}</sub>`;
  const svgFij = (entry) => `<tspan font-style="italic">f</tspan><tspan dy="3" font-size="8">${entry.lo},${entry.hi}</tspan>`;

  function renderLeafTable() {
    const wrap = $('sd-leaf-table');
    if (!wrap) return;
    if (!SD.setup) {
      wrap.innerHTML = '<p class="sd-hint">Click <b>Build</b> to generate the leaves.</p>';
      return;
    }
    const { leaves, us, as, bs } = SD.setup;
    let html = '<table class="sd-table"><thead><tr>';
    html += '<th><i>k</i></th>';
    html += '<th><i>a</i><sub>k</sub></th>';
    html += '<th><i>b</i><sub>k</sub></th>';
    html += '<th><i>u</i><sub>k</sub></th>';
    html += `<th>${Fij('k', 'k+1')}</th>`;
    html += `<th>${cij('k', 'k+1')} = <i>b</i><sub>k</sub><i>u</i><sub>k</sub></th>`;
    html += '</tr></thead><tbody>';
    for (let k = 0; k < SD.T; k++) {
      html += `<tr><td class="sd-idx">${k}</td>`;
      html += `<td>${fmt(as[k])}</td><td>${fmt(bs[k])}</td><td>${fmt(us[k])}</td>`;
      html += `<td>${fmt(leaves[k].F)}</td><td>${fmt(leaves[k].c)}</td></tr>`;
    }
    html += '</tbody></table>';
    wrap.innerHTML = html;
  }

  function renderStatusLine() {
    if ($('sd-stat-round'))   $('sd-stat-round').textContent   = SD.round;
    if ($('sd-stat-rounds'))  $('sd-stat-rounds').textContent  = SD.rounds;
    if ($('sd-stat-combines'))$('sd-stat-combines').textContent= SD.combinesSoFar;
    if ($('sd-stat-seq'))     $('sd-stat-seq').textContent     = SD.T - 1;
  }

  function renderOpBox() {
    const box = $('sd-op-box');
    if (!box) return;
    if (!SD.setup) {
      box.className = 'sd-op-box sd-idle';
      box.innerHTML = '<span class="sd-hint">Build elements first.</span>';
      return;
    }
    if (!SD.lastOp) {
      box.className = 'sd-op-box sd-idle';
      box.innerHTML = '<span class="sd-hint">Click <b>Next step</b> to perform the first combine.</span>';
      return;
    }
    if (SD.round === SD.rounds && SD.pendingOps.length === 0) {
      box.className = 'sd-op-box sd-done';
      const op = SD.lastOp;
      const e = op.earlier, l = op.later, o = op.out;
      box.innerHTML = `
        <div class="sd-op-title">✓ scan complete &nbsp;·&nbsp; last combine: round ${op.round}, #${SD.combinesSoFar}</div>
        <div class="sd-op-line">
          pos <span class="sd-out">${op.i}</span> ←
          <span class="sd-later">${fij(l.lo, l.hi)}</span> ⊕
          <span class="sd-earlier">${fij(e.lo, e.hi)}</span> =
          <span class="sd-out">${fij(o.lo, o.hi)}</span>
        </div>`;
      return;
    }
    const op = SD.lastOp;
    const e = op.earlier, l = op.later, o = op.out;
    box.className = 'sd-op-box';
    box.innerHTML = `
      <div class="sd-op-title">round ${op.round} &nbsp;·&nbsp; combine #${SD.combinesSoFar}</div>
      <div class="sd-op-line">
        pos <span class="sd-out">${op.i}</span> ←
        <span class="sd-later">${fij(l.lo, l.hi)}</span> ⊕
        <span class="sd-earlier">${fij(e.lo, e.hi)}</span> =
        <span class="sd-out">${fij(o.lo, o.hi)}</span>
      </div>
      <div class="sd-op-line">
        ${Fij(o.lo, o.hi)} = <span class="sd-later">${fmt(l.F)}</span> ·
        <span class="sd-earlier">${fmt(e.F)}</span> = <span class="sd-out">${fmt(o.F)}</span>
      </div>
      <div class="sd-op-line">
        ${cij(o.lo, o.hi)} = <span class="sd-later">${fmt(l.F)}</span> ·
        <span class="sd-earlier">${fmt(e.c)}</span> +
        <span class="sd-later">${fmt(l.c)}</span> = <span class="sd-out">${fmt(o.c)}</span>
      </div>`;
  }

  function renderStateGrid() {
    const wrap = $('sd-state-grid');
    if (!wrap) return;
    if (!SD.state) { wrap.innerHTML = ''; return; }
    let html = '';
    const isComplete = SD.round === SD.rounds && SD.pendingOps.length === 0;
    for (let i = 0; i < SD.state.length; i++) {
      const e = SD.state[i];
      const cls = ['sd-cell'];
      if (SD.lastOp) {
        if (SD.lastOp.i === i)        cls.push('sd-cell-active');
        else if (SD.lastOp.leftIdx === i) cls.push('sd-cell-source');
      }
      if (isComplete && e.lo === 0) cls.push('sd-cell-final');
      html += `<div class="${cls.join(' ')}">`;
      html += `<div class="sd-cell-head">pos ${i} → ${fij(e.lo, e.hi)}</div>`;
      html += `<div class="sd-cell-line"><span class="sd-k"><i>F</i></span><span class="sd-v">${fmt(e.F)}</span></div>`;
      html += `<div class="sd-cell-line"><span class="sd-k"><i>c</i></span><span class="sd-v">${fmt(e.c)}</span></div>`;
      html += '</div>';
    }
    wrap.innerHTML = html;
  }

  /* ----------------- dependency-graph tree ----------------- */
  function renderTree() {
    const wrap = $('sd-tree');
    if (!wrap) return;
    if (!SD.setup) { wrap.innerHTML = ''; return; }

    const T      = SD.T;
    const rounds = SD.rounds;
    const rows   = rounds + 1;          // round 0 (leaves) ... round R

    // Geometry — viewBox is responsive; dimensions just set proportions.
    const W = 1100;
    const padTop = 38, padBot = 32, padL = 90, padR = 16;
    const nodeH = 24;
    const rowSpacing = 60;              // gap from one row's bottom to the next
    const H = padTop + nodeH + (rows - 1) * rowSpacing + padBot;
    const usableW = W - padL - padR;
    const nodeW   = Math.max(28, Math.min(60, usableW / T - 6));
    const colGap  = T > 1 ? (usableW - T * nodeW) / (T - 1) : 0;

    // pos[r][i] = layout. Row 0 (leaves) at bottom; row R at top.
    const pos = [];
    for (let r = 0; r <= rounds; r++) {
      const y = H - padBot - r * rowSpacing;     // bottom-edge y of this row's nodes
      const row = [];
      for (let i = 0; i < T; i++) {
        const x = padL + i * (nodeW + colGap);
        row.push({
          x, y,
          cx: x + nodeW / 2,
          cy: y - nodeH / 2,
          top: y - nodeH,
          bot: y,
        });
      }
      pos.push(row);
    }

    // rowValues[r][i] = map currently materialised in that row/position.
    const rowValues = [];
    for (let r = 0; r <= rounds; r++) rowValues.push(new Array(T).fill(null));
    for (let i = 0; i < T; i++) rowValues[0][i] = SD.setup.leaves[i];

    const doneByPosition = new Map();
    for (const op of SD.doneOps) doneByPosition.set(`${op.round}:${op.i}`, op.out);

    for (let r = 1; r <= rounds; r++) {
      if (r > SD.round) break;
      const step = 1 << (r - 1);
      for (let i = 0; i < T; i++) {
        const done = doneByPosition.get(`${r}:${i}`);
        if (done) {
          rowValues[r][i] = done;
        } else if (i < step) {
          rowValues[r][i] = rowValues[r - 1][i];
        }
      }
    }

    const activeOp = SD.lastOp;

    let svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" class="sd-tree-svg">`;

    // Highlight band for the *current* round — visual cue that every
    // combine in that row is independent and would run in parallel.
    if (SD.round >= 1 && SD.round <= rounds) {
      const r = SD.round;
      const bandY = pos[r][0].top - 5;
      const bandH = nodeH + 10;
      svg += `<rect x="${padL - 8}" y="${bandY}" width="${usableW + 16}" height="${bandH}" rx="6" class="sd-tree-round-band" />`;
      svg += `<text x="${padL - 14}" y="${pos[r][0].cy - 14}" class="sd-tree-parallel-tag">‖ parallel</text>`;
    }

    // Round labels
    for (let r = 0; r <= rounds; r++) {
      const label = r === 0 ? 'leaves' : `round ${r}`;
      svg += `<text x="${padL - 14}" y="${pos[r][0].cy}" class="sd-tree-round-label">${label}</text>`;
    }

    // Edges: pending (current round, not yet executed) — dashed light
    for (const op of SD.pendingOps) {
      svg += edgePath(pos[op.round - 1][op.leftIdx], pos[op.round][op.i], 'sd-tree-edge sd-tree-edge-pending');
      svg += edgePath(pos[op.round - 1][op.i],       pos[op.round][op.i], 'sd-tree-edge sd-tree-edge-pending');
    }
    // Edges: done — solid purple (active op gets amber + thicker)
    for (const op of SD.doneOps) {
      const isActive = activeOp && activeOp === op;
      const cls = isActive ? 'sd-tree-edge sd-tree-edge-active' : 'sd-tree-edge sd-tree-edge-done';
      svg += edgePath(pos[op.round - 1][op.leftIdx], pos[op.round][op.i], cls);
      svg += edgePath(pos[op.round - 1][op.i],       pos[op.round][op.i], cls);
    }

    // Nodes
    for (let r = 0; r <= rounds; r++) {
      for (let i = 0; i < T; i++) {
        const n = pos[r][i];
        const cls = ['sd-tree-node'];
        const mapEntry = rowValues[r][i];
        if (r === 0) {
          cls.push('sd-tree-leaf');
        } else if (mapEntry) {
          cls.push('sd-tree-done');
        } else {
          cls.push('sd-tree-pending');
        }
        if (activeOp) {
          if (activeOp.round === r && activeOp.i === i) cls.push('sd-tree-active');
          if (r === activeOp.round - 1) {
            if      (i === activeOp.leftIdx) cls.push('sd-tree-source-earlier');
            else if (i === activeOp.i)       cls.push('sd-tree-source-later');
          }
        }
        svg += `<rect x="${n.x}" y="${n.top}" width="${nodeW}" height="${nodeH}" rx="4" class="${cls.join(' ')}" />`;
        if (mapEntry) {
          svg += `<text x="${n.cx}" y="${n.cy}" class="sd-tree-node-text">${svgFij(mapEntry)}</text>`;
        }
        // Position labels under leaves
        if (r === 0) {
          svg += `<text x="${n.cx}" y="${n.bot + 12}" class="sd-tree-pos-label">pos ${i}</text>`;
        }
      }
    }

    svg += '</svg>';
    wrap.innerHTML = svg;
  }

  function edgePath(child, parent, cls) {
    const midY = (child.top + parent.bot) / 2;
    return `<path d="M ${child.cx} ${child.top} C ${child.cx} ${midY}, ${parent.cx} ${midY}, ${parent.cx} ${parent.bot}" class="${cls}" />`;
  }

  function renderVerifyTable() {
    const wrap = $('sd-verify-table');
    if (!wrap) return;
    if (!SD.setup) { wrap.innerHTML = ''; return; }
    const seqX = sequentialRollout(SD.setup);
    let html = '<table class="sd-table sd-verify"><thead><tr>';
    html += '<th><i>k</i></th>';
    html += `<th>${Fij('0', 'k')}</th>`;
    html += `<th>${cij('0', 'k')}</th>`;
    html += `<th><i>x</i><sub>k</sub> from scan</th>`;
    html += `<th><i>x</i><sub>k</sub> sequential</th>`;
    html += '<th>match?</th></tr></thead><tbody>';
    html += `<tr><td class="sd-idx">0</td><td>1</td><td>0</td><td>${fmt(SD.x0)}</td><td>${fmt(seqX[0])}</td><td class="sd-ok">✓</td></tr>`;
    for (let k = 0; k < SD.T; k++) {
      const e = SD.state[k];
      const covered = (e.lo === 0);
      if (covered) {
        const xScan = e.F * SD.x0 + e.c;
        const xSeq  = seqX[k + 1];
        const ok = Math.abs(xScan - xSeq) < 1e-9;
        html += `<tr><td class="sd-idx">${k+1}</td>`;
        html += `<td>${fmt(e.F)}</td><td>${fmt(e.c)}</td>`;
        html += `<td>${fmt(xScan)}</td><td>${fmt(xSeq)}</td>`;
        html += `<td class="${ok ? 'sd-ok' : 'sd-bad'}">${ok ? '✓' : '✗'}</td></tr>`;
      } else {
        html += `<tr><td class="sd-idx">${k+1}</td>`;
        html += `<td colspan="4" class="sd-pending">covers only ${fij(e.lo, e.hi)} — scan not yet complete here</td>`;
        html += `<td>${fmt(seqX[k+1])}</td></tr>`;
      }
    }
    html += '</tbody></table>';
    wrap.innerHTML = html;
  }

  // ------- wiring -------
  function bind(id, evt, handler) {
    const el = $(id);
    if (el) el.addEventListener(evt, handler);
  }

  function wireUp() {
    bind('sd-x0',   'input',  (e) => { SD.x0 = parseFloat(e.target.value); if (Number.isNaN(SD.x0)) SD.x0 = 0; });
    bind('sd-T',    'change', (e) => { SD.T  = parseInt(e.target.value, 10) || 8; build(); });
    bind('sd-coef', 'change', (e) => { SD.coefMode = e.target.value; });
    bind('sd-u',    'change', (e) => { SD.uMode    = e.target.value; });
    bind('sd-seed', 'input',  (e) => { SD.seed = parseInt(e.target.value, 10) || 0; });

    bind('sd-btn-build',  'click', () => { build(); blurActive(); });
    bind('sd-btn-reroll', 'click', () => { reroll(); blurActive(); });
    bind('sd-btn-reset',  'click', () => { resetDefaults(); blurActive(); });

    bind('sd-btn-next',    'click', () => { nextStep(); blurActive(); });
    bind('sd-btn-round',   'click', () => { nextRound(); blurActive(); });
    bind('sd-btn-all',     'click', () => { runAll(); blurActive(); });
    bind('sd-btn-restart', 'click', () => { restart(); blurActive(); });

    // Initial build so all three slides have something to show.
    build();
  }

  function blurActive() {
    if (document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
  }

  // expose for slidechanged hook
  window.ScanDemo = { renderAll, build };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireUp);
  } else {
    wireUp();
  }
})();
