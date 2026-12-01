// =========================================================
// 共通ユーティリティ（HTMLエスケープ・数値整形・CSV分割・ステータス表示）
// =========================================================
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const sig3 = v => (+v).toPrecision(3);   // 有効数字3桁（色度x,y表示用）
const normKey = s => String(s).trim().toLowerCase().replace(/\s+/g, '');

// ダブルクォート対応のCSV1行分割
function splitCsvLine(line) {
  const cells = [];
  let cur = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; continue; }
    if (ch === '"') { quoted = !quoted; continue; }
    if (ch === ',' && !quoted) { cells.push(cur); cur = ''; continue; }
    cur += ch;
  }
  cells.push(cur);
  return cells.map(c => c.trim());
}

function setStatus(msg, isError) {
  const el = document.getElementById('status');
  if (!el) return;
  el.textContent = msg;
  el.style.color = isError ? '#dc3545' : '#28a745';
}
