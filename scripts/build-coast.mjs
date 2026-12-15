// 행정구역 원본(d)은 학교·통학구역 배정에 그대로 쓰고, 지도에 표시할 육지 경로만 별도로 만든다.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pathOf, polygonOf, projector, ringsOf } from './build-zones.mjs';

export function addGoseongCoast(shape) {
  const district = shape.districts.find(d => d.name === '고성군');
  if (!district) throw new Error('강원 고성군 경계를 찾지 못했습니다.');
  const { lng0, lat0, kx, ky, pad } = shape.proj;
  const rings = ringsOf(district.d).map(r => r.map(([x, y]) => [lng0 + (x - pad) / kx, lat0 - (y - pad) / ky]));
  const sea = fileURLToPath(new URL('./data/goseong-sea.geojson', import.meta.url));
  const result = spawnSync('npx', ['--yes', 'mapshaper@0.7.61', '-i', '-', '-erase', sea, '-o', '-', 'format=geojson'], {
    input: JSON.stringify({ type: 'Feature', properties: { name: district.name }, geometry: polygonOf(rings, false) }), encoding: 'utf8'
  });
  if (result.status !== 0) throw new Error(result.stderr || '고성군 해안선 처리 실패');
  const land = JSON.parse(result.stdout).features.map(f => pathOf(f.geometry, projector(shape))).join('');
  if (!land) throw new Error('고성군 육지 경로가 비어 있습니다.');
  district.land = land;
}
