// AS7341測定アプリのCSVを解析データとして取り込む。
const AS7341_WAVELENGTHS = [415, 445, 480, 515, 555, 590, 630, 680];

function addMeasurementDataset(name, x, y, values, meta = EMPTY_META) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const spec = AS7341_WAVELENGTHS.map((wl, i) => ({ wl, I: Math.max(0, Number(values[i] || 0)) }));
  const peak = peakFromSpec(spec);
  const id = ++_idSeq;
  const color = PALETTE[datasets.length % PALETTE.length];
  datasets.push({
    id,
    name,
    source: 'as7341',
    spec,
    rawChannels: values.map(v => Number(v || 0)),
    x,
    y,
    rgb: xyToVividRGB(x, y),
    matched: findNearestColorEmission(x, y),
    peakWl: peak.wl,
    color,
    visible: true,
    meta: { ...EMPTY_META, ...meta }
  });
  selectedId = id;
  return datasets[datasets.length - 1];
}

function importFluoroCsvText(text, fallbackName = 'AS7341 measurement') {
  const lines = String(text || '').split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2) return 0;
  const header = splitCsvLine(lines[0]).map(value => value.trim().toLowerCase());
  const xIdx = header.indexOf('x');
  const yIdx = header.indexOf('y');
  const nameIdx = header.indexOf('name');
  const fIdxs = AS7341_WAVELENGTHS.map((_, i) => header.indexOf(`f${i + 1}`));
  if (xIdx < 0 || yIdx < 0 || fIdxs.some(index => index < 0)) return 0;

  let added = 0;
  lines.slice(1).forEach((line, i) => {
    const cells = splitCsvLine(line);
    const x = Number(cells[xIdx]);
    const y = Number(cells[yIdx]);
    const values = fIdxs.map(index => Number(cells[index] || 0));
    if (!Number.isFinite(x) || !Number.isFinite(y) || values.some(value => !Number.isFinite(value))) return;
    const rowName = cells[nameIdx] || `${fallbackName} ${i + 1}`;
    if (addMeasurementDataset(rowName, x, y, values, { molecule: rowName })) added++;
  });
  return added;
}
