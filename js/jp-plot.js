// =========================================================
// 日本の伝統色プロット（検索・追加・一覧・CIE図への任意表示）
//   伝統色DB JP_COLORS は jp_colors.js で定義。
// =========================================================
let jpPlotColors = [];  // 色度図に任意表示する日本の伝統色
const JP_LABEL_LIMIT = 30;

function renderJpColorList() {
  const list = document.getElementById('jpColorList');
  if (!list) return;
  if (!jpPlotColors.length) {
    list.innerHTML = '<div class="ds-empty">伝統色は未追加です</div>';
    return;
  }
  const summary = jpPlotColors.length > 40
    ? `<div class="jp-summary">${jpPlotColors.length}色をプロット中</div>`
    : '';
  list.innerHTML = jpPlotColors.map(c => `
    <div class="jp-row" data-key="${esc(c.key)}">
      <span class="jp-swatch" style="background:${c.hex}"></span>
      <span class="jp-info">
        <span class="jp-name" title="${esc(c.ja)}">${esc(c.ja)}</span>
        <span class="jp-meta">${esc(c.en)} · ${c.hex} · x${sig3(c.x)} y${sig3(c.y)}</span>
      </span>
      <button class="jp-del" title="削除">×</button>
    </div>`).join('') + summary;
}

function setupJpColorPicker() {
  const options = document.getElementById('jpColorOptions');
  if (!options || typeof JP_COLORS === 'undefined') return;
  options.innerHTML = JP_COLORS.map(c =>
    `<option value="${esc(`${c.ja} / ${c.en} / ${c.hex}`)}"></option>`
  ).join('');
}

function findJpColorFromInput(value) {
  const q = normKey(value);
  if (!q) return null;
  return JP_COLORS.find(c => {
    const label = normKey(`${c.ja}/${c.en}/${c.hex}`);
    return q === normKey(c.ja) || q === normKey(c.en) || q === normKey(c.hex) || label.startsWith(q);
  }) || JP_COLORS.find(c => {
    const label = normKey(`${c.ja}/${c.en}/${c.hex}`);
    return label.includes(q);
  }) || null;
}

function addJpPlotColor(color) {
  const key = `${color.ja}-${color.hex}`;
  if (jpPlotColors.some(c => c.key === key)) {
    setStatus(`「${color.ja}」は追加済みです`, false);
    return false;
  }
  jpPlotColors.push({ ...color, key });
  renderJpColorList();
  renderCIE();
  setStatus(`伝統色を追加：${color.ja}（x${sig3(color.x)} y${sig3(color.y)}）`, false);
  return true;
}

function addAllJpPlotColors() {
  const existing = new Set(jpPlotColors.map(c => c.key));
  let added = 0;
  for (const color of JP_COLORS) {
    const key = `${color.ja}-${color.hex}`;
    if (existing.has(key)) continue;
    jpPlotColors.push({ ...color, key });
    existing.add(key);
    added++;
  }
  renderJpColorList();
  renderCIE();
  setStatus(`日本の伝統色 ${jpPlotColors.length}色をプロットしました（新規追加 ${added}色）`, false);
}

function setupJpColorControls() {
  document.getElementById('addJpColorBtn').onclick = () => {
    const input = document.getElementById('jpColorInput');
    const color = findJpColorFromInput(input.value);
    if (!color) { setStatus('該当する伝統色が見つかりません', true); return; }
    if (addJpPlotColor(color)) input.value = '';
  };

  document.getElementById('jpColorInput').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    document.getElementById('addJpColorBtn').click();
  });

  document.getElementById('addAllJpColorBtn').onclick = addAllJpPlotColors;

  document.getElementById('clearJpColorBtn').onclick = () => {
    jpPlotColors = [];
    renderJpColorList();
    renderCIE();
    setStatus('伝統色プロットをクリアしました', false);
  };

  document.getElementById('jpColorList').addEventListener('click', e => {
    if (!e.target.classList.contains('jp-del')) return;
    const key = e.target.closest('.jp-row').dataset.key;
    jpPlotColors = jpPlotColors.filter(c => c.key !== key);
    renderJpColorList();
    renderCIE();
  });
}
