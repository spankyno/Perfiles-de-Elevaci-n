/**
 * Export formats: rich CSV metadata and real OOXML (.xlsx) workbook generator.
 */

import type { ElevationProfile } from '../types';

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^\w\u00C0-\u024f]+/gi, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 60) || 'perfil'
  );
}

export function profileFileBase(profile: ElevationProfile): string {
  return slug(profile.name);
}

/** CSV with metadata header comments + samples */
export function exportToCsvRich(profile: ElevationProfile): string {
  const meta = [
    `# Elevation Profile Studio`,
    `# name: ${profile.name}`,
    `# createdAt: ${profile.createdAt}`,
    `# providerId: ${profile.providerId}`,
    `# providerName: ${profile.providerName ?? ''}`,
    `# model: ${profile.modelName ?? ''}`,
    `# modelResolution: ${profile.modelResolution ?? ''}`,
    `# sampleSeparationM: ${profile.sampleSeparationM ?? ''}`,
    `# sampleCount: ${profile.sampleCount ?? profile.points.length}`,
    `# quality: ${profile.quality}`,
    `# totalDistanceKm: ${profile.stats.totalDistance}`,
    `# elevationGainM: ${profile.stats.elevationGain}`,
    `# elevationLossM: ${profile.stats.elevationLoss}`,
    `# minElevationM: ${profile.stats.minElevation}`,
    `# maxElevationM: ${profile.stats.maxElevation}`,
    `# avgElevationM: ${profile.stats.avgElevation}`,
    `# responseMs: ${profile.responseMs ?? ''}`,
  ];
  const lines = [...meta, 'index,distance_km,elevation_m,lat,lng,slope_pct'];
  profile.points.forEach((p, i) => {
    lines.push(
      `${i},${p.distance.toFixed(4)},${p.elevation.toFixed(2)},${p.lat.toFixed(6)},${p.lng.toFixed(6)},${p.slope.toFixed(2)}`
    );
  });
  return lines.join('\n');
}

// ---- Minimal OOXML (.xlsx) + ZIP (STORE) builder ----

function xmlEscape(s: string): string {
  return s
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function colRef(colIdx: number): string {
  let n = colIdx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

type CellValue = string | number | boolean | null | undefined;

function buildSheetXml(rows: CellValue[][], boldFirstRow = true): string {
  const rowXml = rows
    .map((cells, rIdx) => {
      const rNum = rIdx + 1;
      const styleAttr = boldFirstRow && rIdx === 0 ? ' s="1"' : '';
      const cellsXml = cells
        .map((v, cIdx) => {
          const ref = `${colRef(cIdx)}${rNum}`;
          if (typeof v === 'number' && Number.isFinite(v)) {
            return `<c r="${ref}"${styleAttr} t="n"><v>${v}</v></c>`;
          }
          if (typeof v === 'boolean') {
            return `<c r="${ref}"${styleAttr} t="b"><v>${v ? 1 : 0}</v></c>`;
          }
          const str = v == null ? '' : String(v);
          return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(str)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowXml}</sheetData>
</worksheet>`;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipFileInput {
  name: string;
  content: string;
}

function buildZipStore(files: ZipFileInput[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + name)
    const local = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(local.buffer);
    ldv.setUint32(0, 0x04034b50, true);
    ldv.setUint16(4, 20, true); // version needed 2.0
    ldv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    ldv.setUint16(8, 0, true); // method 0 = STORE
    ldv.setUint16(10, 0, true); // mod time
    ldv.setUint16(12, 0x5421, true); // mod date
    ldv.setUint32(14, crc, true);
    ldv.setUint32(18, size, true);
    ldv.setUint32(22, size, true);
    ldv.setUint16(26, nameBytes.length, true);
    ldv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    localParts.push(local, dataBytes);

    // Central directory header (46 bytes + name)
    const central = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(central.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true); // version made by
    cdv.setUint16(6, 20, true); // version needed
    cdv.setUint16(8, 0x0800, true); // UTF-8 flag
    cdv.setUint16(10, 0, true); // STORE
    cdv.setUint16(12, 0, true);
    cdv.setUint16(14, 0x5421, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, size, true);
    cdv.setUint32(24, size, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    centralParts.push(central);
    offset += local.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);

  // End of central directory (22 bytes)
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, files.length, true);
  edv.setUint16(10, files.length, true);
  edv.setUint32(12, centralSize, true);
  edv.setUint32(16, offset, true);
  edv.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(new ArrayBuffer(totalLen));
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Generate a real OOXML (.xlsx) workbook with Estadisticas, Muestras, and Metadatos sheets.
 */
export function exportToXlsxBytes(profile: ElevationProfile): Uint8Array<ArrayBuffer> {
  const statsRows: CellValue[][] = [
    ['Campo', 'Valor'],
    ['Nombre', profile.name],
    ['Fecha', profile.createdAt],
    ['Proveedor', profile.providerName || profile.providerId],
    ['Modelo', profile.modelName || ''],
    ['Resolución DEM', profile.modelResolution || ''],
    ['Muestreo (m)', profile.sampleSeparationM ?? ''],
    ['Puntos', profile.sampleCount ?? profile.points.length],
    ['Modo calidad', profile.quality],
    ['Distancia (km)', Math.round(profile.stats.totalDistance * 1000) / 1000],
    ['Desnivel + (m)', profile.stats.elevationGain],
    ['Desnivel - (m)', profile.stats.elevationLoss],
    ['Alt. mínima (m)', profile.stats.minElevation],
    ['Alt. máxima (m)', profile.stats.maxElevation],
    ['Alt. media (m)', profile.stats.avgElevation],
    ['Alt. inicio (m)', profile.stats.startElevation],
    ['Alt. fin (m)', profile.stats.endElevation],
    ['Pendiente media (%)', profile.stats.avgSlope],
    ['Pendiente máx (%)', profile.stats.maxSlope],
    ['Pendiente mín (%)', profile.stats.minSlope],
    ['Llano <5% (%)', profile.slopeDistribution.flat],
    ['Moderado 5-15% (%)', profile.slopeDistribution.moderate],
    ['Empinado >15% (%)', profile.slopeDistribution.steep],
    ['Tiempo respuesta (ms)', profile.responseMs ?? ''],
  ];

  const sampleRows: CellValue[][] = [
    ['index', 'distance_km', 'elevation_m', 'lat', 'lng', 'slope_pct'],
    ...profile.points.map((p, i) => [
      i,
      Math.round(p.distance * 10000) / 10000,
      Math.round(p.elevation * 100) / 100,
      p.lat,
      p.lng,
      Math.round(p.slope * 100) / 100,
    ]),
  ];

  const metaRows: CellValue[][] = [
    ['clave', 'valor'],
    ['providerId', profile.providerId],
    ['providerName', profile.providerName || ''],
    ['modelName', profile.modelName || ''],
    ['modelResolution', profile.modelResolution || ''],
    ['sampleSeparationM', profile.sampleSeparationM ?? ''],
    ['sampleCount', profile.sampleCount ?? profile.points.length],
    ['quality', profile.quality],
    ['fromCache', Boolean(profile.fromCache)],
    ['cacheHits', profile.cacheHits ?? ''],
    ['cacheMisses', profile.cacheMisses ?? ''],
    ['apiRequests', profile.apiRequests ?? ''],
    ['viaProxy', Boolean(profile.viaProxy)],
    ['responseMs', profile.responseMs ?? ''],
    ['createdAt', profile.createdAt],
    ['origin', `${profile.origin.lat},${profile.origin.lng}`],
    ['destination', `${profile.destination.lat},${profile.destination.lng}`],
  ];

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Estadisticas" sheetId="1" r:id="rId1"/>
    <sheet name="Muestras" sheetId="2" r:id="rId2"/>
    <sheet name="Metadatos" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`;

  return buildZipStore([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/workbook.xml', content: workbook },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRels },
    { name: 'xl/styles.xml', content: styles },
    { name: 'xl/worksheets/sheet1.xml', content: buildSheetXml(statsRows) },
    { name: 'xl/worksheets/sheet2.xml', content: buildSheetXml(sampleRows) },
    { name: 'xl/worksheets/sheet3.xml', content: buildSheetXml(metaRows) },
  ]);
}

export function exportToXlsxBlob(profile: ElevationProfile): Blob {
  return new Blob([exportToXlsxBytes(profile)], { type: XLSX_MIME });
}

/** Trigger browser download for text or binary */
export function downloadBlob(data: Blob | string, filename: string, mime: string): void {
  const blob = typeof data === 'string' ? new Blob([data], { type: mime }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
