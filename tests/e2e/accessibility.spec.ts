import { test, expect, audit } from './helpers';

test('settings keep save confirmation in view and clear it when editing again', async ({ app }) => {
  await app.setViewportSize({ width: 540, height: 540 });
  await app.getByRole('button', { name: 'الإعدادات', exact: true }).click();
  const retention = app.getByLabel('الاحتفاظ المطلوب (٪)', { exact: true });
  const save = app.getByRole('button', { name: 'حفظ الإعدادات', exact: true });
  const confirmation = app.getByRole('status').filter({ hasText: 'حُفظت الإعدادات.' });
  await retention.fill('85');
  await retention.press('Enter');
  await expect(confirmation).toBeInViewport();
  await expect(save).toBeFocused();
  await expect(retention).toHaveValue('85');
  await audit(app, 'settings-saved');
  await retention.fill('101');
  await expect(confirmation).toHaveCount(0);
  await save.press('Enter');
  await expect(app.getByRole('alert')).toBeInViewport();
  await expect(confirmation).toHaveCount(0);
});

test('settings validation error, readonly information and updater explicit state', async ({
  app,
}) => {
  await app.getByRole('button', { name: 'الإعدادات', exact: true }).click();
  await app.getByText('معلومات التطبيق', { exact: true }).click();
  await audit(app, 'system-information');
  await audit(app, 'updater-idle');
  await app.getByRole('button', { name: /التحقق من.*تحديث/ }).click();
  await expect(app.getByText(/تستخدم أحدث/)).toBeVisible();
  await audit(app, 'updater-current');
  await app.getByLabel('الاحتفاظ المطلوب (٪)', { exact: true }).fill('101');
  await app.getByRole('button', { name: 'حفظ الإعدادات', exact: true }).click();
  await expect(app.getByRole('alert')).toBeVisible();
  await audit(app, 'settings-error');
});
