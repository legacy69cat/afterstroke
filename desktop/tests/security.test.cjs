const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sameOrigin, allowLocalRequest, allowMedia } = require('../security.cjs');
const origin = 'http://127.0.0.1:49152';
test('only exact local origin matches', () => {
  assert.equal(sameOrigin(origin + '/api/desktop/profile', origin), true);
  for (const url of ['https://example.com', 'http://127.0.0.1:49153', 'file:///tmp/a', origin + '.evil.test', 'not a url']) assert.equal(sameOrigin(url, origin), false);
});
test('renderer network is limited to the local service', () => {
  assert.equal(allowLocalRequest(origin + '/models/pose_landmarker_lite.task', origin), true);
  assert.equal(allowLocalRequest('https://odml.pa.googleapis.com/v1/log', origin), false);
  assert.equal(allowLocalRequest('data:text/plain,hello', origin), false);
});
test('permissions limited to local media, no iframe or external page', () => {
  const contents = { getURL: () => origin };
  assert.equal(allowMedia(origin, contents, 'media', { mediaTypes: ['audio', 'video'] }), true);
  assert.equal(allowMedia(origin, contents, 'geolocation', {}), false);
  assert.equal(allowMedia(origin, contents, 'media', { isMainFrame: false }), false);
  assert.equal(allowMedia(origin, contents, 'media', { requestingUrl: 'https://example.com' }), false);
  assert.equal(allowMedia(origin, contents, 'media', { mediaTypes: ['display'] }), false);
});
