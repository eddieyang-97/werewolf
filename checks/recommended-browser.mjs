import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createApp } from '../server/http.js';
import { openStore } from '../server/store.js';

const customBoards = [
  ['狼王守卫', '狼王', '猎人', '守卫'],
  ['狼王摄梦', '狼王', '猎人', '摄梦人'],
  ['狼王魔术师', '狼王', '猎人', '魔术师'],
  ['狼美骑士', '狼美人', '骑士', '守卫'],
  ['预女猎白', '狼人', '猎人', '白痴'],
];

test('recommended configurations preview roles and apply supported lineups on a narrow phone', { timeout: 30_000 }, async t => {
  const store = openStore(':memory:');
  const app = createApp(store).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => app.close(resolve));
    store.close();
  });
  await once(app, 'listening');
  const origin = 'http://127.0.0.1:' + app.address().port;
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(5_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.goto(origin + '/create');
  const quickPresets = ['机械狼通灵师', '预女猎白混', '盗宝大师'];
  assert.deepEqual(await page.locator('.presets button').allTextContents(), quickPresets);
  await page.getByRole('button', { name: '盗宝大师' }).click();
  assert.match(await page.locator('.draw-note').innerText(), /毒师、摄梦人、猎人、通灵师/);
  await page.getByRole('link', { name: '推荐配置' }).click();
  await page.getByRole('heading', { name: '推荐的配置' }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await page.reload();
  const entries = page.getByRole('listitem');
  const entry = name => entries.filter({ has: page.getByRole('heading', { name, exact: true }) });
  const roleLabels = async card => (await card.locator('.recommended-role').allTextContents()).map(label => label.trim());
  await entry('动物梦境').waitFor();
  assert.equal(await entries.count(), customBoards.length + 1);
  for (const name of quickPresets) assert.equal(await entry(name).count(), 0, name);

  const animal = entry('动物梦境');
  assert.deepEqual(await roleLabels(animal), ['羊驼 X 4', '狼人 X 3', '狼美人', '熊', '子狐', '河豚', '白猫']);
  assert.equal(await animal.getByRole('button', { name: '使用动物梦境' }).count(), 1);
  const cat = animal.getByRole('button', { name: '白猫' });
  await cat.click();
  const dialog = page.getByRole('dialog', { name: '角色介绍' });
  await dialog.getByRole('heading', { name: '白猫' }).waitFor();
  assert.equal(await dialog.getByRole('heading', { name: '角色介绍' }).evaluate(title => title === document.activeElement), true);
  await dialog.locator('img[src="/art/animal-white-cat.png"]').evaluate(img => img.decode());
  assert.match(await dialog.innerText(), /下次完整放逐结算/);
  await dialog.getByRole('button', { name: '我知道了' }).click();
  assert.equal(await cat.evaluate(button => button === document.activeElement), true);
  for (const [label, art] of [['羊驼 X 4', 'alpaca'], ['熊', 'bear'], ['子狐', 'fox-cub'], ['河豚', 'pufferfish']]) {
    await animal.getByRole('button', { name: label, exact: true }).click();
    await dialog.locator(`img[src="/art/animal-${art}.png"]`).evaluate(img => img.decode());
    if (art === 'pufferfish') assert.match(await dialog.locator('.role-notes').innerText(), /所有剩余的狼人和羊驼，狼人获胜/);
    await dialog.getByRole('button', { name: '我知道了' }).click();
  }

  for (const [name, fourthWolf, thirdGod, fourthGod] of customBoards) {
    const card = entry(name);
    await card.waitFor();
    const wolves = fourthWolf === '狼人' ? ['狼人 X 4'] : ['狼人 X 3', fourthWolf];
    assert.deepEqual(await roleLabels(card), ['村民 X 4', ...wolves, '预言家', '女巫', thirdGod, fourthGod]);
    await card.getByRole('button', { name: '使用' + name }).click();
    await page.getByRole('heading', { name: '自定义配置' }).waitFor();
    const lineup = await page.locator('.role-tile > span:last-child').allTextContents();
    assert.deepEqual(lineup, [...Array(4).fill('村民'), ...Array(3).fill('狼人'), fourthWolf, '预言家', '女巫', thirdGod, fourthGod]);
    await page.goBack();
  }

  await entry('狼美骑士').getByRole('button', { name: '使用狼美骑士' }).click();
  await page.getByRole('button', { name: '好人阵营' }).click();
  const guard = page.getByRole('button', { name: '守卫', exact: true });
  await guard.click();
  assert.equal(await page.locator('.player-count strong').textContent(), '11人');
  await guard.click();
  assert.equal(await page.locator('.player-count strong').textContent(), '12人');
  await page.getByRole('button', { name: '确认创建' }).click();
  const create = page.getByRole('dialog', { name: '创建房间' });
  await create.getByLabel('你的昵称').fill('配置测试');
  await create.getByRole('button', { name: '确认创建' }).click();
  await page.waitForURL(/\/room\/[A-Z0-9]{6}$/);
  const code = new URL(page.url()).pathname.split('/').at(-1);
  const infoResponse = await page.request.get(origin + '/api/rooms/' + code);
  assert.equal(infoResponse.ok(), true);
  const info = await infoResponse.json();
  assert.equal(info.board, 'custom');
  assert.deepEqual(info.lineup, [
    'villager', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'wolf', 'wolfBeauty', 'seer', 'witch', 'knight', 'guard',
  ]);

  await page.goto(origin + '/create/recommended');
  await entry('动物梦境').getByRole('button', { name: '使用动物梦境' }).click();
  await page.waitForURL('**/create/animal');
  await page.reload();
  assert.equal(await page.locator('.role-tile').count(), 12);
  await page.getByRole('button', { name: '确认创建' }).click();
  await create.getByLabel('你的昵称').fill('动物梦境测试');
  await create.getByRole('button', { name: '确认创建' }).click();
  await page.waitForURL(/\/room\/[A-Z0-9]{6}$/);
  const animalCode = new URL(page.url()).pathname.split('/').at(-1);
  const animalInfo = await (await page.request.get(origin + '/api/rooms/' + animalCode)).json();
  assert.equal(animalInfo.board, 'animal');
  assert.deepEqual(errors, []);
});
