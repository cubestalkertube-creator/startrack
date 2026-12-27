import test from 'node:test';
import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';

test('local device checks are opt-in, stop on navigation, and clean up a late permission grant', { timeout: 50000 }, async t => {
  const fx = await createFixture();
  t.after(fx.close);
  const { me } = await fx.seed();
  const page = await fx.open(me, 390, 844);
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const capture = media.getUserMedia.bind(media);
    window.captured = [];
    media.getUserMedia = async options => {
      const stream = await capture(options);
      window.captured.push(...stream.getTracks());
      if (window.holdCamera && options.video) await new Promise(r => { window.releaseCamera = r; });
      return stream;
    };
  });
  const states = () => page.evaluate(() => window.captured.map(t => t.kind + ':' + t.readyState));
  const tab = id => page.selectOption('#settings-section', id);
  await page.tap('[data-act=settings]');
  await tab('voice');
  await page.waitForFunction(() => document.querySelector('#scam option')?.textContent !== 'Загрузка…');
  assert.deepEqual(await states(), []);
  await page.tap('#sct');
  await page.waitForFunction(() => document.querySelector('#camera-preview')?.videoWidth > 0);
  assert.deepEqual(await states(), ['video:live']);
  await page.tap('#smt');
  await page.locator('#smt').filter({ hasText: 'Остановить проверку' }).waitFor();
  assert.deepEqual(await states(), ['video:ended', 'audio:live']);
  assert.equal(await page.locator('#camera-preview').isVisible(), false);
  await tab('account');
  assert.deepEqual(await states(), ['video:ended', 'audio:ended']);
  await tab('voice');
  await page.evaluate(() => { window.holdCamera = true; });
  await page.tap('#sct');
  await page.waitForFunction(() => window.releaseCamera);
  await page.click('.settings [data-set=close]:visible');
  await page.evaluate(() => window.releaseCamera());
  await page.waitForFunction(() => window.captured.every(t => t.readyState === 'ended'));
  const sdkLoaded = await page.evaluate(() => performance.getEntriesByType('resource').some(r => r.name.includes('livekit-client')));
  assert.equal(sdkLoaded, false);
  assert.deepEqual(fx.errors, []);
});
