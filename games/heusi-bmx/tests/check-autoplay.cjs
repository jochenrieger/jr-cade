// Run with PLAYWRIGHT_MODULE pointing to an installed Playwright package.
// Browser output stays muted even when testing successful audio playback.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  for (const policy of ['no-user-gesture-required', 'document-user-activation-required']) {
    const browser = await chromium.launch({args:['--mute-audio', '--autoplay-policy=' + policy]});
    try {
      for (const savedMute of [undefined, true, false]) {
        const context = await browser.newContext();
        const page = await context.newPage();
        await page.addInitScript(({savedMute}) => {
          localStorage.clear();
          if (savedMute !== undefined) localStorage.setItem('heusi-bmx-settings-v1', JSON.stringify({muted:savedMute}));
          window.audioContexts = [];
          const Original = window.AudioContext;
          window.AudioContext = new Proxy(Original, {construct(target,args) {
            const audio = new target(...args); window.audioContexts.push(audio); return audio;
          }});
        }, {savedMute});
        const errors=[]; page.on('pageerror', error=>errors.push(error.message));
        await page.goto(process.env.BMX_URL || pathToFileURL(path.resolve(__dirname, '../../../dist/games/heusi-bmx/index.html')).href);
        await page.waitForFunction(() => !document.getElementById('bmxStart').disabled);
        if (savedMute === true) {
          assert.equal(await page.evaluate(()=>audioContexts.length),0);
          await page.mouse.click(2,2);
          assert.equal(await page.evaluate(()=>audioContexts.length),0);
        } else {
          await page.waitForFunction(()=>audioContexts.length === 1);
          if (policy === 'document-user-activation-required') {
            assert.equal(await page.evaluate(()=>audioContexts[0].state),'suspended');
          } else {
            await page.waitForFunction(()=>audioContexts[0].state === 'running');
          }
          // Observe real playback without exposing a production test hook.
          await page.evaluate(() => {
            const sync = BMX.Audio.prototype.sync;
            BMX.Audio.prototype.sync = function() { window.observedAudio=this; return sync.call(this); };
          });
          await page.mouse.click(2,2);
          await page.waitForFunction(()=>window.observedAudio?.transport?.trackId === 'shop' && observedAudio.context.state === 'running');
        }
        assert.deepEqual(errors,[]);
        console.log('PASS',policy,'saved mute:',savedMute ?? 'unset');
        await context.close();
      }
    } finally { await browser.close(); }
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
