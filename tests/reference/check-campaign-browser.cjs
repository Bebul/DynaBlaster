// Play a continuous three-world DOS recording through the public UI. Only RNG seeding and
// requestAnimationFrame time are controlled. Inputs use real browser events.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const campaign = require('./world3-continuous.json');
const worldNames = ['První', 'Druhý', 'Třetí'];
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
    }, campaign.seed);
    await page.goto(process.env.GAME_URL || 'http://127.0.0.1:8080/?mode=solo');
    const advance = n => page.evaluate(count => window.advance(count), n);
    const button = name => page.getByRole('button', {name, exact: true});
    const status = page.locator('#status');
    await button('Začít kampaň').waitFor();
    await button('Zvuk zapnut').click();
    await button('Začít kampaň').click();
    await page.locator('#fullscreen').click();
    await page.waitForFunction(() => document.fullscreenElement?.classList.contains('cabinet'));
    let total = 0;
    assert.equal(campaign.stages.length, 24);
    for (const {world, stage, runs} of campaign.stages) {
      if (world > 1 && stage === 1) {
        assert.equal(await status.innerText(), worldNames[world - 1] + ' svět');
        await advance(109);
      }
      assert.equal(await status.innerText(), 'Etapa ' + world + '–' + stage);
      assert.equal(await page.locator('#play').innerText(), 'Přeskočit úvod');
      await advance(19);
      if (world === 1 && stage === 1) {
        await page.keyboard.press('p');
        assert.equal(await status.innerText(), 'Pauza');
        const pixels = () => page.locator('#game').evaluate(canvas => canvas.toDataURL());
        const paused = await pixels();
        await advance(90);
        assert.ok(await pixels() === paused);
        await page.keyboard.press('p');
        assert.equal(await status.innerText(), 'Etapa 1–1');
        await page.locator('#fullscreen').click();
        await page.waitForFunction(() => !document.fullscreenElement);
      }
      if (stage === 8) {
        await page.keyboard.press('p');
        assert.equal(await status.innerText(), 'Souboj s bossem');
      }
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
      console.log(world, stage, total);
    }
    assert.equal(total, 37454);
    assert.equal(await status.innerText(), 'Třetí svět dokončen');
    await page.keyboard.press('Escape');
    await page.locator('#password').fill('mxkwpoha'); // DOS checkpoint for 2–5
    await page.locator('#password').press('Enter');
    await button('Přeskočit úvod').click();
    assert.equal(await status.innerText(), 'Etapa 2–5');
    await page.keyboard.press('Escape');
    await page.locator('#password').fill('uxkkhssh'); // DOS checkpoint for the twin worms
    await page.locator('#password').press('Enter');
    await button('Přeskočit úvod').click();
    assert.equal(await status.innerText(), 'Souboj s bossem');
    assert.equal(await page.locator('#round').textContent(), 'Etapa 3–8');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
