import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { districtPolygons } from './build-coast.mjs';
import { inside, officesBySido, projector, ringsOf } from './build-zones.mjs';

const json = async path => JSON.parse(await readFile(new URL('../public/' + path, import.meta.url), 'utf8'));

test('옮겨 그린 섬은 원래 위치에서 해안선을 대조하고 같은 군의 나머지 섬은 이동하지 않는다', async () => {
  const shape = await json('geo/E10.json');
  const district = shape.districts.find(d => d.name === '옹진군');
  const polygons = districtPolygons(shape, district);
  assert.ok(polygons.some(([[[lng]]]) => lng < 125));
  assert.ok(polygons.some(([[[lng]]]) => lng > 126));
  const xy = projector(shape);
  const original = new Set(ringsOf(district.d).map(r => r[0].map(v => v.toFixed(1)).join(',')));
  for (const [outer] of polygons) assert.ok(original.has(xy(outer[0]).map(v => v.toFixed(1)).join(',')));
});

test('전국 해안선 적용 뒤에도 기존 행정구역 안에 있던 학교 좌표가 육지 경로 안에 남는다', async () => {
  const offices = officesBySido(await json('regions.json'));
  const covered = [];
  for (const [sido, codes] of offices) {
    if (codes.length !== 1) continue;
    const [code] = codes;
    const shape = await json('geo/' + code + '.json');
    const districts = shape.districts.filter(d => d.land);
    if (!districts.length) continue;
    covered.push(code);
    const xy = projector(shape);
    const points = Object.entries(await json('geo/schools-' + sido + '.json')).map(([id, [lat, lng]]) => [id, xy([lng, lat])]);
    for (const d of districts) {
      const original = ringsOf(d.d), land = ringsOf(d.land);
      assert.ok(land.length && land.every(r => r.length >= 3 && r.flat().every(Number.isFinite)), d.name);
      const xs = original.flat().map(p => p[0]), ys = original.flat().map(p => p[1]);
      const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
      for (const [id, pt] of points) {
        const [x, y] = pt;
        if (x < left || x > right || y < top || y > bottom || !inside(original, pt)) continue;
        assert.ok(inside(land, pt), code + ' ' + d.name + ' ' + id);
      }
    }
  }
  assert.deepEqual(covered.sort(), ['C10','E10','H10','J10','K10','N10','P10','Q10','R10','S10','T10']);
});
