// =========================================================
// 表示更新（データセット一覧・スペクトルPlotly・CIE色度図SVG）
// =========================================================
let plotConfigs = [{ id: 1, datasetIds: [], normalized: true, autoRange: true, xMin: '', xMax: '', yMin: '', yMax: '' }];
let plotSeq = 1;
let workspaceTabs = [{ id: 1, label: '解析画面' }];
let workspaceTabSeq = 1;
let activeWorkspaceTabId = 1;
let revealPlotFolderId = null;
let stokesPair = { absorptionId: null, emissionId: null };
let recordedStokesPairs = [];
let stokesRecordSeq = 0;

function plotLabel(plot, index) {
  return plot.name?.trim() || `図 ${index + 1}`;
}

function workspaceTabLabel(tab) {
  return tab.label || '解析画面';
}

function renderWorkspaceTabs() {
  const list = document.getElementById('workspaceTabList');
  if (!list) return;
  list.innerHTML = workspaceTabs.map(tab => `
    <div class="workspace-tab-item">
      <button class="workspace-tab" type="button" role="tab" data-tab-id="${tab.id}" aria-selected="${tab.id === activeWorkspaceTabId}" title="${esc(workspaceTabLabel(tab))}">${esc(workspaceTabLabel(tab))}</button>
      <button class="workspace-tab-close" type="button" data-close-tab="${tab.id}" aria-label="${esc(workspaceTabLabel(tab))}を閉じる" title="タブを閉じる">×</button>
    </div>`).join('');
}

function activateWorkspaceTab(id) {
  if (!workspaceTabs.some(tab => tab.id === Number(id))) return;
  activeWorkspaceTabId = Number(id);
  renderWorkspaceTabs();
  renderSpectrum();
}

function createPlotConfig() {
  const plot = { id: ++plotSeq, datasetIds: [], normalized: true, autoRange: true, xMin: '', xMax: '', yMin: '', yMax: '' };
  plotConfigs.push(plot);
  syncImportPlotTarget();
  renderList();
  renderSpectrum();
  return plot;
}

function createWorkspaceTab() {
  const id = ++workspaceTabSeq;
  workspaceTabs.push({ id, label: `解析画面 ${id}` });
  activateWorkspaceTab(workspaceTabs[workspaceTabs.length - 1].id);
}

function closeWorkspaceTab(id) {
  const index = workspaceTabs.findIndex(tab => tab.id === Number(id));
  if (index < 0) return;
  const wasActive = workspaceTabs[index].id === activeWorkspaceTabId;
  workspaceTabs.splice(index, 1);
  if (!workspaceTabs.length) {
    const id = ++workspaceTabSeq;
    workspaceTabs.push({ id, label: `解析画面 ${id}` });
    activeWorkspaceTabId = workspaceTabs[0].id;
  } else if (wasActive) {
    activeWorkspaceTabId = workspaceTabs[Math.max(0, index - 1)].id;
  }
  renderWorkspaceTabs();
  renderSpectrum();
}

function stokesMeasurement(absorptionId, emissionId) {
  const absorption = datasets.find(item => item.id === Number(absorptionId) && item.spectrumType === 'absorption');
  const emission = datasets.find(item => item.id === Number(emissionId) && item.spectrumType !== 'absorption' && !String(item.source || '').startsWith('as7341'));
  if (!absorption || !emission) return null;
  const absorptionPeak = peakFromSpec(absorption.spec);
  const emissionPeak = peakFromSpec(emission.spec);
  return {
    absorption,
    emission,
    absorptionWl: absorptionPeak.wl,
    emissionWl: emissionPeak.wl,
    deltaNm: emissionPeak.wl - absorptionPeak.wl,
    deltaCm: 1e7 * (1 / absorptionPeak.wl - 1 / emissionPeak.wl)
  };
}

function recordCurrentStokesPair() {
  const pair = stokesMeasurement(stokesPair.absorptionId, stokesPair.emissionId);
  if (!pair || recordedStokesPairs.some(item => item.absorptionId === pair.absorption.id && item.emissionId === pair.emission.id)) return;
  recordedStokesPairs.push({
    id: ++stokesRecordSeq,
    absorptionId: pair.absorption.id,
    emissionId: pair.emission.id,
    absorptionName: displayName(pair.absorption),
    emissionName: displayName(pair.emission),
    absorptionWl: pair.absorptionWl,
    emissionWl: pair.emissionWl,
    deltaNm: pair.deltaNm,
    deltaCm: pair.deltaCm
  });
}

function renderAll() {
  renderWorkspaceTabs();
  syncImportPlotTarget();
  renderList();
  renderSpectrum();
  renderCIE();
  renderStokesPairing();
  renderSpectrumDetails();
}

// サイドバーのデータセット一覧（チェックボックス・選択・削除）
function renderList() {
  const list = document.getElementById('dsList');
  const cnt = document.getElementById('dsCount');
  if (cnt) cnt.textContent = datasets.length ? `（${datasets.length}）` : '';
  const hadFolders = Boolean(list.querySelector('.ds-folder'));
  const openFolders = new Set([...list.querySelectorAll('.ds-folder[open]')].map(folder => folder.dataset.plotId));
  const renderRow = d => {
    const meta = { ...EMPTY_META, ...(d.meta || {}) };
    const isSolution = meta.state === 'solution';
    const hasMeta = meta.molecule || meta.condition || meta.state || meta.solvent;
    const sourceLabel = String(d.source || '').startsWith('as7341') ? 'AS7341 · ' : '';
    return `
    <div class="ds-row${d.id === selectedId ? ' selected' : ''}" data-id="${d.id}">
      <div class="ds-row-main">
        <input type="checkbox" class="ds-vis" ${d.visible ? 'checked' : ''} title="表示/非表示">
        <span class="ds-chip" style="background:${d.color}"></span>
        <span class="ds-info">
          <span class="ds-name" title="${esc(displayName(d))}">${esc(displayName(d))}</span>
        <span class="ds-meta"><span class="ds-sw" style="background:rgb(${d.rgb.join(',')})"></span>${sourceLabel}${d.spectrumType === 'absorption' ? '吸収' : `PL · x${sig3(d.x)} y${sig3(d.y)}`} · ${d.peakWl}nm${hasMeta ? ' · info' : ''}</span>
        </span>
        <button class="ds-edit" title="試料情報">情報</button>
        <button class="ds-del" title="削除">×</button>
      </div>
      ${d.id === selectedId ? `
        <div class="ds-meta-editor">
          <input class="ds-meta-molecule" type="text" value="${esc(meta.molecule)}" placeholder="化合物名 / 構造ラベル">
          <div class="meta-row">
            <select class="ds-spectrum-type" aria-label="スペクトル種類">
              <option value="pl" ${d.spectrumType !== 'absorption' ? 'selected' : ''}>PL（発光）</option>
              <option value="absorption" ${d.spectrumType === 'absorption' ? 'selected' : ''}>吸収</option>
            </select>
            <input class="ds-meta-condition" type="text" value="${esc(meta.condition)}" placeholder="条件 / 群（例: X1 + KPF6）">
          </div>
          <div class="meta-row">
            <select class="ds-meta-state" title="試料状態">
              <option value="" ${meta.state === '' ? 'selected' : ''}>状態未設定</option>
              <option value="solution" ${meta.state === 'solution' ? 'selected' : ''}>溶液中</option>
              <option value="powder" ${meta.state === 'powder' ? 'selected' : ''}>粉末</option>
              <option value="film" ${meta.state === 'film' ? 'selected' : ''}>薄膜</option>
              <option value="other" ${meta.state === 'other' ? 'selected' : ''}>その他</option>
            </select>
            <input class="ds-meta-solvent" type="text" value="${esc(meta.solvent)}" placeholder="溶媒" ${isSolution ? '' : 'disabled'}>
          </div>
          <button class="ds-meta-clear btn btn-sub" type="button">情報クリア</button>
        </div>` : ''}
    </div>`;
  };
  const folderMarkup = plotConfigs.map((plot, index) => {
    const members = datasets.filter(d => plot.datasetIds === null || plot.datasetIds.includes(d.id));
    const isOpen = Number(plot.id) === revealPlotFolderId || (hadFolders ? openFolders.has(String(plot.id)) : index === 0);
    return `<details class="ds-folder" data-plot-id="${plot.id}" ${isOpen ? 'open' : ''}>
      <summary><span class="ds-folder-label">${esc(plotLabel(plot, index))}</span><span>${members.length}</span></summary>
      <div class="ds-folder-items">${members.length ? members.map(renderRow).join('') : '<div class="ds-folder-empty">この図にはデータがありません</div>'}</div>
    </details>`;
  }).join('');
  const assignedIds = new Set(plotConfigs.flatMap(plot => plot.datasetIds === null ? datasets.map(d => d.id) : plot.datasetIds));
  const unassigned = datasets.filter(d => !assignedIds.has(d.id));
  const unassignedMarkup = unassigned.length ? `<details class="ds-folder ds-folder-unassigned" open>
    <summary>未割り当て<span>${unassigned.length}</span></summary><div class="ds-folder-items">${unassigned.map(renderRow).join('')}</div>
  </details>` : '';
  list.innerHTML = `${folderMarkup}${unassignedMarkup}`;
  revealPlotFolderId = null;
}

function syncImportPlotTarget() {
  const select = document.getElementById('importPlotTarget');
  if (!select) return;
  const current = Number(select.value);
  select.innerHTML = plotConfigs.map((plot, index) => `<option value="${plot.id}">${esc(plotLabel(plot, index))}</option>`).join('');
  select.value = plotConfigs.some(plot => plot.id === current) ? String(current) : String(plotConfigs[0]?.id || '');
}

function assignDatasetsToPlot(plotId, datasetIds) {
  const plot = plotConfigs.find(item => item.id === Number(plotId)) || plotConfigs[0];
  if (!plot) return;
  if (plot.datasetIds === null) plot.datasetIds = datasets.filter(d => !datasetIds.includes(d.id)).map(d => d.id);
  plot.datasetIds = [...new Set([...plot.datasetIds, ...datasetIds])];
  revealPlotFolderId = plot.id;
}

// スペクトルの表示スケールを切り替えて重ね描画する。
function renderSpectrum() {
  const collection = document.getElementById('plotCollection');
  if (!collection) return;
  const visiblePlots = plotConfigs;
  const openSettings = new Set([...collection.querySelectorAll('.plot-range-settings[open]')]
    .map(details => Number(details.closest('.plot-card')?.dataset.plotId)));
  collection.innerHTML = visiblePlots.map(plot => {
    const index = plotConfigs.indexOf(plot);
    return `
    <article class="view-card plot-card expandable" data-plot-id="${plot.id}" data-normalized="${plot.normalized}">
      <div class="plot-card-head">
        <input class="plot-name-input" type="text" value="${esc(plot.name || '')}" placeholder="図 ${index + 1}" aria-label="図 ${index + 1} の名前" title="図の名前">
        <label class="plot-normalization-toggle" title="この図の各スペクトルをピーク強度で正規化">
          <input type="checkbox" class="plot-normalize-toggle" ${plot.normalized ? 'checked' : ''}> ピーク正規化
        </label>
        <button type="button" class="plot-delete" title="この図を削除" aria-label="この図を削除">×</button>
      </div>
      <div class="plot-datasets">${datasets.filter(d => plot.datasetIds === null || plot.datasetIds.includes(d.id)).map(d => `<span class="plot-dataset-name${d.visible ? '' : ' is-hidden'}" title="${esc(displayName(d))}"><i style="--trace-color:${d.color}"></i>${esc(displayName(d))}</span>`).join('') || '<span class="plot-empty">スペクトルを読み込んでください</span>'}</div>
      <details class="plot-range-settings"><summary>軸範囲</summary>
        <label class="plot-auto-range"><input type="checkbox" class="plot-auto-toggle" ${plot.autoRange ? 'checked' : ''}> 自動</label>
        <div class="plot-range-fields" ${plot.autoRange ? 'hidden' : ''}>
          ${[['xMin','x min'],['xMax','x max'],['yMin','y min'],['yMax','y max']].map(([key,label]) => `<label>${label}<input type="number" step="any" class="plot-range-value" data-key="${key}" value="${esc(plot[key])}" aria-label="${label}"></label>`).join('')}
        </div>
      </details>
      <div id="spectrumPlot-${plot.id}" class="plot-fill js-spectrum-plot"></div>
    </article>`;
  }).join('');

  collection.querySelectorAll('.plot-card').forEach(card => {
    if (openSettings.has(Number(card.dataset.plotId))) card.querySelector('.plot-range-settings').open = true;
  });
  plotConfigs.forEach(drawSpectrumPlot);
}

function drawSpectrumPlot(plot) {
    const div = document.getElementById(`spectrumPlot-${plot.id}`);
    if (!div) return;
    const chosen = plot.datasetIds === null ? datasets : datasets.filter(d => plot.datasetIds.includes(d.id));
    const vis = chosen.filter(d => d.visible);
    const traces = vis.map(d => {
      const mx = Math.max(...d.spec.map(p => p.I), 1e-9);
      return { x: d.spec.map(p => p.wl), y: plot.normalized ? d.spec.map(p => p.I / mx) : d.spec.map(p => p.I), name: displayName(d), type: 'scatter', mode: 'lines', line: { color: d.color, width: 2 }, hovertemplate: `%{x} nm<br>%{y:.4g}<extra>${esc(displayName(d))}</extra>` };
    });
    const range = key => Number.isFinite(Number(plot[key])) && plot[key] !== '' ? Number(plot[key]) : null;
    const axisRange = (minKey, maxKey) => {
      const min = range(minKey), max = range(maxKey);
      return !plot.autoRange && min !== null && max !== null && max > min ? [min, max] : undefined;
    };
    Plotly.react(div, traces, {
      margin: { t: 14, r: 12, l: 56, b: 44 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
      xaxis: { title: 'Wavelength (nm)', gridcolor: '#eee', range: axisRange('xMin','xMax'), autorange: plot.autoRange || !axisRange('xMin','xMax') },
      yaxis: { title: plot.normalized ? 'Normalized intensity / absorbance' : 'Intensity / absorbance (a.u.)', gridcolor: '#eee', range: axisRange('yMin','yMax'), autorange: plot.autoRange || !axisRange('yMin','yMax') },
      showlegend: vis.length > 1, legend: { orientation: 'h', y: 1.12 }, autosize: true
    }, { responsive: true, displayModeBar: true, displaylogo: false });
}

function setupPlotControls() {
  const collection = document.getElementById('plotCollection');
  document.getElementById('addPlotBtn').addEventListener('click', () => {
    createPlotConfig();
  });
  collection.addEventListener('change', e => {
    const card = e.target.closest('.plot-card');
    if (!card) return;
    const plot = plotConfigs.find(item => item.id === Number(card.dataset.plotId));
    if (!plot) return;
    if (e.target.matches('.plot-normalize-toggle')) {
      plot.normalized = e.target.checked;
      card.dataset.normalized = String(plot.normalized);
      drawSpectrumPlot(plot);
    } else if (e.target.matches('.plot-auto-toggle')) {
      plot.autoRange = e.target.checked;
      card.querySelector('.plot-range-fields').hidden = plot.autoRange;
      renderSpectrum();
    }
  });
  collection.addEventListener('input', e => {
    if (e.target.matches('.plot-name-input')) {
      const card = e.target.closest('.plot-card');
      const plot = plotConfigs.find(item => item.id === Number(card?.dataset.plotId));
      if (!plot) return;
      plot.name = e.target.value;
      const index = plotConfigs.indexOf(plot);
      const name = plotLabel(plot, index);
      const folder = document.querySelector(`.ds-folder[data-plot-id="${plot.id}"] .ds-folder-label`);
      if (folder) folder.textContent = name;
      const option = document.querySelector(`#importPlotTarget option[value="${plot.id}"]`);
      if (option) option.textContent = name;
      renderWorkspaceTabs();
      return;
    }
    if (!e.target.matches('.plot-range-value')) return;
    const card = e.target.closest('.plot-card');
    const plot = plotConfigs.find(item => item.id === Number(card?.dataset.plotId));
    if (!plot) return;
    plot[e.target.dataset.key] = e.target.value;
    drawSpectrumPlot(plot);
  });
  collection.addEventListener('click', e => {
    const button = e.target.closest('.plot-delete');
    if (!button) return;
    if (plotConfigs.length === 1) { setStatus('図は最低1つ必要です', true); return; }
    plotConfigs = plotConfigs.filter(item => item.id !== Number(button.closest('.plot-card').dataset.plotId));
    syncImportPlotTarget();
    renderList();
    renderSpectrum();
  });
}

function integrateSamples(spec, valueAt) {
  let total = 0;
  for (let i = 1; i < spec.length; i++) {
    const dx = spec[i].wl - spec[i - 1].wl;
    total += (valueAt(spec[i - 1]) + valueAt(spec[i])) * dx / 2;
  }
  return total;
}

function peakHalfWidth(spec, peakIndex) {
  const level = spec[peakIndex].I / 2;
  let left = peakIndex;
  while (left > 0 && spec[left - 1].I > level) left--;
  if (left === 0) return NaN;
  const leftA = spec[left - 1], leftB = spec[left];
  const leftCross = leftA.wl + (level - leftA.I) * (leftB.wl - leftA.wl) / (leftB.I - leftA.I);

  let right = peakIndex;
  while (right < spec.length - 1 && spec[right + 1].I > level) right++;
  if (right === spec.length - 1) return NaN;
  const rightA = spec[right], rightB = spec[right + 1];
  const rightCross = rightA.wl + (level - rightA.I) * (rightB.wl - rightA.wl) / (rightB.I - rightA.I);
  return rightCross - leftCross;
}

function findMajorSpectrumPeaks(spec) {
  const maxI = Math.max(...spec.map(point => point.I), 0);
  if (!(maxI > 0)) return [];
  const minI = maxI * 0.05;
  const peaks = [];
  let start = 0;
  while (start < spec.length) {
    let end = start;
    while (end + 1 < spec.length && spec[end + 1].I === spec[start].I) end++;
    const level = spec[start].I;
    const leftI = start === 0 ? -Infinity : spec[start - 1].I;
    const rightI = end === spec.length - 1 ? -Infinity : spec[end + 1].I;
    if (level >= minI && level > leftI && level > rightI) {
      const index = Math.floor((start + end) / 2);
      peaks.push({ wl: (spec[start].wl + spec[end].wl) / 2, I: level, index });
    }
    start = end + 1;
  }
  return peaks.sort((a, b) => a.wl - b.wl);
}

function formatAnalysisValue(value, unit = '') {
  if (!Number.isFinite(value)) return '算出不可';
  return `${Number(value).toPrecision(4)}${unit}`;
}

function renderStokesPairing() {
  const panel = document.getElementById('stokesPanel');
  if (!panel) return;
  const absorptions = datasets.filter(item => item.spectrumType === 'absorption');
  const emissions = datasets.filter(item => item.spectrumType !== 'absorption' && !String(item.source || '').startsWith('as7341'));
  const validAbsorptionIds = new Set(absorptions.map(item => item.id));
  const validEmissionIds = new Set(emissions.map(item => item.id));
  if (!validAbsorptionIds.has(stokesPair.absorptionId)) stokesPair.absorptionId = absorptions[0]?.id ?? null;
  if (!validEmissionIds.has(stokesPair.emissionId)) stokesPair.emissionId = emissions[0]?.id ?? null;
  if (!absorptions.length || !emissions.length) {
    panel.innerHTML = '<div class="stokes-content"><p class="stokes-empty">吸収スペクトルとPLスペクトルを読み込むと、組み合わせを選択できます。</p></div>';
    return;
  }
  const measurement = stokesMeasurement(stokesPair.absorptionId, stokesPair.emissionId);
  const recorded = recordedStokesPairs.some(item => item.absorptionId === stokesPair.absorptionId && item.emissionId === stokesPair.emissionId);
  const options = (items, selectedId) => items.map(item => `<option value="${item.id}" ${item.id === selectedId ? 'selected' : ''}>${esc(displayName(item))} · ${peakFromSpec(item.spec).wl.toFixed(2)} nm</option>`).join('');
  panel.innerHTML = `<div class="stokes-content">
    <div class="stokes-help">各スペクトルの最大ピーク間</div>
    <div class="stokes-pair-selectors">
      <label>吸収<select class="stokes-pair-select" data-pair="absorptionId" aria-label="吸収スペクトル">${options(absorptions, stokesPair.absorptionId)}</select></label>
      <label>PL<select class="stokes-pair-select" data-pair="emissionId" aria-label="PLスペクトル">${options(emissions, stokesPair.emissionId)}</select></label>
    </div>
    <div class="stokes-results">
      <div><span>吸収 λmax</span><strong>${measurement ? measurement.absorptionWl.toFixed(2) : '—'} nm</strong></div>
      <div><span>PL λmax</span><strong>${measurement ? measurement.emissionWl.toFixed(2) : '—'} nm</strong></div>
      <div><span>Δλ (PL − 吸収)</span><strong>${formatAnalysisValue(measurement?.deltaNm, ' nm')}</strong></div>
      <div><span>波数差</span><strong>${formatAnalysisValue(measurement?.deltaCm, ' cm⁻¹')}</strong></div>
    </div>
    <button type="button" class="btn btn-sub stokes-record-btn" ${!measurement || recorded ? 'disabled' : ''}>${recorded ? '記録済み' : 'ペアを記録'}</button>
    ${recordedStokesPairs.length ? `<div class="stokes-records-wrap">
      <div class="stokes-records-title">記録済みペア <span>${recordedStokesPairs.length}</span></div>
      <table class="stokes-records"><thead><tr><th>ペア / λabs・λPL</th><th>Δλ</th><th>Δν</th><th></th></tr></thead><tbody>
        ${recordedStokesPairs.map(item => `<tr>
          <td title="${esc(item.absorptionName)} / ${esc(item.emissionName)}"><span>${esc(item.absorptionName)} → ${esc(item.emissionName)}</span><small>${item.absorptionWl.toFixed(2)} / ${item.emissionWl.toFixed(2)} nm</small></td>
          <td>${formatAnalysisValue(item.deltaNm, ' nm')}</td><td>${formatAnalysisValue(item.deltaCm, ' cm⁻¹')}</td>
          <td><button type="button" class="stokes-remove-btn" data-id="${item.id}" title="この記録を削除" aria-label="この記録を削除">×</button></td>
        </tr>`).join('')}
      </tbody></table>
    </div>` : ''}
  </div>`;
}

function renderSpectrumDetails() {
  const panel = document.getElementById('spectrumDetails');
  const title = document.getElementById('spectrumDetailsTitle');
  if (!panel) return;
  const d = datasets.find(item => item.id === selectedId);
  if (!d || !d.spec?.length) {
    panel.innerHTML = '<div class="analysis-empty">スペクトルを読み込んで一覧から選択してください。</div>';
    if (title) title.textContent = '';
    return;
  }

  const spec = d.spec;
  const mainPeak = peakFromSpec(spec);
  const peaks = findMajorSpectrumPeaks(spec);
  const positiveArea = integrateSamples(spec, point => Math.max(0, point.I));
  const firstMoment = integrateSamples(spec, point => Math.max(0, point.I) * point.wl);
  const centroid = positiveArea > 0 ? firstMoment / positiveArea : NaN;
  const secondMoment = centroid === centroid
    ? integrateSamples(spec, point => Math.max(0, point.I) * (point.wl - centroid) ** 2)
    : NaN;
  const rmsWidth = positiveArea > 0 ? Math.sqrt(Math.max(0, secondMoment / positiveArea)) : NaN;
  const isAbsorption = d.spectrumType === 'absorption';
  const xyz = isAbsorption ? null : spectrumToXYZ(spec);
  const colorHex = `#${d.rgb.map(value => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
  const sourceName = isAbsorption ? '吸収スペクトル' : (String(d.source || '').startsWith('as7341') ? 'AS7341測定CSV' : 'PLスペクトル');
  const peakRows = peaks.length
    ? peaks.map((peak, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>${peak.wl.toFixed(2)}</td>
          <td>${formatAnalysisValue(peak.I)}</td>
          <td>${(peak.I / mainPeak.I * 100).toFixed(1)}%</td>
          <td>${formatAnalysisValue(peakHalfWidth(spec, peak.index), ' nm')}</td>
        </tr>`).join('')
    : '<tr><td colspan="5" class="analysis-empty-cell">表示しきい値（全体最大の5%）以上の局所極大はありません。</td></tr>';

  if (title) title.textContent = displayName(d);
  panel.innerHTML = `
    <div class="analysis-meta-line"><span>${esc(sourceName)}</span><span>${esc(formatSampleCondition(d.meta || {}))}</span><span>${spec.length} points · ${spec[0].wl}–${spec[spec.length - 1].wl} nm</span></div>
    <div class="analysis-metrics">
      <div class="analysis-metric analysis-metric-primary"><span>全体最大ピーク</span><strong>${mainPeak.wl.toFixed(2)} nm</strong><small>${formatAnalysisValue(mainPeak.I)} a.u.</small></div>
      <div class="analysis-metric"><span>積分強度</span><strong>${formatAnalysisValue(positiveArea)}</strong><small>a.u. · nm</small></div>
      <div class="analysis-metric"><span>スペクトル重心</span><strong>${formatAnalysisValue(centroid, ' nm')}</strong><small>強度加重平均波長</small></div>
      <div class="analysis-metric"><span>主ピーク FWHM</span><strong>${formatAnalysisValue(peakHalfWidth(spec, spec.indexOf(mainPeak)), ' nm')}</strong><small>半値全幅</small></div>
      <div class="analysis-metric"><span>CIE 1931 x</span><strong>${isAbsorption ? '—' : d.x.toFixed(5)}</strong><small>${isAbsorption ? '吸収スペクトルには適用しません' : '2°標準観測者'}</small></div>
      <div class="analysis-metric"><span>CIE 1931 y</span><strong>${isAbsorption ? '—' : d.y.toFixed(5)}</strong><small>${isAbsorption ? '吸収スペクトルには適用しません' : '2°標準観測者'}</small></div>
      <div class="analysis-metric"><span>色表示</span><strong class="analysis-color-value">${isAbsorption ? '—' : `<i style="--sample-color:${colorHex}"></i>${colorHex.toUpperCase()}`}</strong><small>${isAbsorption ? '発光色の比較対象外' : `最近傍: ${esc(d.matched?.ja || '—')}`}</small></div>
      <div class="analysis-metric"><span>スペクトル幅</span><strong>${formatAnalysisValue(rmsWidth, ' nm')}</strong><small>RMS幅</small></div>
    </div>
    ${xyz ? `<div class="analysis-xyz"><span>CIE XYZ（相対値）</span><b>X ${formatAnalysisValue(xyz.X)}</b><b>Y ${formatAnalysisValue(xyz.Y)}</b><b>Z ${formatAnalysisValue(xyz.Z)}</b></div>` : ''}
    <div class="analysis-peaks-wrap">
      <div class="analysis-section-heading">検出した極大 <span>全体最大の5%以上 · ${peaks.length} peaks</span></div>
      <div class="analysis-table-scroll">
        <table class="analysis-peaks">
          <thead><tr><th>#</th><th>波長 (nm)</th><th>強度 (a.u.)</th><th>相対強度</th><th>FWHM</th></tr></thead>
          <tbody>${peakRows}</tbody>
        </table>
      </div>
    </div>`;
}

// CIE図に表示中の全点をプロット
function xyToSvg(x, y) {
  return { px: 60 + x * 410 / 0.8, py: 476 - y * 461 / 0.9 };
}

function renderCIE() {
  const datasetGroup = document.getElementById('dataset-group');
  if (!datasetGroup) return;
  datasetGroup.innerHTML = '';
  const NS = 'http://www.w3.org/2000/svg';
  const visList = datasets.filter(d => d.visible && d.spectrumType !== 'absorption' && Number.isFinite(d.x) && Number.isFinite(d.y));
  if (figureMode) {
    drawFigureDatasets(datasetGroup, visList);
    return;
  }
  visList.forEach(d => {
    const { px, py } = xyToSvg(d.x, d.y);
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', px); c.setAttribute('cy', py); c.setAttribute('r', 7);
    c.setAttribute('fill', `rgb(${d.rgb.join(',')})`);
    c.setAttribute('stroke', d.color); c.setAttribute('stroke-width', '2.5');
    c.setAttribute('filter', 'url(#dot-shadow)');
    datasetGroup.appendChild(c);
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', px + 10); t.setAttribute('y', py - 8);
    t.setAttribute('font-size', 16); t.setAttribute('fill', '#222');
    t.setAttribute('stroke', '#fff'); t.setAttribute('stroke-width', '0.6');
    t.setAttribute('paint-order', 'stroke');
    if (figureTwoLineLabels) {
      const nameLine = document.createElementNS(NS, 'tspan');
      nameLine.setAttribute('x', px + 10);
      nameLine.setAttribute('y', py - 8);
      nameLine.textContent = displayName(d);
      const coordinateLine = document.createElementNS(NS, 'tspan');
      coordinateLine.setAttribute('x', px + 10);
      coordinateLine.setAttribute('y', py + 10);
      coordinateLine.textContent = `(${sig3(d.x)}, ${sig3(d.y)})`;
      t.append(nameLine, coordinateLine);
    } else {
      t.textContent = displayName(d);
    }
    datasetGroup.appendChild(t);
  });
}
