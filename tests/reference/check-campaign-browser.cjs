// Play the two DOS recordings through the public UI. Only RNG seeding and
// requestAnimationFrame time are controlled. Inputs use real browser events.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const first = require('./world1-continuous.json');
const second = require('./world2-continuous.json');
const keys = [[1,'ArrowUp'], [2,'ArrowDown'], [4,'ArrowLeft'], [8,'ArrowRight'], [16,'Insert'], [32,'End']];

async function check() {
  const browser = await chromium.launch({executablePath: process.env.CHROME});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(seed => {
      let callback, time = 100;
      window.requestAnimationFrame = cb => { callback = cb; return 1; };
      window.advance = n => {
        for (let i = 0; i < n; i++) callback(time += 1000 * 65536 / 1193182 + 0.001);
      };
      crypto.getRandomValues = a => a.fill(seed);
    }, first.seed);
    await page.goto(process.env.GAME_URL || 'http://127.0.0.1:8080/?mode=solo');
    const advance = n => page.evaluate(count => window.advance(count), n);
    const button = name => page.getByRole('button', {name, exact: true});
    const status = page.locator('#status');
    await button('Začít kampaň').waitFor();
    await button('Zvuk zapnut').click();
    let total = 0;
    for (const [world, route] of [[1, first], [2, second]]) {
      for (const {stage, runs} of route.stages) {
        if (world === 2 && stage === 1) {
          await button('Pokračovat do druhého světa').click();
          await button('Přeskočit mapu').waitFor();
          await advance(109);
        } else await page.locator('#play').click();
        await button('Přeskočit úvod').click();
        await advance(1);
        let held = 0;
        for (const [mask, count] of runs) {
          for (const [bit, code] of keys) {
            if ((held ^ mask) & bit) {
              if (mask & bit) await page.keyboard.down(code);
              else await page.keyboard.up(code);
            }
          }
          await advance(count);
          held = mask;
          total += count;
        }
        for (const [bit, code] of keys) if (held & bit) await page.keyboard.up(code);
        const label = stage === 8 ? (world === 1 ? 'První svět dokončen' : 'Druhý svět dokončen') :
          'Etapa ' + world + '–' + stage + ' dokončena';
        assert.equal(await status.innerText(), label);
        console.log(label, total);
      }
    }
    assert.equal(total, 26242);
    await page.keyboard.press('Escape');
    await page.locator('#password').fill('mxkwpoha'); // DOS checkpoint for 2–5
    await page.locator('#password').press('Enter');
    await button('Přeskočit úvod').click();
    assert.equal(await status.innerText(), 'Etapa 2–5');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
