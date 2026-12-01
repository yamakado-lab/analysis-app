// =========================================================
// 作図モード（論文図スタイルのCIEプロット）
//   データセット点を白丸＋黒縁で描き、「名前 (x, y)」ラベルを
//   引き出し線（矢印）付きで配置する。ラベルはドラッグで移動でき、
//   位置はデータセット（d.figDx / d.figDy）に保持される。
//   CIE SVG / PDF エクスポートは #cie-svg をそのまま書き出すため、
//   このモードの見た目がそのまま反映される。
// =========================================================
let figureMode = false;
let figureTwoLineLabels = false;
const FIG_DRAG_BOUND = new WeakSet();

const FIG_DOT_R = 7;          // 白丸の半径（viewBox単位）
const FIG_LABEL_DIST = 78;    // ラベルのデフォルト距離
const FIG_FONT_SIZE = 15;

// デフォルトのラベル位置：可視点の重心から離れる方向へ。
// 同方向が続いても重ならないよう、インデックスで距離と角度を少しずらす。
function defaultFigOffset(d, index, visibleList) {
  const cx = visibleList.reduce((s, v) => s + v.x, 0) / visibleList.length;
  const cy = visibleList.reduce((s, v) => s + v.y, 0) / visibleList.length;
  let dx = d.x - cx, dy = d.y - cy;
  if (Math.hypot(dx, dy) < 1e-6) { dx = -1; dy = 1; }   // 重心と一致→左上へ
  let angle = Math.atan2(dy, dx);                        // 色度座標系での離心方向
  angle += (index % 3 - 1) * 0.5;                        // ±約29°の扇状ずらし
  // SVGはyが下向きなので符号反転して返す
  const dist = FIG_LABEL_DIST + (index % 4) * 16;
  return { fx: Math.cos(angle) * dist, fy: -Math.sin(angle) * dist };
}

function figLabelText(d) {
  return `${displayName(d)} (${sig3(d.x)}, ${sig3(d.y)})`;
}

function figLabelLines(d) {
  if (figureTwoLineLabels) return [displayName(d), `(${sig3(d.x)}, ${sig3(d.y)})`];
  return [figLabelText(d)];
}

function figTextWidth(text) {
  const lines = [...text.querySelectorAll('tspan')];
  return lines.length ? Math.max(...lines.map(line => line.getComputedTextLength())) : text.getComputedTextLength();
}

function setFigLabelLines(text, d) {
  const NS = 'http://www.w3.org/2000/svg';
  const lines = figLabelLines(d);
  text.replaceChildren(...lines.map((line, index) => {
    const span = document.createElementNS(NS, 'tspan');
    span.setAttribute('x', text.getAttribute('x') || '0');
    span.setAttribute('y', Number(text.getAttribute('y') || 0) + index * (FIG_FONT_SIZE + 2));
    span.textContent = line;
    return span;
  }));
}

function figAnchorEnd(d) {
  if (typeof d.figAnchorEnd === 'boolean') return d.figAnchorEnd;
  d.figAnchorEnd = d.figDx < 0;
  return d.figAnchorEnd;
}

function figArrowStart(lx, ly, anchorEnd, d) {
  const ox = Number.isFinite(d.figArrowDx) ? d.figArrowDx : 0;
  const oy = Number.isFinite(d.figArrowDy) ? d.figArrowDy : 0;
  return {
    x: (anchorEnd ? lx + 7 : lx - 7) + ox,
    y: ly - FIG_FONT_SIZE * 0.32 + oy
  };
}

// ラベル位置からドット方向への矢印座標を計算
function figArrowCoords(px, py, lx, ly, anchorEnd, d) {
  const start = figArrowStart(lx, ly, anchorEnd, d);
  const startX = start.x;
  const startY = start.y;
  const vx = px - startX, vy = py - startY;
  const len = Math.hypot(vx, vy) || 1e-6;
  const stop = FIG_DOT_R + 5;                   // ドット手前で止める
  return {
    x1: startX, y1: startY,
    x2: px - vx / len * stop,
    y2: py - vy / len * stop,
    show: len > stop + 14                        // 近すぎるときは線を出さない
  };
}

function updateFigItem(g, d) {
  const { px, py } = xyToSvg(d.x, d.y);
  const lx = px + d.figDx, ly = py + d.figDy;
  const anchorEnd = figAnchorEnd(d);
  const text = g.querySelector('text');
  text.setAttribute('x', lx);
  text.setAttribute('y', ly);
  text.setAttribute('text-anchor', anchorEnd ? 'end' : 'start');
  text.querySelectorAll('tspan').forEach((span, index) => {
    span.setAttribute('x', lx);
    span.setAttribute('y', ly + index * (FIG_FONT_SIZE + 2));
  });
  const line = g.querySelector('line');
  const a = figArrowCoords(px, py, lx, ly, anchorEnd, d);
  line.setAttribute('x1', a.x1); line.setAttribute('y1', a.y1);
  line.setAttribute('x2', a.x2); line.setAttribute('y2', a.y2);
  line.setAttribute('visibility', a.show ? 'visible' : 'hidden');

  const arrowHandle = g.querySelector('.fig-arrow-handle');
  if (arrowHandle) {
    arrowHandle.setAttribute('cx', a.x1);
    arrowHandle.setAttribute('cy', a.y1);
  }

  const hit = g.querySelector('.fig-label-hit');
  if (hit) {
    const lineCount = Math.max(1, text.querySelectorAll('tspan').length);
    const w = Math.max(32, figTextWidth(text));
    const padX = 18, padY = 18;
    const x0 = anchorEnd ? lx - w : lx;
    hit.setAttribute('x', x0 - padX);
    hit.setAttribute('y', ly - FIG_FONT_SIZE - padY * 0.65);
    hit.setAttribute('width', w + padX * 2);
    hit.setAttribute('height', FIG_FONT_SIZE + (lineCount - 1) * (FIG_FONT_SIZE + 2) + padY * 1.9);
  }
}

// ラベルの外接矩形（テキスト実測幅ベース、viewBox座標）
function figLabelRect(g, d) {
  const text = g.querySelector('text');
  const w = figTextWidth(text);
  const lineCount = Math.max(1, text.querySelectorAll('tspan').length);
  const { px, py } = xyToSvg(d.x, d.y);
  const lx = px + d.figDx, ly = py + d.figDy;
  const x0 = figAnchorEnd(d) ? lx - w : lx;
  return { x0, y0: ly - FIG_FONT_SIZE, x1: x0 + w, y1: ly + 4 + (lineCount - 1) * (FIG_FONT_SIZE + 2) };
}

// 軸の枠内（x: 60–470, y: 15–476）に収まるようオフセットを補正
const FIG_AXIS = { x0: 60, y0: 15, x1: 470, y1: 476, pad: 4 };

function clampFigLabel(g, d) {
  const r = figLabelRect(g, d);
  if (r.x0 < FIG_AXIS.x0 + FIG_AXIS.pad) d.figDx += FIG_AXIS.x0 + FIG_AXIS.pad - r.x0;
  if (r.x1 > FIG_AXIS.x1 - FIG_AXIS.pad) d.figDx += FIG_AXIS.x1 - FIG_AXIS.pad - r.x1;
  if (r.y0 < FIG_AXIS.y0 + FIG_AXIS.pad) d.figDy += FIG_AXIS.y0 + FIG_AXIS.pad - r.y0;
  if (r.y1 > FIG_AXIS.y1 - FIG_AXIS.pad) d.figDy += FIG_AXIS.y1 - FIG_AXIS.pad - r.y1;
}

function figRectsOverlap(a, b) {
  return a.x0 < b.x1 + 4 && b.x0 < a.x1 + 4 && a.y0 < b.y1 + 3 && b.y0 < a.y1 + 3;
}

// 自動配置ラベル（fresh）だけを対象に、重ならない位置まで下へずらす。
// 上から順に「配置済みのラベル」とだけ比較して積んでいくので必ず収束する。
// ユーザーがドラッグ済みのラベルは動かさない。
function resolveFigOverlaps(items, freshSet) {
  items.forEach(({ g, d }) => { if (freshSet.has(d)) clampFigLabel(g, d); });
  const placed = items.filter(it => !freshSet.has(it.d));
  const fresh = items.filter(it => freshSet.has(it.d))
    .sort((a, b) => figLabelRect(a.g, a.d).y0 - figLabelRect(b.g, b.d).y0);
  for (const it of fresh) {
    for (let iter = 0; iter < 30; iter++) {
      const r = figLabelRect(it.g, it.d);
      if (!placed.some(p => figRectsOverlap(r, figLabelRect(p.g, p.d)))) break;
      it.d.figDy += FIG_FONT_SIZE + 6;
      clampFigLabel(it.g, it.d);
    }
    placed.push(it);
  }
  items.forEach(({ g, d }) => updateFigItem(g, d));
}

function svgPointFromEvent(svg, e) {
  const inv = svg.getScreenCTM()?.inverse();
  if (!inv) return { x: 0, y: 0 };
  return new DOMPoint(e.clientX, e.clientY).matrixTransform(inv);
}

function updateAllFigItems(d) {
  document.querySelectorAll(`.fig-item[data-id="${d.id}"]`).forEach(item => updateFigItem(item, d));
}

function attachFigureHandleDrag(handle) {
  if (FIG_DRAG_BOUND.has(handle)) return;
  FIG_DRAG_BOUND.add(handle);
  handle.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
  });
  handle.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();
    const g = handle.closest('.fig-item');
    const d = datasets.find(item => String(item.id) === g?.dataset.id);
    const svg = handle.closest('svg');
    if (!g || !d || !svg) return;
    const dragType = handle.dataset.figDrag || 'label';
    if (!svg) return;
    figAnchorEnd(d); // ドラッグ中は左右アンカーを固定し、表示のジャンプを防ぐ
    let last = svgPointFromEvent(svg, e);
    handle.classList.add('dragging');
    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    const onMove = ev => {
      ev.preventDefault();
      const p = svgPointFromEvent(svg, ev);
      const dx = p.x - last.x;
      const dy = p.y - last.y;
      if (dragType === 'arrow') {
        d.figArrowDx = (Number.isFinite(d.figArrowDx) ? d.figArrowDx : 0) + dx;
        d.figArrowDy = (Number.isFinite(d.figArrowDy) ? d.figArrowDy : 0) + dy;
      } else {
        d.figDx += dx;
        d.figDy += dy;
        clampFigLabel(g, d);   // 図の外へ出て見失わないように
      }
      updateAllFigItems(d);
      last = p;
    };
    const onUp = ev => {
      handle.classList.remove('dragging');
      try { handle.releasePointerCapture(ev.pointerId); } catch (_) {}
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      clampFigLabel(g, d);
      updateAllFigItems(d);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}

function attachFigureDragHandlers(root = document) {
  root.querySelectorAll('.fig-item, .fig-label, .fig-label-hit, .fig-arrow-handle').forEach(attachFigureHandleDrag);
}

function prepareFigureSvgForExport(svg) {
  svg.querySelectorAll('.fig-arrow-handle').forEach(el => el.remove());
  svg.querySelectorAll('.fig-label-hit').forEach(el => el.remove());
  svg.querySelectorAll('.fig-item, .fig-label').forEach(el => {
    el.removeAttribute('data-fig-drag');
    el.removeAttribute('data-drag-bound');
  });
  return svg;
}

// renderCIE から呼ばれる：作図モードでのデータセット描画
function drawFigureDatasets(dsg, visibleList) {
  const NS = 'http://www.w3.org/2000/svg';
  const items = [];
  const freshSet = new Set();   // 今回デフォルト配置したものだけ自動レイアウト対象
  visibleList.forEach((d, i) => {
    if (!Number.isFinite(d.figDx) || !Number.isFinite(d.figDy)) {
      const off = defaultFigOffset(d, i, visibleList);
      d.figDx = off.fx;
      d.figDy = off.fy;
      freshSet.add(d);
    }
    const { px, py } = xyToSvg(d.x, d.y);
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'fig-item');
    g.dataset.figDrag = 'label';
    g.dataset.id = d.id;

    const line = document.createElementNS(NS, 'line');
    line.setAttribute('stroke', '#111');
    line.setAttribute('stroke-width', '2.4');
    line.setAttribute('marker-end', 'url(#fig-arrow)');
    g.appendChild(line);

    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', px); c.setAttribute('cy', py); c.setAttribute('r', FIG_DOT_R);
    c.setAttribute('fill', '#fff');
    c.setAttribute('stroke', '#111');
    c.setAttribute('stroke-width', '1.4');
    c.setAttribute('filter', 'url(#dot-shadow)');
    const title = document.createElementNS(NS, 'title');
    title.textContent = figLabelText(d);
    c.appendChild(title);
    g.appendChild(c);

    const t = document.createElementNS(NS, 'text');
    t.setAttribute('class', 'fig-label');
    t.dataset.figDrag = 'label';
    t.setAttribute('font-size', FIG_FONT_SIZE);
    t.setAttribute('font-weight', '600');
    t.setAttribute('fill', '#111');
    t.setAttribute('stroke', '#fff');
    t.setAttribute('stroke-width', '3');
    t.setAttribute('paint-order', 'stroke');
    setFigLabelLines(t, d);
    g.appendChild(t);

    const hit = document.createElementNS(NS, 'rect');
    hit.setAttribute('class', 'fig-label-hit');
    hit.setAttribute('fill', '#fff');
    hit.setAttribute('fill-opacity', '0.001');
    hit.setAttribute('stroke', 'transparent');
    hit.setAttribute('pointer-events', 'all');
    hit.dataset.figDrag = 'label';
    g.appendChild(hit);

    const arrowHandle = document.createElementNS(NS, 'circle');
    arrowHandle.setAttribute('class', 'fig-arrow-handle');
    arrowHandle.setAttribute('r', '5.2');
    arrowHandle.setAttribute('fill', '#fff');
    arrowHandle.setAttribute('stroke', '#1a73e8');
    arrowHandle.setAttribute('stroke-width', '1.6');
    arrowHandle.setAttribute('pointer-events', 'all');
    arrowHandle.dataset.figDrag = 'arrow';
    g.appendChild(arrowHandle);

    dsg.appendChild(g);
    figAnchorEnd(d);
    updateFigItem(g, d);
    items.push({ g, d });
  });
  if (freshSet.size) resolveFigOverlaps(items, freshSet);
  attachFigureDragHandlers(dsg);
}

function setupFigureControls() {
  const toggle = document.getElementById('figureModeToggle');
  const twoLineToggle = document.getElementById('figureTwoLineToggle');
  if (!toggle) return;
  toggle.addEventListener('change', () => {
    figureMode = toggle.checked;
    renderCIE();
    setStatus(figureMode
      ? '作図モード：ラベルをドラッグして位置調整できます（SVG/PDF出力に反映）'
      : '通常表示に戻しました', false);
  });
  twoLineToggle.addEventListener('change', () => {
    figureTwoLineLabels = twoLineToggle.checked;
    renderCIE();
  });
}
