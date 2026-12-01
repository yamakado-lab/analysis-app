// =========================================================
// データセット管理（複数スペクトルの重ね合わせ・メタ情報）
// =========================================================
// 識別用の配色パレット（スペクトル線・CIE点の枠に使用）
const PALETTE = ['#e6194B','#3cb44b','#4363d8','#f58231','#911eb4','#42d4f4',
                 '#f032e6','#bfef45','#fabed4','#469990','#9A6324','#000075'];

let datasets = [];      // { id, name, spec, x, y, rgb, matched, peakWl, color, visible, meta }
let selectedId = null;  // 解析パネルに表示する対象
let _idSeq = 0;

const STATE_LABELS = {
  solution: 'solution',
  powder: 'powder',
  film: 'thin film',
  other: 'other'
};
const EMPTY_META = { molecule: '', condition: '', state: '', solvent: '' };

function displayName(d) {
  return d?.meta?.molecule || d?.name || '';
}

function formatSampleCondition(meta = {}) {
  const state = STATE_LABELS[meta.state] || '';
  if (!state) return 'not specified';
  if (meta.state === 'solution' && meta.solvent) return `${state} / ${meta.solvent}`;
  return state;
}

// テキストを解析して1データセットを追加。失敗時は null。
function addDataset(name, text, meta = EMPTY_META) {
  const spec = parseSpectrum(text);
  if (spec.length < 3) { setStatus(`「${name}」を読めませんでした（波長,強度 の2列が必要）`, true); return null; }
  const spectrumType = /abs|吸収|absorb/i.test(name) ? 'absorption' : 'pl';
  const XYZ = spectrumType === 'pl' ? spectrumToXYZ(spec) : null;
  const sum = XYZ ? XYZ.X + XYZ.Y + XYZ.Z : 0;
  if (spectrumType === 'pl' && !(sum > 0)) { setStatus(`「${name}」は強度が全て0です`, true); return null; }

  const x = XYZ ? XYZ.X / sum : null, y = XYZ ? XYZ.Y / sum : null;
  const rgb = XYZ ? xyToVividRGB(x, y) : [130, 130, 130];
  const matched = XYZ ? findNearestColorEmission(x, y) : null;
  let peak = spec[0];
  for (const p of spec) if (p.I > peak.I) peak = p;

  const id = ++_idSeq;
  const color = PALETTE[datasets.length % PALETTE.length];
  datasets.push({ id, name, spec, spectrumType, x, y, rgb, matched, peakWl: peak.wl, color, visible: true, meta: { ...EMPTY_META, ...meta } });
  selectedId = id;
  return datasets[datasets.length - 1];
}

function removeDataset(id) {
  datasets = datasets.filter(d => d.id !== id);
  if (selectedId === id) selectedId = datasets.length ? datasets[datasets.length - 1].id : null;
}
