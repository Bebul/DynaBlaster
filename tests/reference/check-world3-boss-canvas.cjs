// Optional live comparison of the boss layer. Python supplies the pixels
// emitted by the original draw commands at representative gameplay ticks.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const {chromium} = require('playwright');

async function check() {
  const route = require('./world3-keyboard.json').find(record => record.stage === 8);
  const overlays = JSON.parse(execFileSync(process.env.PYTHON || 'python',
    ['-B', path.join(__dirname, 'world3_boss_pixels.py')], {encoding: 'utf8'}));
  const browser = await chromium.launch({executablePath: process.env.CHROME});
  try {
    const page = await browser.newPage();
    await page.goto(process.env.GAME_URL || 'http://127.0.0.1:8080/?mode=solo');
    const matched = await page.evaluate(async ({route, overlays}) => {
      const {loadAssets} = await import('./assets.mjs');
      const {createCampaign, stepCampaign} = await import('./campaign.mjs');
      const {createWorldRenderer} = await import('./world-renderer.mjs');
      const assets = await loadAssets();
      const game = createCampaign(assets, {world: 3, stage: 8, seed: route.seed});
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 232;
      const ctx = canvas.getContext('2d', {alpha: false, willReadFrequently: true});
      const renderer = createWorldRenderer(canvas, assets);
      const capture = () => ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let matched = 0;
      for (const [mask, count] of route.runs) {
        for (let i = 0; i < count; i++) {
          stepCampaign(game, mask);
          if (!overlays[game.tick]) continue;
          // Compare the layer before the hero/door sprites can cover it.
          // Keep the actual simulated player and exit intact throughout.
          const scene = {...game, players: [{...game.players[0], status: 'out'}], exitSprites: []};
          renderer.render({...scene, bossSprites: []});
          const base = capture();
          renderer.render(scene);
          const actual = capture();
          const data = Uint8Array.from(atob(overlays[game.tick]), ch => ch.charCodeAt(0));
          const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
          const dos = new Uint8Array(await new Response(stream).arrayBuffer());
          if (dos.length !== base.length) throw Error('Invalid DOS viewport size');
          for (let p = 0; p < actual.length; p += 4) {
            const expected = dos[p + 3] ? dos : base;
            for (let c = 0; c < 4; c++) {
              if (actual[p + c] !== expected[p + c]) {
                throw Error('Boss pixel mismatch at tick ' + game.tick + ', x=' +
                  ((p / 4) % 256) + ', y=' + Math.floor(p / 1024));
              }
            }
          }
          matched++;
        }
      }
      return matched;
    }, {route, overlays});
    assert.equal(matched, Object.keys(overlays).length);
    console.log(matched + ' third-world boss frames matched the original DOS blits');
  } finally {
    await browser.close();
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
