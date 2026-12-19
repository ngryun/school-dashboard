// 행정구역 원본(d)은 그대로 두고, 해안선이 있는 곳에만 표시용 경로(land)를 만든다.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathOf, polygonOf, projector, ringsOf } from './build-zones.mjs';

const coastalOffices = ['C10', 'E10', 'H10', 'J10', 'K10', 'N10', 'P10', 'Q10', 'R10', 'S10', 'T10'];
const sea = fileURLToPath(new URL('./data/korea-sea.geojson', import.meta.url));

// 백령도·울릉도 등은 본토 가까이 옮겨 그렸으므로 바다와 대조하기 전에 원위치로 돌린다.
export function districtPolygons(shape, district) {
  const { lng0, lat0, kx, ky, pad } = shape.proj;
  const rings = ringsOf(district.d).map(ring => {
    const [x, y] = ring[0];
    const box = shape.boxes.findIndex(b => b.name === district.name && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    const { dx, dy } = shape.insets[box] || { dx: 0, dy: 0 };
    return ring.map(([x, y]) => [lng0 + (x - pad) / kx - dx, lat0 - (y - pad) / ky - dy]);
  });
  return polygonOf(rings, false).coordinates;
}

export function addCoasts(code, shape) {
  if (!coastalOffices.includes(code)) return;
  const xy = projector(shape);
  // 섬을 각각 처리한다. 바다 자료와 맞지 않아 통째로 사라지는 작은 섬은 원본으로 남긴다.
  const features = shape.districts.flatMap(d => districtPolygons(shape, d).map(coordinates => ({
    type: 'Feature', properties: { name: d.name }, geometry: { type: 'Polygon', coordinates }
  })));
  features.forEach((feature, i) => { feature.properties.id = i; });
  const work = mkdtempSync(join(tmpdir(), 'school-coast-'));
  const output = join(work, 'land.json');
  let clipped;
  try {
    const result = spawnSync('npx', ['--yes', 'mapshaper@0.7.61', '-i', '-', '-each', 'before=this.area',
      '-erase', sea, '-each', 'cut=before-this.area', '-o', output, 'format=geojson'], {
      input: JSON.stringify({ type: 'FeatureCollection', features }), encoding: 'utf8'
    });
    if (result.status !== 0) throw result.error || new Error(result.stderr || code + ' 해안선 처리 실패');
    clipped = new Map(JSON.parse(readFileSync(output, 'utf8')).features.map(f => [f.properties.id, f]));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  for (const d of shape.districts) {
    delete d.land;
    let changed = false, path = '';
    for (const f of features) {
      if (f.properties.name !== d.name) continue;
      const part = clipped.get(f.properties.id);
      const land = part?.properties.cut > 1 ? pathOf(part.geometry, xy) : '';
      if (land) changed = true;
      path += land || pathOf(f.geometry, xy);
    }
    if (changed && path) d.land = path;
  }
}

// 행정구역 원본을 다시 받지 않고 해안선만 갱신할 때 사용한다.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const code of coastalOffices) {
    const file = new URL('../public/geo/' + code + '.json', import.meta.url);
    const shape = JSON.parse(readFileSync(file, 'utf8'));
    addCoasts(code, shape);
    writeFileSync(file, JSON.stringify(shape));
    console.log(code, shape.districts.filter(d => d.land).map(d => d.name).join(' '));
  }
}
