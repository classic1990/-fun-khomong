// Unit tests for public/js/maps.js — geo cache + route cache logic
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBrowserSandbox, loadScript } from './browser-env.mjs';

const ctx = makeBrowserSandbox();
loadScript(ctx, 'public/js/maps.js');
const { geoNormKey, getRouteDistanceKm, geocodePlace } = ctx;
const store = ctx.localStorage._store;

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
  store.clear();
  ctx.localStorage.setItem('mixer_route_cache_v1', JSON.stringify({
    'plant a→plant b': { km: 12.5, ts: Date.now() }
  }));
  let fetchCalled = false;
  ctx.fetch = async () => { fetchCalled = true; throw new Error('should not fetch'); };
  const km = await getRouteDistanceKm('Plant A', 'Plant B');
  assert.equal(km, 12.5);
  assert.equal(fetchCalled, false);
});

test('geocodePlace caches Nominatim result', async () => {
  store.clear();
  const calls = [];
  ctx.fetch = async (url) => {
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
  ctx.fetch = async () => ({ ok: true, json: async () => [] });
  const res = await geocodePlace('zzz-no-such-place-zzz');
  assert.equal(res, null);
});

test('getRouteDistanceKm computes via OSRM and caches', async () => {
  store.clear();
  const urls = [];
  ctx.fetch = async (url) => {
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
