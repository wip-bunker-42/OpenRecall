import { test, expect, audit, deck } from './helpers';

test('cards and everyday collection controls are available without opening disclosures', async ({
  app,
}) => {
  await deck(app);
  await expect(app.getByRole('searchbox', { name: 'البحث في البطاقات' })).toBeVisible();
  const scheduling = app.getByRole('heading', { name: 'الجدولة والتحسين' });
  await app.getByRole('link', { name: 'الجدولة والتحسين' }).press('Enter');
  await expect(scheduling).toBeFocused();
  await expect(app.getByLabel('الاحتفاظ لهذه المجموعة (٪)')).toBeVisible();
  await expect(app.getByText(/^عرض إجابات وصيغ البطاقة/).first()).toBeVisible();
  await expect(
    app.locator('details[open]').filter({ hasText: 'عرض إجابات وصيغ البطاقة' }),
  ).toHaveCount(0);
});

test('editing a card leaves its save confirmation next to the card', async ({ app }) => {
  await deck(app);
  const edit = app.getByRole('button', { name: 'تعديل البطاقة ١', exact: true });
  await edit.press('Enter');
  const editor = app.getByRole('dialog', { name: 'تعديل البطاقة' });
  await editor.getByLabel('السؤال، الصيغة ١', { exact: true }).fill('سؤال بعد التعديل');
  await editor.getByRole('button', { name: 'حفظ البطاقة' }).click();
  await expect(editor).toHaveCount(0);
  const card = app.getByRole('listitem').filter({ hasText: 'سؤال بعد التعديل' });
  await expect(card.getByRole('status')).toHaveText('حُفظت البطاقة.');
  await expect(edit).toBeFocused();
});

test('editing a card out of the search results returns focus to search and still confirms saving', async ({
  app,
}) => {
  await deck(app);
  const search = app.getByRole('searchbox', { name: 'البحث في البطاقات' });
  await search.fill('مرحبا');
  await search.press('Enter');
  const edit = app.getByRole('button', { name: 'تعديل البطاقة ١', exact: true });
  await edit.press('Enter');
  const editor = app.getByRole('dialog', { name: 'تعديل البطاقة' });
  await editor.getByLabel('السؤال، الصيغة ١', { exact: true }).fill('سؤال مختلف');
  await editor.getByRole('button', { name: 'حفظ البطاقة' }).click();
  await expect(edit).toHaveCount(0);
  await expect(search).toBeFocused();
  await expect(app.getByRole('status').filter({ hasText: 'حُفظت البطاقة.' })).toBeInViewport();
});

test('library keyboard, create rename delete and native dialog focus restoration', async ({
  app,
}) => {
  await audit(app, 'library');
  await app.screenshot({ path: 'target/qa-library.png', fullPage: true });
  const create = app.getByRole('button', { name: 'إنشاء مجموعة', exact: true });
  await create.focus();
  await app.keyboard.press('Enter');
  await expect(app.getByLabel('اسم المجموعة')).toBeFocused();
  await audit(app, 'create-dialog');
  await app.keyboard.press('Escape');
  await expect(create).toBeFocused();
  await create.click();
  await app.getByLabel('اسم المجموعة').fill('علوم English');
  await app.getByRole('button', { name: 'إنشاء', exact: true }).click();
  await app.getByRole('button', { name: 'إعادة تسمية علوم English' }).click();
  await app.getByLabel('اسم المجموعة').fill('علوم جديدة');
  await app.getByRole('button', { name: 'حفظ الاسم' }).click();
  await app.getByRole('button', { name: 'حذف علوم جديدة' }).click();
  await audit(app, 'delete-dialog');
  await app.getByRole('button', { name: 'حذف المجموعة نهائيًا' }).click();
  await expect(app.getByRole('button', { name: 'علوم جديدة', exact: true })).toHaveCount(0);
});
test('deck collapsed/expanded statistics and mixed text card editor', async ({ app }) => {
  await deck(app);
  await audit(app, 'deck-collapsed');
  await app.getByRole('heading', { name: 'إحصاءات المجموعة', exact: true }).click();
  await audit(app, 'deck-statistics');
  await app.getByRole('button', { name: 'إنشاء بطاقة', exact: true }).click();
  await audit(app, 'card-editor');
  const fields = app.getByRole('dialog').locator('textarea');
  await fields.nth(0).fill('日本語 <script>literal</script> عربي');
  await fields.nth(1).fill('English إجابة');
  await app.getByRole('button', { name: 'إضافة صيغة بديلة' }).click();
  await audit(app, 'variant-editor');
});
