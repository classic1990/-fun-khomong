// Unit tests for public/js/maps.js — geo cache + route cache logic
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const src = fs.readFileSync(path.join(root, 'public/js/maps.js'), 'utf8');

// --- Browser stubs ---
const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
// no document in node — maps.js IIFE must skip DOM binding
globalThis.window = globalThis;

// eval is strict inside a module — pull the API out via a completion expression
const { geoNormKey, getRouteDistanceKm, geocodePlace } = eval(
  src + '\n;({ geoNormKey, getRouteDistanceKm, geocodePlace })'
);

test('geoNormKey normalizes case and whitespace', () => {
  assert.equal(geoNormKey('  สัตหีบ   Plant '), 'สัตหีบ plant');
  assert.equal(geoNormKey(''), '');
  assert.equal(geoNormKey(null), '');
});

test('getRouteDistanceKm returns 0 for identical origin/dest', async () => {
  const km = await getRouteDistanceKm('Plant A', 'plant a');
  assert.equal(km, 0);
});

test('getRouteDistanceKm uses route cache without fetch', async () => {
  store.set('mixer_route_cache_v1', JSON.stringify({
    'plant a→plant b': { km: 12.5, ts: Date.now() }
  }));
  let fetchCalled = false;
  globalThis.fetch = async () => { fetchCalled = true; throw new Error('should not fetch'); };
  const km = await getRouteDistanceKm('Plant A', 'Plant B');
  assert.equal(km, 12.5);
  assert.equal(fetchCalled, false);
});

test('geocodePlace caches Nominatim result', async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return {
      ok: true,
      json: async () => [{ lat: '13.6', lon: '100.9', display_name: 'Sattahip, Thailand' }]
    };
  };
  const first = await geocodePlace('Sattahip');
  assert.equal(first.lat, 13.6);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes('nominatim.openstreetmap.org'));

  const second = await geocodePlace('  sattahip ');
  assert.equal(second.lat, 13.6);
  assert.equal(calls.length, 1, 'second call should hit cache');
});

test('geocodePlace returns null when Nominatim finds nothing', async () => {
  globalThis.fetch = async () => ({ ok: true, json: async () => [] });
  const res = await geocodePlace('zzz-no-such-place-zzz');
  assert.equal(res, null);
});

test('getRouteDistanceKm computes via OSRM and caches', async () => {
  store.clear();
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).includes('nominatim')) {
      return { ok: true, json: async () => [{ lat: '13.0', lon: '100.0', display_name: 'A' }] };
    }
    return { ok: true, json: async () => ({ routes: [{ distance: 15000 }] }) };
  };
  const km = await getRouteDistanceKm('Origin X', 'Dest Y');
  assert.equal(km, 15);
  assert.ok(urls.some(u => u.includes('router.project-osrm.org')));

  // second call: both geocode + route cached → only cache reads, no fetch
  urls.length = 0;
  const km2 = await getRouteDistanceKm('origin x', 'dest y');
  assert.equal(km2, 15);
  assert.equal(urls.length, 0);
});
