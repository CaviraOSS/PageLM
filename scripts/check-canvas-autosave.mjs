import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:28231').origin;
const chatId = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';
const title = 'Fixture Canvas';
const original = 'A synthetic Canvas document.';
const content = `${original}\n\nAn edit made immediately before close.`;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
  args: ['--no-sandbox'],
});

try {
  const page = await browser.newPage();
  const now = Date.now();
  const document = { id, title, content: original, chatId, notebookId: null, sourceIds: [], wordCount: 4, version: 1, createdAt: now, updatedAt: now };
  let writes = 0;
  await page.addInitScript(() => localStorage.setItem('pagelm-onboarding-v2', 'done'));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const { pathname } = url;
    if (pathname === '/chats') return route.fulfill({ json: { chats: [{ id: chatId, title, at: now }] } });
    if (pathname === `/chats/${chatId}`) {
      return route.fulfill({ json: { chat: { title }, messages: [{ seq: 1, role: 'user', content: 'Recall prompt' }], documents: [], before: null } });
    }
    if (pathname === '/api/v1/canvas') return route.fulfill({ json: { ok: true, documents: [document] } });
    if (pathname === `/api/v1/canvas/${id}`) {
      if (route.request().method() === 'PATCH') {
        writes++;
        await new Promise((resolve) => setTimeout(resolve, 700));
        Object.assign(document, route.request().postDataJSON());
      }
      return route.fulfill({ json: { ok: true, document, versions: [] } });
    }
    return route.continue();
  });
  await page.goto(`${origin}/workspace/chat/${chatId}`);
  await page.getByText('Recall prompt', { exact: true }).waitFor();
  const toggle = page.getByRole('button', { name: 'Canvas', exact: true });
  await toggle.click();
  const editor = page.getByRole('textbox', { name: 'Canvas document content' });
  await editor.waitFor();
  assert.equal(await editor.inputValue(), original);
  await editor.evaluate((element, value) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    requestAnimationFrame(() => document.querySelector('button[aria-label="Close AI Canvas"]').click());
  }, content);
  await editor.waitFor({ state: 'hidden' });
  await toggle.click();
  await editor.waitFor();
  assert.equal(await editor.inputValue(), content, `Reopened Canvas after ${writes} PATCH requests`);
  assert.equal(writes, 1);
  console.log('Canvas preserved the edit when closed and immediately reopened during debounce.');
} finally {
  await browser.close();
}
