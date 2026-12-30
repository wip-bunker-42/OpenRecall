import { browser, $, expect, click, heading, audit } from './helpers';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
describe('Windows WebView2 keyboard and native focus lifecycle', () => {
  it('restores a minimized application when launched again', async () => {
    await click('المجموعات');
    await heading('مجموعاتي');
    const root = process.env.OPENRECALL_NATIVE_ROOT!;
    await browser.execute(async () => {
      const { window: api } = (window as unknown as { __TAURI__: typeof import('@tauri-apps/api') })
        .__TAURI__;
      await api.getCurrentWindow().minimize();
    });
    const minimized = () =>
      browser.execute(async () => {
        const { window: api } = (
          window as unknown as { __TAURI__: typeof import('@tauri-apps/api') }
        ).__TAURI__;
        return api.getCurrentWindow().isMinimized();
      });
    await browser.waitUntil(minimized);
    await promisify(execFile)(resolve('target/native-automation/OpenRecallAutomation.exe'), [], {
      timeout: 15000,
      env: {
        ...process.env,
        OPENRECALL_TEST_DATA: resolve(root, 'data'),
        OPENRECALL_TEST_DOWNLOADS: resolve(root, 'downloads'),
      },
    });
    await browser.waitUntil(async () => !(await minimized()));
    await heading('مجموعاتي');
  });
  it('preserves dialog focus/escape and restores focus after its own window hides and regains focus', async () => {
    await click('المجموعات');
    await heading('مجموعاتي');
    const create = await $('button=إنشاء مجموعة');
    await create.click();
    await expect($('dialog input')).toBeFocused();
    await browser.keys('Escape');
    await expect($('dialog')).not.toExist();
    await expect(create).toBeFocused();
    const result = await browser.execute(async () => {
      const tauri = (
        window as unknown as {
          __TAURI__: {
            window: typeof import('@tauri-apps/api/window');
            webview: typeof import('@tauri-apps/api/webview');
          };
        }
      ).__TAURI__;
      const win = tauri.window.getCurrentWindow();
      const webview = tauri.webview.getCurrentWebview();
      let blurred = 0,
        focused = 0;
      const waitFor = async (stage: string, condition: () => boolean | Promise<boolean>) => {
        const limit = performance.now() + 5000;
        while (!(await condition()) && performance.now() < limit)
          await new Promise((resolve) => setTimeout(resolve, 50));
        if (!(await condition()))
          throw new Error(`Missing ${stage} (blur=${blurred}, focus=${focused})`);
      };
      await win.setFocus();
      await webview.setFocus();
      await waitFor('visible window', () => win.isVisible());
      // The embedded Tauri driver in v2 emulates DOM focus in WebView2.
      // Observe the real window events and independently check the active control.
      const unlisten = await win.onFocusChanged(({ payload }) => {
        if (!payload) blurred++;
        else if (blurred > 0) focused++;
      });
      try {
        await win.hide();
        await waitFor('blur after hide', async () => blurred > 0 && !(await win.isVisible()));
        await win.show();
        await win.setFocus();
        await webview.setFocus();
        await waitFor('focus after show', () => focused > 0 && win.isVisible());
        return { blurred, focused, active: document.activeElement?.textContent };
      } finally {
        await unlisten();
      }
    });
    expect(result).toEqual(
      expect.objectContaining({
        blurred: expect.any(Number),
        focused: expect.any(Number),
        active: 'إنشاء مجموعة',
      }),
    );
    expect(result.blurred).toBeGreaterThan(0);
    expect(result.focused).toBeGreaterThan(0);
    await expect(create).toBeFocused();
    await audit('native-refocused');
  });
});
