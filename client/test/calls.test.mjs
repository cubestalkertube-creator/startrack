import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { createFixture } from './fixture.mjs';

const media = { skip: !process.env.LIVEKIT_BIN && 'Укажите LIVEKIT_BIN для теста с локальным LiveKit', timeout: 90000 };

test('two clients exchange audio and video, push-to-talk respects mute and deafen', media, async () => {
  const fx = await createFixture({ livekit: true });
  try {
    const { me, friend } = await fx.seed();
    const laptop = await fx.open(me);
    const phone = await fx.open(friend, 390, 844);
    const remote = '#stage [data-key="u' + me.user.id + '"]';
    const mic = '#cctl [data-act=mic]', deaf = '#cctl [data-act=deaf]';
    const hangup = '#cctl [data-act=hangup]';
    for (const page of [laptop, phone]) page.setDefaultTimeout(10000);
    await laptop.click('#flist [data-act=open][data-id="' + friend.user.id + '"]');
    await laptop.click('#topbar [data-act=call]');
    await phone.tap('#acc');
    await phone.waitForSelector(remote);
    await phone.waitForFunction(() => [...document.querySelectorAll('#audio audio')].some(a => a.srcObject?.getAudioTracks().some(t => t.readyState === 'live')));
    const muted = async value => phone.waitForFunction(({ remote, value }) =>
      document.querySelector(remote) && !!document.querySelector(remote + ' .t-mute') === value, {remote,value});
    await muted(false);
    // Check the actual gain in the receiving AudioContext. Muting the HTML
    // audio element alone doesn't silence streams amplified above 100%.
    await phone.evaluate(() => {
      const connect = GainNode.prototype.connect;
      GainNode.prototype.connect = function (destination, ...args) {
        if (destination instanceof DynamicsCompressorNode) window.voiceGain = this.gain;
        return connect.call(this, destination, ...args);
      };
    });
    await phone.locator(remote).dispatchEvent('contextmenu');
    const slider = phone.locator('.tm-vol input');
    assert.equal(await slider.inputValue(), '100');
    await slider.press('End');
    assert.equal(await slider.inputValue(), '200');
    await phone.waitForFunction(() => window.voiceGain?.value > 1 && document.querySelector('#audio audio')?.muted);
    await phone.tap(deaf);
    await phone.waitForFunction(() => window.voiceGain.value < 0.001);
    await phone.tap(deaf);
    await phone.waitForFunction(() => window.voiceGain.value > 1);
    await phone.locator(remote).dispatchEvent('contextmenu');
    await slider.dispatchEvent('dblclick');
    assert.equal(await slider.inputValue(), '100');
    await phone.waitForFunction(() => Math.abs(window.voiceGain.value - 1) < 0.001);
    await laptop.click(mic);
    await muted(true);
    await laptop.click('#cctl [data-act=ptt]');
    await laptop.click('.ce-pop [data-ce-mode=ptt]');
    await laptop.click('.ce-pop [data-ce-close]');
    await laptop.keyboard.down('KeyV');
    await pause(550);
    assert.equal(await phone.locator(remote + ' .t-mute').count(), 1, 'PTT must not override manual mute');
    await laptop.keyboard.up('KeyV');
    await laptop.click(mic);
    await pause(400);
    assert.equal(await phone.locator(remote + ' .t-mute').count(), 1, 'PTT must stay quiet until the key is held');
    await laptop.keyboard.down('KeyV');
    await muted(false);
    await laptop.keyboard.up('KeyV');
    await muted(true);
    await laptop.click(deaf);
    await laptop.keyboard.down('KeyV');
    await pause(350);
    await muted(true);
    await laptop.keyboard.up('KeyV');
    await laptop.click(deaf);
    await pause(350);
    assert.equal(await phone.locator(remote + ' .t-mute').count(), 1, 'undeafen must respect PTT');
    await laptop.click('#cam-btn');
    await phone.waitForFunction(sel => document.querySelector(sel + ' video')?.videoWidth > 0, remote);
    for (const viewport of [{width:320,height:568},{width:844,height:390},{width:390,height:844}]) {
      await phone.setViewportSize(viewport);
      const buttons = await phone.locator('#cctl button:visible').evaluateAll(els => els.map(el => {
        const r = el.getBoundingClientRect();
        return {action:el.dataset.act, top:r.top, right:r.right, left:r.left, bottom:r.bottom};
      }));
      assert.ok(buttons.some(b => b.action === 'hangup'));
      for (const b of buttons) assert.ok(b.left >= 0 && b.top >= 0 && b.right <= viewport.width + 1 && b.bottom <= viewport.height + 1, JSON.stringify(b));
      assert.ok(Math.max(...buttons.map(b=>b.bottom))-Math.min(...buttons.map(b=>b.top)) <= 60, 'call controls must fit a single row');
    }
    await phone.tap(hangup);
    await laptop.click(hangup);
    for (const page of [laptop, phone]) {
      await page.waitForSelector('#stage', {state:'detached'});
      assert.equal(await page.locator('#audio audio').count(), 0);
    }
    assert.deepEqual(fx.errors, []);
  } finally { await fx.close(); }
});

test('cancelling a pending group call cannot disconnect a later call, presence resyncs after API restarts', media, async t => {
  const fx = await createFixture({ livekit: true });
  t.after(fx.close);
  const { me, friend, group } = await fx.seed();
  const a = await fx.open(me);
  const b = await fx.open(friend);
  for (const page of [a, b]) page.setDefaultTimeout(12000);
  const hangup = '#cctl [data-act=hangup]';
  let ready, release;
  const start = new Promise(r => { ready = r; });
  const delayed = new Promise(r => { release = r; });
  await a.route('**/api/call/token', async route => {
    if (route.request().postDataJSON().group !== group.id) return route.continue();
    ready();
    await delayed;
    await route.fulfill({ status: 403, json: { error: 'Просроченный запрос' } });
  });
  await a.click('#flist [data-act=gopen]');
  await a.click('#topbar [data-act=gcall]');
  await start;
  await a.click(hangup);
  await a.click('#flist [data-act=open][data-id="' + friend.user.id + '"]');
  await a.click('#topbar [data-act=call]');
  await b.click('#acc');
  await a.waitForSelector('#stage [data-key="u' + friend.user.id + '"]');
  const response = a.waitForResponse(r => r.url().endsWith('/api/call/token') && r.status() === 403);
  release();
  await response;
  await pause(200);
  assert.equal(await a.locator('#calltop .cst.connected').count(), 1);
  await fx.stop();
  await a.locator('#link-banner[data-state=retrying]').waitFor();
  await fx.start();
  for (const page of [a, b]) {
    await page.locator('#link-banner[data-state=connected]').waitFor({ state: 'attached' });
    assert.equal(await page.locator('#calltop .cst.connected').count(), 1);
  }
  const status = await fx.api(me, 'call/status?peer=' + friend.user.id);
  assert.deepEqual(status.users.sort(), [me.user.id, friend.user.id].sort());
  await a.click(hangup);
  await b.click(hangup);
  await a.unroute('**/api/call/token');
  await a.click('#flist [data-act=gopen]');
  await a.click('#topbar [data-act=gcall]');
  await b.click('#acc');
  await a.waitForSelector('#stage [data-key="u' + friend.user.id + '"]');
  await b.waitForSelector('#stage [data-key="u' + me.user.id + '"]');
  await b.click(hangup);
  await a.click(hangup);
  assert.deepEqual(fx.errors, []);
});

test('a phone can see and leave a voice channel directly from the channel list', media, async t => {
  const fx = await createFixture({ livekit: true });
  t.after(fx.close);
  const { me, friend, server } = await fx.seed();
  const { invite } = await fx.api(me, 'invites', { serverId: server.id });
  await fx.api(friend, 'invites/' + invite.code + '/join', {});
  const pc = await fx.open(me);
  const phone = await fx.open(friend, 320, 568);
  const id = server.channels.find(c => c.type === 'voice').id;
  for (const page of [pc, phone]) {
    page.setDefaultTimeout(11000);
    await page.click('[data-srv-open]');
    await page.click('[data-ch-open="' + id + '"] .srv-ch-name');
    await page.locator('#calltop .cst.connected').waitFor();
  }
  await phone.waitForSelector('#stage [data-key="u' + me.user.id + '"]');
  await pc.waitForSelector('#stage [data-key="u' + friend.user.id + '"]');
  await phone.tap('#cctl [data-act=hangup]');
  await phone.locator('[data-ch-open="' + id + '"]').waitFor();
  await pc.locator('#stage [data-key="u' + friend.user.id + '"]').waitFor({ state: 'detached' });
  await pc.click('#cctl [data-act=hangup]');
  assert.deepEqual(fx.errors, []);
});

test('screen sharing stops from a different chat and discards capture granted after hangup', media, async () => {
  const fx = await createFixture({ livekit: true });
  try {
    const { me, friend } = await fx.seed();
    const laptop = await fx.open(me);
    const phone = await fx.open(friend, 390, 844);
    for (const page of [laptop, phone]) page.setDefaultTimeout(12000);
    // Synthetic frames exercise actual WebRTC without capturing the developer's screen.
    await laptop.evaluate(() => {
      let pending = false;
      Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', {
        configurable: true, value: async () => {
          if (pending) await new Promise(resolve => { window.grantShare = resolve; });
          pending = true;
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 360;
          const ctx = canvas.getContext('2d');
          const stream = canvas.captureStream(10);
          const [track] = stream.getVideoTracks();
          window.testShare = track;
          const timer = setInterval(() => {
            if (track.readyState === 'ended') return clearInterval(timer);
            ctx.fillStyle = '#9461fd';
            ctx.fillRect(0, 0, 640, 360);
            ctx.fillStyle = '#fff';
            ctx.fillText(String(Date.now()), 100, 90);
          }, 80);
          return stream;
        },
      });
    });
    await laptop.click('#flist [data-act=open][data-id="' + friend.user.id + '"]');
    await laptop.click('#topbar [data-act=call]');
    await phone.tap('#acc');
    await phone.waitForSelector('#stage [data-key="u' + me.user.id + '"]');
    await laptop.click('#cctl [data-act=screen]');
    // This room auto-subscribes. The watch button only appears while waiting for a track.
    await phone.waitForFunction(() => document.querySelector('#stage .t-vid video')?.videoWidth > 0);
    await laptop.click('#flist [data-act=gopen]');
    await laptop.click('#voicebar .on[data-act=screen]');
    await laptop.waitForFunction(() => window.testShare.readyState === 'ended');
    await phone.waitForSelector('#stage .t-vid', { state: 'detached' });
    await laptop.click('#voicebar [data-act=screen]');
    await laptop.waitForFunction(() => !!window.grantShare);
    await laptop.click('#voicebar [data-act=hangup]');
    await laptop.evaluate(() => {
      window.testShare = null;
      window.grantShare();
    });
    await laptop.waitForFunction(() => window.testShare?.readyState === 'ended', null, { timeout: 3500 });
    assert.equal(await laptop.locator('#voicebar:visible').count(), 0);
    assert.deepEqual(fx.errors, []);
  } finally { await fx.close(); }
});

for (const kind of ['audio', 'video']) {
  test('late ' + kind + ' permission after hangup immediately releases the device', media, async () => {
    const fx = await createFixture({ livekit: true });
    try {
      const { me } = await fx.seed();
      const page = await fx.open(me);
      page.setDefaultTimeout(10000);
      await page.evaluate(kind => {
        const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async constraints => {
          if (!constraints[kind]) return get(constraints);
          await new Promise(resolve => { window.grantDevice = resolve; });
          const stream = await get(constraints);
          window.lateTrack = stream.getTracks().find(t => t.kind === kind);
          return stream;
        };
      }, kind);
      await page.click('#flist [data-act=gopen]');
      await page.click('#topbar [data-act=gcall]');
      if (kind === 'video') await page.click('#cam-btn:not([disabled])');
      await page.waitForFunction(() => !!window.grantDevice);
      await page.click('#cctl [data-act=hangup]');
      await page.waitForSelector('#stage', { state: 'detached' });
      await page.evaluate(() => window.grantDevice());
      await page.waitForFunction(() => window.lateTrack?.readyState === 'ended', null, { timeout: 3500 });
      assert.deepEqual(fx.errors, []);
    } finally { await fx.close(); }
  });
}
