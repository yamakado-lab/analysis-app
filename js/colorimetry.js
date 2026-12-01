// =========================================================
// 測色計算（スペクトルのパース・XYZ積分・色度変換）
//   CIE 1931 2° 等色関数 cieCMF(lambda) は cie1931.js
//   （CIE公式数表 1nm + 線形補間）で定義。
//   以前は Wyman 2013 解析近似だったが、研究室のExcel(MPE効率見積もり)・
//   論文SI と数値を揃えるため CIE公式数表に差し替えた（差 ~1e-4 → ~0）。
// =========================================================

// ---------------------------------------------------------
// スペクトルのパース（CSV / TSV / JASCO .txt 共通）
//   "XYDATA" があればそれ以降のみ対象。データ行＝「全トークンが数値」かつ2列以上。
//   これでヘッダ・単位付き行・拡張情報（"320 - 700 nm" 等）を誤読しない。
// ---------------------------------------------------------
const _NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

function parseSpectrum(text) {
  let lines = text.split(/\r?\n/);

  // JASCO等：XYDATA マーカー以降のみを対象にする
  const xyIdx = lines.findIndex(l => /^\s*XYDATA\b/i.test(l));
  if (xyIdx >= 0) lines = lines.slice(xyIdx + 1);

  const out = [];
  for (const line of lines) {
    const s = line.trim();
    if (!s) { if (out.length) break; else continue; }
    if (/^[#[/]/.test(s)) { if (out.length) break; else continue; }

    const toks = s.split(/[\s,;]+/).filter(t => t.length);
    if (toks.length < 2) continue;
    if (!toks.every(t => _NUM_RE.test(t))) continue;

    const wl = parseFloat(toks[0]), I = parseFloat(toks[1]);
    if (!Number.isFinite(wl) || !Number.isFinite(I)) continue;
    if (wl < 100 || wl > 2000) continue;
    out.push({ wl, I });
  }
  out.sort((a, b) => a.wl - b.wl);
  return out;
}

// ---------------------------------------------------------
// スペクトル → 絶対XYZ（台形則で Σ I(λ)·CMF(λ)·Δλ）
// ---------------------------------------------------------
function spectrumToXYZ(spec) {
  let X = 0, Y = 0, Z = 0;
  for (let i = 0; i < spec.length; i++) {
    const { wl, I } = spec[i];
    if (!(I > 0)) continue;
    const c = cieCMF(wl);
    let dλ = 1;
    if (spec.length > 1) {
      if (i === 0)                    dλ = spec[1].wl - spec[0].wl;
      else if (i === spec.length - 1) dλ = spec[i].wl - spec[i - 1].wl;
      else                            dλ = (spec[i + 1].wl - spec[i - 1].wl) / 2;
    }
    X += I * c.x * dλ;
    Y += I * c.y * dλ;
    Z += I * c.z * dλ;
  }
  return { X, Y, Z };
}

// ---------------------------------------------------------
// 色度x,y → 発光色sRGB（鮮やかに：最大チャンネルで正規化）
// ---------------------------------------------------------
function xyToVividRGB(x, y) {
  if (y <= 1e-6) return [0, 0, 0];
  const Y = 1, X = x * Y / y, Z = (1 - x - y) * Y / y;
  let r =  3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  let g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  let b =  0.0557 * X - 0.2040 * Y + 1.0570 * Z;
  r = Math.max(0, r); g = Math.max(0, g); b = Math.max(0, b);
  const mx = Math.max(r, g, b, 1e-6);
  r /= mx; g /= mx; b /= mx;
  const gc = v => v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return [Math.round(gc(r) * 255), Math.round(gc(g) * 255), Math.round(gc(b) * 255)];
}

function xyzToXy(XYZ) {
  const sum = XYZ.X + XYZ.Y + XYZ.Z;
  if (!(sum > 0)) return null;
  return { x: XYZ.X / sum, y: XYZ.Y / sum };
}

function peakFromSpec(spec) {
  return spec.reduce((best, p) => p.I > best.I ? p : best, spec[0] || { wl: 0, I: 0 });
}

function gaussianWeight(wl, peak, fwhm) {
  if (!(fwhm > 0)) return 0;
  const sigma = fwhm / (2 * Math.sqrt(2 * Math.log(2)));
  return Math.exp(-0.5 * ((wl - peak) / sigma) ** 2);
}

// 色度距離で近い伝統色を上位limit件（暗すぎる色はLfloorで除外）
function findNearestColorsEmission(x, y, limit = 3, Lfloor = 28) {
  return JP_COLORS
    .filter(c => c.lab.L >= Lfloor)
    .map(c => ({ ...c, dist: Math.hypot(c.x - x, c.y - y) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, limit);
}
