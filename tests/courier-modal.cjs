// Run with Playwright against the portal script, using a mock packer inbox.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const path = require('node:path');
const script = process.argv[2] || path.join(__dirname, '../assets/js/portal.js');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
  try {
    for (const width of [390, 1366]) {
      const page = await browser.newPage({viewport: {width, height: 844}});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const inbox = [1, 2, 3].map(id => ({
        id, related_type:'courier_order_paid', module:'packing', title:'Courier order paid',
        message:'Sample order #' + id, action_link:'/orders?courier_order=' + id
      }));
      const writes = [];
      let fail = true;
      await page.route('**/*', route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.pathname === '/') return route.fulfill({contentType:'text/html', body:`<!doctype html>
          <script>window.HambelelaPortalUser = {id:1,role:'packer'};</script>
          <script defer src="/portal.js"></script><dialog id="task" open>Other notice</dialog>`});
        if (url.pathname === '/portal.js') return route.fulfill({path:script});
        if (url.pathname === '/orders') return route.fulfill({contentType:'text/html',body:'Orders'});
        if (url.pathname !== '/api/notifications.php') return route.fulfill({json:{}});
        if (req.method() === 'GET') return route.fulfill({json:{ok:true, preferences:{sound_prompt_seen:1}, latest:inbox, courier_payments:inbox}});
        const data = new URLSearchParams(req.postData());
        const id = Number(data.get('notification_id'));
        writes.push([data.get('action'),id]);
        if (fail) { fail = false; return route.fulfill({status:503,json:{ok:false}}); }
        inbox.splice(inbox.findIndex(row => row.id === id), 1);
        return route.fulfill({json:{ok:true}});
      });
      await page.clock.install();
      await page.goto('https://example.test/');
      const modal = page.locator('dialog[data-courier-payment][open]');
      const clearTask = async () => {
        await page.evaluate(() => {
          document.querySelector('#task').close();
          dispatchEvent(new Event('portal:notice-closed'));
        });
        await modal.waitFor({timeout:4000});
      };
      await page.waitForTimeout(100);
      assert.equal(await modal.count(), 0);
      await clearTask();
      assert.equal(await modal.getAttribute('data-courier-payment'), '1');
      await page.keyboard.press('Escape');
      await page.mouse.click(2,2);
      await page.clock.fastForward(20000);
      assert.equal(await modal.count(), 1);
      assert.deepEqual(writes, []);
      await page.reload();
      await clearTask();
      assert.equal(await modal.getAttribute('data-courier-payment'), '1');
      await modal.locator('[data-toast-read]').click();
      await modal.locator('[role="alert"]').waitFor({timeout:3000});
      assert.equal(await modal.getAttribute('data-courier-payment'), '1');
      await modal.locator('[data-toast-read]').click();
      await page.locator('dialog[data-courier-payment="2"][open]').waitFor({timeout:3000});
      assert.equal(await modal.count(), 1);
      await modal.locator('[data-toast-courier]').click();
      await page.waitForURL('**/orders?courier_order=2',{timeout:3000});
      assert.deepEqual(writes, [['notification_viewed',1],['notification_viewed',1],['notification_viewed',2]]);
      assert.equal(inbox[0].id,3);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(width, 'Persistent courier modal, actions, retry, queue and navigation passed.');
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
