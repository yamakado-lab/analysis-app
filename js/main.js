// =========================================================
// UI配線・初期化（ファイル入力・一覧操作・モーダル・公開API）
//   各機能の実装は js/ 以下の機能別ファイルを参照：
//     utils.js       共通ユーティリティ
//     colorimetry.js 測色計算（パース・XYZ・色度）
//     datasets.js    データセット管理
//     fluorometer.js AS7341測定アプリCSVの取り込み
//     render.js      一覧・スペクトル・CIE図の描画
//     figure.js      作図モード（論文図スタイルのCIEプロット）
//     export.js      PNG / SVG / PDF / コピー出力
// =========================================================

// ---- サンプルスペクトル（ガウス形状を生成） ----
const SAMPLE_DEFS = [
  ['サンプル緑(535)', 535, 19],
  ['サンプル青(460)', 460, 14],
  ['サンプル橙(600)', 600, 22]
];
let _sampleSeq = 0;
function makeGaussianText(c, s) {
  let t = '# wavelength_nm, intensity\n';
  for (let wl = 380; wl <= 780; wl++) t += `${wl}, ${Math.exp(-0.5 * ((wl - c) / s) ** 2).toFixed(5)}\n`;
  return t;
}

// ---- スペクトル入力（ファイル・サンプル・全クリア） ----
function setupInputControls() {
  // サンプルを1つ追加（緑→青→橙の順で巡回）
  document.getElementById('sampleBtn').onclick = () => {
    const [name, c, s] = SAMPLE_DEFS[_sampleSeq++ % SAMPLE_DEFS.length];
    const ds = addDataset(name, makeGaussianText(c, s));
    if (ds) {
      const targetPlotId = Number(document.getElementById('importPlotTarget').value);
      assignDatasetsToPlot(targetPlotId, [ds.id]);
      renderAll(); setStatus(`図 ${plotConfigs.findIndex(p => p.id === targetPlotId) + 1} に追加：${ds.name}`, false);
    }
  };

  // 全クリア
  document.getElementById('clearBtn').onclick = () => {
    datasets = []; selectedId = null;
    renderAll();
    setStatus('全てクリアしました', false);
  };

  // 複数ファイル読み込み → それぞれ重ねる
  document.getElementById('fileInput').onchange = (e) => {
    const files = [...e.target.files];
    if (!files.length) return;
    const targetPlotId = Number(document.getElementById('importPlotTarget').value);
    let pending = files.length, added = 0;
    files.forEach(f => {
      const reader = new FileReader();
      reader.onload = ev => {
        const name = f.name.replace(/\.[^.]+$/, '');
        const text = String(ev.target.result || '');
        const beforeIds = new Set(datasets.map(d => d.id));
        const fluoroAdded = importFluoroCsvText(text, name);
        if (fluoroAdded) added += fluoroAdded;
        else if (addDataset(name, text)) added++;
        const addedIds = datasets.filter(d => !beforeIds.has(d.id)).map(d => d.id);
        assignDatasetsToPlot(targetPlotId, addedIds);
        if (--pending === 0) {
          renderAll();
          setStatus(`図 ${plotConfigs.findIndex(p => p.id === targetPlotId) + 1} に ${added} 件を追加`, added === 0);
        }
      };
      reader.readAsText(f);
    });
    e.target.value = '';   // 同じファイルを再選択できるように
  };
}

// ---- データセット一覧のイベント（委譲） ----
function readMetaFromRow(row) {
  const state = row.querySelector('.ds-meta-state')?.value || '';
  const solvent = row.querySelector('.ds-meta-solvent')?.value.trim() || '';
  return {
    molecule: row.querySelector('.ds-meta-molecule')?.value.trim() || '',
    condition: row.querySelector('.ds-meta-condition')?.value.trim() || '',
    state,
    solvent: state === 'solution' ? solvent : ''
  };
}

function updateDatasetMetaFromRow(row, options = {}) {
  const d = datasets.find(x => x.id === +row.dataset.id);
  if (!d) return;
  d.meta = { ...EMPTY_META, ...readMetaFromRow(row) };
  if (selectedId !== d.id) selectedId = d.id;
  if (options.rerenderList) renderList();
  document.querySelectorAll(`.ds-row[data-id="${d.id}"]`).forEach(item => {
    const rowName = item.querySelector('.ds-name');
    if (rowName) { rowName.textContent = displayName(d); rowName.title = displayName(d); }
    const rowMeta = item.querySelector('.ds-meta');
    if (rowMeta) rowMeta.innerHTML = `<span class="ds-sw" style="background:rgb(${d.rgb.join(',')})"></span>${String(d.source || '').startsWith('as7341') ? 'AS7341 · ' : ''}${d.spectrumType === 'absorption' ? '吸収' : `PL · x${sig3(d.x)} y${sig3(d.y)}`} · ${d.peakWl}nm${d.meta.molecule || d.meta.condition || d.meta.state || d.meta.solvent ? ' · info' : ''}`;
    const values = [
      ['.ds-meta-molecule', d.meta.molecule], ['.ds-meta-condition', d.meta.condition],
      ['.ds-meta-state', d.meta.state], ['.ds-meta-solvent', d.meta.solvent]
    ];
    values.forEach(([selector, value]) => {
      const input = item.querySelector(selector);
      if (input && input.value !== (value || '')) input.value = value || '';
    });
  });
  renderSpectrum();
  renderCIE();
  renderSpectrumDetails();
  setStatus(`試料情報を更新：${displayName(d)}`, false);
}

function setupDatasetListControls() {
  const dsListEl = document.getElementById('dsList');
  dsListEl.addEventListener('change', e => {
    const row = e.target.closest('.ds-row');
    if (!row) return;
    if (e.target.classList.contains('ds-vis')) {
      const id = +row.dataset.id;
      const d = datasets.find(x => x.id === id);
      if (d) { d.visible = e.target.checked; renderSpectrum(); renderCIE(); }
      return;
    }
    if (e.target.classList.contains('ds-meta-state')) {
      const solvent = row.querySelector('.ds-meta-solvent');
      if (solvent) {
        const isSolution = e.target.value === 'solution';
        solvent.disabled = !isSolution;
        if (!isSolution) solvent.value = '';
      }
      updateDatasetMetaFromRow(row, { rerenderList: true });
      return;
    }
    if (e.target.classList.contains('ds-spectrum-type')) {
      const d = datasets.find(x => x.id === +row.dataset.id);
      if (d) {
        d.spectrumType = e.target.value;
        if (d.spectrumType === 'absorption') {
          d.x = d.y = null; d.rgb = [130, 130, 130]; d.matched = null;
        } else {
          const XYZ = spectrumToXYZ(d.spec), sum = XYZ.X + XYZ.Y + XYZ.Z;
          d.x = XYZ.X / sum; d.y = XYZ.Y / sum;
          d.rgb = xyToVividRGB(d.x, d.y); d.matched = findNearestColorEmission(d.x, d.y);
        }
        selectedId = d.id;
        renderAll();
      }
      return;
    }
  });
  dsListEl.addEventListener('input', e => {
    const row = e.target.closest('.ds-row');
    if (!row) return;
    if (!e.target.matches('.ds-meta-molecule, .ds-meta-condition, .ds-meta-solvent')) return;
    updateDatasetMetaFromRow(row);
  });
  dsListEl.addEventListener('click', e => {
    const row = e.target.closest('.ds-row');
    if (!row) return;
    const id = +row.dataset.id;
    if (e.target.classList.contains('ds-del')) { removeDataset(id); renderAll(); return; }
    if (e.target.classList.contains('ds-meta-clear')) {
      const d = datasets.find(x => x.id === id);
      if (d) d.meta = { ...EMPTY_META };
      selectedId = id;
      renderList();
      renderSpectrumDetails();
      renderSpectrum();
      renderCIE();
      setStatus(`試料情報をクリア：${d?.name || ''}`, false);
      return;
    }
    if (e.target.closest('.ds-meta-editor')) return;
    if (e.target.classList.contains('ds-vis')) return;   // チェックボックスはchangeで処理
    selectedId = id;
    renderList(); renderSpectrumDetails();
  });
}

// ---- プロットと解析パネルの拡大 ----
function setupModal() {
  const modalOverlay = document.getElementById('analysis-modal-overlay');
  const modalBody    = document.getElementById('analysis-modal-body');

  document.getElementById('viewer').addEventListener('click', e => {
      const card = e.target.closest('.view-card.expandable');
      if (!card || !document.getElementById('viewer').contains(card)) return;
      if (e.target.closest('button, input, a, label, summary, .plot-range-settings, .plot-datasets, .fig-item')) return;

      modalBody.innerHTML = '';
      const clone = card.cloneNode(true);
      clone.style.cssText = 'cursor:default;flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;';
      clone.querySelector('.fig-toggle')?.remove();
      clone.querySelector('.plot-delete')?.remove();
      clone.querySelector('.plot-normalization-toggle')?.remove();
      clone.querySelector('.plot-range-settings')?.remove();
      const plotNameInput = clone.querySelector('.plot-name-input');
      if (plotNameInput) {
        const plotName = document.createElement('strong');
        plotName.textContent = plotNameInput.value || plotNameInput.placeholder;
        plotNameInput.replaceWith(plotName);
      }
      modalBody.appendChild(clone);

      // 先にモーダルを表示してサイズを確定
      modalOverlay.classList.add('open');

      // ── Plotly スペクトル ──
      const plotSrc = card.querySelector('.js-plotly-plot');
      if (plotSrc && plotSrc.data) {
        const plotDst = clone.querySelector('.js-spectrum-plot');
        if (plotDst) {
          const traceData = JSON.parse(JSON.stringify(plotSrc.data));
          plotDst.className = '';
          plotDst.removeAttribute('style');
          plotDst.innerHTML = '';
          plotDst.style.flex = '1';
          plotDst.style.minHeight = '0';
          Plotly.newPlot(plotDst, traceData, {
            margin: { t: 20, r: 20, l: 60, b: 50 },
            paper_bgcolor: 'rgba(0,0,0,0)',
            plot_bgcolor: 'rgba(0,0,0,0)',
            xaxis: { title: 'Wavelength (nm)', gridcolor: '#eee' },
            yaxis: { title: card.dataset.normalized === 'true' ? 'Normalized intensity / absorbance' : 'Intensity / absorbance (a.u.)', gridcolor: '#eee', rangemode: 'tozero' },
            showlegend: plotSrc.data.length > 1,
            legend: { orientation: 'h', y: 1.12 },
            autosize: true
          }, { responsive: true, displayModeBar: true, displaylogo: false });
          Plotly.Plots.resize(plotDst);
        }
      }

      // ── CIE 色度図 SVG ──
      const svg = clone.querySelector('#cie-svg');
      if (svg) {
        svg.style.maxWidth = 'none';
        svg.style.width    = 'auto';
        svg.style.height   = '100%';
        svg.style.maxHeight = '100%';
        if (typeof attachFigureDragHandlers === 'function') attachFigureDragHandlers(svg);
      }
  });

  function closeModal() {
    modalOverlay.classList.remove('open');
    modalBody.innerHTML = '';
  }
  document.getElementById('analysis-modal-close').onclick = closeModal;
  modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
}

function setupStokesControls() {
  const panel = document.getElementById('stokesPanel');
  panel.addEventListener('change', e => {
    if (!e.target.matches('.stokes-pair-select')) return;
    stokesPair[e.target.dataset.pair] = Number(e.target.value);
    renderStokesPairing();
  });
  panel.addEventListener('click', e => {
    if (e.target.closest('.stokes-record-btn')) {
      recordCurrentStokesPair();
      renderStokesPairing();
    } else if (e.target.closest('.stokes-remove-btn')) {
      const id = Number(e.target.closest('.stokes-remove-btn').dataset.id);
      recordedStokesPairs = recordedStokesPairs.filter(item => item.id !== id);
      renderStokesPairing();
    }
  });
}

function setupAnalysisSidebar() {
  const sidebar = document.getElementById('sidebar');
  const drawer = document.getElementById('sidebarDrawer');
  const title = document.getElementById('drawerTitle');
  const closeButton = document.getElementById('sidebarClose');
  const buttons = [...sidebar.querySelectorAll('[data-sidebar-view]')];
  const panels = [...drawer.querySelectorAll('[data-sidebar-panel]')];
  const titles = {
    import: 'スペクトル読み込み',
    datasets: '読み込み済みデータ',
    stokes: 'ストークスシフト',
    export: 'エクスポート'
  };

  function showPanel(view, open = true) {
    sidebar.classList.toggle('sidebar-open', open);
    drawer.hidden = !open;
    buttons.forEach(button => {
      const active = open && button.dataset.sidebarView === view;
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
      button.setAttribute('aria-expanded', String(active));
    });
    panels.forEach(panel => { panel.hidden = !open || panel.dataset.sidebarPanel !== view; });
    title.textContent = titles[view] || '解析設定';
  }

  buttons.forEach(button => button.addEventListener('click', () => {
    const active = button.getAttribute('aria-current') === 'page';
    showPanel(button.dataset.sidebarView, !active);
  }));
  closeButton.addEventListener('click', () => showPanel('', false));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && sidebar.classList.contains('sidebar-open')) showPanel('', false);
  });
  showPanel('import', window.matchMedia('(min-width: 961px)').matches);
}

function setupWorkspaceTabs() {
  const list = document.getElementById('workspaceTabList');
  const addButton = document.getElementById('addWorkspaceTabBtn');

  addButton.addEventListener('click', () => createWorkspaceTab());
  list.addEventListener('click', event => {
    const close = event.target.closest('[data-close-tab]');
    if (close) {
      closeWorkspaceTab(close.dataset.closeTab);
      return;
    }
    const tab = event.target.closest('[data-tab-id]');
    if (tab) activateWorkspaceTab(tab.dataset.tabId);
  });
}

// ---- 外部公開API（他アプリ・組み込み用） ----
window.PLColorimetry = {
  addSpectrumText: addDataset,
  addAs7341Measurement: addMeasurementDataset,
  importAs7341Csv: importFluoroCsvText,
  renderAll
};
window.addEventListener('pl:as7341-csv', e => {
  const added = importFluoroCsvText(e.detail?.text || '', e.detail?.name || 'AS7341 measurement');
  if (added) renderAll();
});

// ---- 初期表示 ----
setupAnalysisSidebar();
setupWorkspaceTabs();
setupFigureControls();
setupInputControls();
setupDatasetListControls();
setupPlotControls();
setupStokesControls();
setupExportControls();
setupModal();
renderAll();
