const ZONE_STYLES = {
  "copa-libertadores": { key: "direct", className: "zone-direct", label: "Libertadores" },
  "copa-libertadores-qualifiers": { key: "qualifiers", className: "zone-qualifiers", label: "Qualificatórias da Libertadores" },
  "copa-sudamericana": { key: "sudamericana", className: "zone-sudamericana", label: "Sul-Americana" },
  relegation: { key: "relegation", className: "zone-relegation", label: "Zona de rebaixamento" },
};

const FORM_RESULTS = {
  W: { className: "form-win", label: "Vitória" },
  D: { className: "form-draw", label: "Empate" },
  L: { className: "form-loss", label: "Derrota" },
};

export function getZoneInfo(zone) {
  if (zone == null || zone === "") {
    return { key: "neutral", className: "zone-neutral", label: "Sem classificação continental" };
  }
  const value = String(zone).trim().toLowerCase();
  return ZONE_STYLES[value] || {
    key: `unknown-${value}`,
    className: "zone-neutral",
    label: `Zona não mapeada (${String(zone)})`,
  };
}

export function getFormResults(form) {
  if (typeof form !== "string" || !form.trim()) return [];
  const recent = [...form.trim().toUpperCase()].slice(-5);
  if (recent.some(result => !FORM_RESULTS[result])) return [];
  return recent.map(result => ({ result, ...FORM_RESULTS[result] }));
}

function formatPositions(positions) {
  const ordered = [...new Set(positions.map(Number).filter(Number.isFinite))].sort((a, b) => a - b);
  if (!ordered.length) return "";
  const ranges = [];
  let start = ordered[0];
  let end = start;
  for (const position of ordered.slice(1)) {
    if (position === end + 1) {
      end = position;
      continue;
    }
    ranges.push([start, end]);
    start = end = position;
  }
  ranges.push([start, end]);
  return ranges.map(([first, last]) => first === last ? `${first}º` : `${first}º–${last}º`).join(", ");
}

export function buildZoneLegend(rows) {
  const groups = new Map();
  for (const row of rows) {
    const info = getZoneInfo(row?.zone);
    if (!groups.has(info.key)) groups.set(info.key, { ...info, positions: [] });
    groups.get(info.key).positions.push(row?.position);
  }
  const order = ["direct", "qualifiers", "sudamericana", "neutral", "relegation"];
  return [...groups.values()]
    .sort((a, b) => {
      const aOrder = order.indexOf(a.key);
      const bOrder = order.indexOf(b.key);
      return (aOrder < 0 ? order.length : aOrder) - (bOrder < 0 ? order.length : bOrder);
    })
    .map(group => ({ ...group, ranks: formatPositions(group.positions) }));
}
