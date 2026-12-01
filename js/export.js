// =========================================================
// エクスポート（スペクトルデータCSV・CIE SVG/PDF・CIExy_plot_app用コピー）
// =========================================================
function setupExportControls() {
  document.getElementById('dlDataCsvBtn').onclick = () => {
    if (!datasets.length) { setStatus('CSVに出力するデータがありません', true); return; }
    const csvCell = value => {
      const text = String(value ?? '');
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const rows = [[
      'dataset_id', 'dataset_name', 'spectrum_type', 'source', 'visible', 'cie_x', 'cie_y',
      'peak_nm', 'wavelength_nm', 'intensity_raw', 'intensity_peak_normalized'
    ]];
    datasets.forEach(d => {
      const maxIntensity = Math.max(...d.spec.map(point => point.I), 0);
      d.spec.forEach(point => rows.push([
        d.id,
        displayName(d),
        d.spectrumType === 'absorption' ? 'absorption' : 'PL',
        d.source || 'file',
        d.visible ? 'true' : 'false',
        Number.isFinite(d.x) ? Number(d.x).toPrecision(12) : '',
        Number.isFinite(d.y) ? Number(d.y).toPrecision(12) : '',
        d.peakWl,
        point.wl,
        point.I,
        maxIntensity > 0 ? point.I / maxIntensity : 0
      ]));
    });
    const csv = `\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `spectra_CIE_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`${datasets.length} 試料のスペクトルと色座標をCSVに保存しました`, false);
  };

  document.getElementById('dlMahalanobisCsvBtn').onclick = () => {
    if (!datasets.length) { setStatus('CSVに出力するデータがありません', true); return; }
    const csvCell = value => {
      const text = String(value ?? '');
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const date = new Date().toISOString().slice(0, 10);
    const types = [...new Set(datasets.map(d => d.spectrumType || 'pl'))];
    types.forEach(type => {
      const group = datasets.filter(d => (d.spectrumType || 'pl') === type);
      const rows = [[
        'sample_id', 'sample_name', '条件', '化合物名', '状態', '溶媒', 'spectrum_type',
        '極大波長(nm)', '極大強度', '積分強度', 'スペクトル重心(nm)', 'RMS幅(nm)', 'ピーク数', 'CIE_x', 'CIE_y'
      ]];
      group.forEach(d => {
        const spec = d.spec;
        const mainPeak = peakFromSpec(spec);
        const area = integrateSamples(spec, p => Math.max(0, p.I));
        const centroid = area > 0 ? integrateSamples(spec, p => Math.max(0, p.I) * p.wl) / area : NaN;
        const variance = Number.isFinite(centroid) ? integrateSamples(spec, p => Math.max(0, p.I) * (p.wl - centroid) ** 2) / area : NaN;
        const width = Number.isFinite(variance) ? Math.sqrt(Math.max(0, variance)) : NaN;
        rows.push([
          d.id, displayName(d), d.meta?.condition || '', d.meta?.molecule || '',
          formatSampleCondition(d.meta || {}), d.meta?.solvent || '', type === 'absorption' ? 'Absorption' : 'PL',
          mainPeak.wl, mainPeak.I, area, centroid, width, findMajorSpectrumPeaks(spec).length,
          Number.isFinite(d.x) ? d.x : '', Number.isFinite(d.y) ? d.y : ''
        ]);
      });
      const csv = `\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}`;
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `mahalanobis_features_${type}_${date}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    const missingGroups = datasets.filter(d => !d.meta?.condition?.trim()).length;
    setStatus(missingGroups ? `${types.length}種類の特徴量CSVを保存。条件/群が未入力の試料 ${missingGroups} 件はCSVで条件列を埋めてください` : `${types.length}種類のマハラノビス解析用特徴量CSVを保存しました`, false);
  };

  document.getElementById('dlSvgBtn').onclick = () => {
    const svg = document.getElementById('cie-svg').cloneNode(true);
    if (typeof prepareFigureSvgForExport === 'function') prepareFigureSvgForExport(svg);
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const src = new XMLSerializer().serializeToString(svg);
    const url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'PL_ciexy.svg'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // CIE図 PDF（SVG→Canvas→JPEG→PDFバイナリ直接生成。CIExy_plot_app流用）
  document.getElementById('dlPdfBtn').onclick = () => {
    const svgNode = document.getElementById('cie-svg');
    const svgClone = svgNode.cloneNode(true);
    if (typeof prepareFigureSvgForExport === 'function') prepareFigureSvgForExport(svgClone);
    const svgStr = new XMLSerializer().serializeToString(svgClone);
    const svgUrl = URL.createObjectURL(new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = function () {
      const scale = 3, svgW = 500, svgH = 530;
      const canvas = document.createElement('canvas');
      canvas.width = svgW * scale; canvas.height = svgH * scale;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale); ctx.drawImage(img, 0, 0, svgW, svgH);
      URL.revokeObjectURL(svgUrl);

      const jpegBin = atob(canvas.toDataURL('image/jpeg', 0.95).split(',')[1]);
      const jpegLen = jpegBin.length;
      const iw = canvas.width, ih = canvas.height, pw = svgW, ph = svgH;
      const sc = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
      const o1 = '1 0 obj\n<</Type/Catalog/Pages 2 0 R>>\nendobj\n';
      const o2 = '2 0 obj\n<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n';
      const o3 = `3 0 obj\n<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pw} ${ph}]/Contents 4 0 R/Resources<</XObject<</Im0 5 0 R>>>>>>\nendobj\n`;
      const o4 = `4 0 obj\n<</Length ${sc.length}>>\nstream\n${sc}\nendstream\nendobj\n`;
      const o5h = `5 0 obj\n<</Type/XObject/Subtype/Image/Width ${iw}/Height ${ih}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpegLen}>>\nstream\n`;
      const o5f = '\nendstream\nendobj\n', hdr = '%PDF-1.4\n';
      let p = hdr.length;
      const x1 = p; p += o1.length;
      const x2 = p; p += o2.length;
      const x3 = p; p += o3.length;
      const x4 = p; p += o4.length;
      const x5 = p; p += o5h.length + jpegLen + o5f.length;
      const xp = p;
      const f = n => n.toString().padStart(10, '0');
      const xref = `xref\n0 6\n0000000000 65535 f \n${f(x1)} 00000 n \n${f(x2)} 00000 n \n${f(x3)} 00000 n \n${f(x4)} 00000 n \n${f(x5)} 00000 n \n`;
      const trailer = `trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xp}\n%%EOF\n`;
      const te = new TextEncoder();
      const jpeg = new Uint8Array(jpegLen);
      for (let i = 0; i < jpegLen; i++) jpeg[i] = jpegBin.charCodeAt(i);
      const pre = te.encode(hdr + o1 + o2 + o3 + o4 + o5h);
      const post = te.encode(o5f + xref + trailer);
      const out = new Uint8Array(pre.length + jpeg.length + post.length);
      out.set(pre); out.set(jpeg, pre.length); out.set(post, pre.length + jpeg.length);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([out], { type: 'application/pdf' }));
      a.download = 'PL_ciexy.pdf'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    img.src = svgUrl;
  };

  // CIExy_plot_app 用テキストをクリップボードにコピー
  // 形式: x,y,#rrggbb,名前,8,ON（表示中のデータセットのみ）
  document.getElementById('copyPlotAppBtn').onclick = () => {
    const vis = datasets.filter(d => d.visible);
    if (!vis.length) { setStatus('表示中のデータがありません', true); return; }
    const text = vis.map(d => `${sig3(d.x)},${sig3(d.y)},#ffffff,,5,ON`).join('\n');
    navigator.clipboard.writeText(text).then(() => {
      setStatus(`${vis.length}点をコピー（CIExy_plot_appに貼り付けてプロット）`, false);
    });
  };
}
