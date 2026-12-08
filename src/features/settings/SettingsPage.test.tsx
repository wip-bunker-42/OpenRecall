import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SettingsPage } from './SettingsPage';
import { SchedulingSettings } from './SchedulingSettings';
import { fixtureApi, nativeFixture, bootstrapFixture, deckFixture } from '../../test/mockApi';
import { profileFixture } from '../../test/profileFixtures';
import { DeckPage } from '../cards/DeckPage';

it('keeps the deck-policy confirmation after loading the saved deck revision', async () => {
  let deck = deckFixture;
  const api = fixtureApi((r) => {
    if (r.kind === 'getDeck') return { kind: r.kind, payload: deck };
    if (r.kind === 'listProfiles') return { kind: r.kind, payload: [profileFixture] };
    if (r.kind === 'saveDeckPolicy') {
      deck = { ...deck, desiredRetention: r.payload.desiredRetention, revision: 'new-revision' };
      return { kind: r.kind, payload: deck };
    }
  });
  const user = userEvent.setup();
  render(<DeckPage deckId="deck-1" api={api} native={nativeFixture} navigate={vi.fn()} />);
  await user.type(await screen.findByLabelText('الاحتفاظ لهذه المجموعة (٪)'), '85');
  await user.click(screen.getByRole('button', { name: 'حفظ إعدادات المجموعة' }));
  expect(await screen.findByText('حُفظت إعدادات المجموعة.')).toBeVisible();
  expect(screen.getByLabelText('الاحتفاظ لهذه المجموعة (٪)')).toHaveValue(85);
  expect(screen.getByRole('button', { name: 'بدء المراجعة' })).toBeEnabled();
});

it('blocks card mutations while deck-policy edits are unsaved and restores them after discard', async () => {
  const api = fixtureApi((r) => {
    if (r.kind === 'getDeck') return { kind: r.kind, payload: deckFixture };
    if (r.kind === 'listProfiles') return { kind: r.kind, payload: [profileFixture] };
  });
  const user = userEvent.setup();
  render(<DeckPage deckId="deck-1" api={api} native={nativeFixture} navigate={vi.fn()} />);
  await user.type(await screen.findByLabelText('الاحتفاظ لهذه المجموعة (٪)'), '85');
  expect(screen.getByRole('button', { name: 'إنشاء بطاقة' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'بدء المراجعة' })).toBeDisabled();
  expect(screen.getByLabelText('الاحتفاظ لهذه المجموعة (٪)')).toHaveValue(85);
  await user.click(screen.getByRole('button', { name: 'تجاهل تعديلات المجموعة' }));
  expect(screen.getByRole('button', { name: 'إنشاء بطاقة' })).toBeEnabled();
});

it('preserves a deck-policy draft and its base revision across background refreshes', async () => {
  const savePolicy = vi.fn();
  const api = fixtureApi((r) => {
    if (r.kind === 'saveDeckPolicy') {
      savePolicy(r.payload);
      throw { code: 'conflict' };
    }
  });
  const user = userEvent.setup();
  const props = { api, onSaved: vi.fn(), navigate: vi.fn() };
  const view = render(<SchedulingSettings deck={deckFixture} {...props} />);
  await user.type(screen.getByLabelText('الاحتفاظ لهذه المجموعة (٪)'), '85');
  const refreshed = { ...deckFixture, revision: 'new-revision', desiredRetention: 0.94 };
  view.rerender(<SchedulingSettings deck={refreshed} {...props} />);
  expect(screen.getByLabelText('الاحتفاظ لهذه المجموعة (٪)')).toHaveValue(85);
  await user.click(screen.getByRole('button', { name: 'حفظ إعدادات المجموعة' }));
  expect(savePolicy).toHaveBeenCalledWith(
    expect.objectContaining({ expectedRevision: deckFixture.revision, desiredRetention: 0.85 }),
  );
  expect(screen.getByRole('alert')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'تجاهل تعديلات المجموعة' }));
  expect(screen.getByLabelText('الاحتفاظ لهذه المجموعة (٪)')).toHaveValue(94);
});
it('exposes all settings with approved limits, native read-only information and explicit defaults', async () => {
  const calls: unknown[] = [];
  const api = fixtureApi((r) => {
    calls.push(r);
    if (r.kind === 'saveSettings')
      return { kind: r.kind, payload: { ...r.payload.settings, revision: 'saved' } };
  });
  const user = userEvent.setup();
  render(<SettingsPage api={api} native={nativeFixture} navigate={vi.fn()} />);
  expect(await screen.findByLabelText('المنطقة الزمنية')).toHaveValue('Africa/Cairo');
  expect(screen.getByLabelText('بداية يوم المذاكرة')).toHaveValue('01:00');
  expect(screen.getByLabelText('الاحتفاظ المطلوب (٪)')).toHaveValue(90);
  expect(screen.getByLabelText('الاحتفاظ المطلوب (٪)')).toHaveAttribute('min', '70');
  expect(screen.getByLabelText('الاحتفاظ المطلوب (٪)')).toHaveAttribute('max', '99');
  expect(screen.getByLabelText('الحد الأدنى للفاصل (ثانية)')).toBeVisible();
  expect(screen.getByLabelText('الحد الأدنى للفاصل (ثانية)')).toHaveAttribute('min', '10');
  expect(screen.getByLabelText('الحد الأدنى للفاصل (ثانية)')).toHaveAttribute('max', '3600');
  expect(screen.getByLabelText('الحد الأقصى للفاصل (يوم)')).toHaveValue(36500);
  expect(screen.getByLabelText('تفعيل اختصارات المراجعة')).toBeChecked();
  expect(screen.getByLabelText('حجم النص (٪)')).toHaveAttribute('min', '80');
  expect(screen.getByLabelText('حجم النص (٪)')).toHaveAttribute('max', '200');
  expect(screen.getByLabelText('عدد البطاقات في الصفحة')).toHaveValue('20');
  expect(screen.getByLabelText('الحركة')).toHaveValue('followSystem');
  await user.click(screen.getByText('معلومات التطبيق'));
  expect(await screen.findByLabelText('محرك الجدولة')).toHaveAttribute('readonly');
  expect(screen.getByLabelText('مجلد البيانات')).toHaveValue('test-data');
  await user.clear(screen.getByLabelText('الاحتفاظ المطلوب (٪)'));
  await user.type(screen.getByLabelText('الاحتفاظ المطلوب (٪)'), '69');
  await user.click(screen.getByRole('button', { name: 'حفظ الإعدادات' }));
  expect(screen.getByRole('alert')).toBeVisible();
  expect(calls).not.toContainEqual(expect.objectContaining({ kind: 'saveSettings' }));
  await user.click(screen.getByRole('button', { name: 'استعادة القيم الافتراضية' }));
  expect(screen.getByLabelText('الاحتفاظ المطلوب (٪)')).toHaveValue(90);
  await user.click(screen.getByRole('button', { name: 'حفظ الإعدادات' }));
  expect(calls).toContainEqual({
    kind: 'saveSettings',
    payload: { settings: bootstrapFixture.settings, expectedRevision: 'settings-revision' },
  });
});
it('saves independent deck overrides and explains shared profile changes before assigning', async () => {
  const calls: unknown[] = [];
  const api = fixtureApi((r) => {
    calls.push(r);
    if (r.kind === 'listProfiles') return { kind: r.kind, payload: [profileFixture] };
    if (r.kind === 'getProfile') return { kind: r.kind, payload: profileFixture };
    if (r.kind === 'saveDeckPolicy') return { kind: r.kind, payload: deckFixture };
  });
  const user = userEvent.setup();
  render(<SchedulingSettings deck={deckFixture} api={api} onSaved={vi.fn()} navigate={vi.fn()} />);
  await screen.findByLabelText('الاحتفاظ لهذه المجموعة (٪)');
  await user.type(screen.getByLabelText('الاحتفاظ لهذه المجموعة (٪)'), '85');
  await user.click(screen.getByRole('button', { name: 'حفظ إعدادات المجموعة' }));
  expect(calls).toContainEqual({
    kind: 'saveDeckPolicy',
    payload: {
      deckId: 'deck-1',
      desiredRetention: 0.85,
      minIntervalSeconds: null,
      maxIntervalDays: null,
      expectedRevision: 'deck-revision',
    },
  });
  expect(screen.getByText(/اترك الحقول فارغة/)).toBeVisible();
});
