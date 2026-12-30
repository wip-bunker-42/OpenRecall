import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ImportDialog } from './ImportDialog';
import { fixtureApi, nativeFixture } from '../../test/mockApi';
import { importFixture } from '../../test/cardFixtures';
import { ImportPreview } from './ImportPreview';
import { App } from '../../app/App';
it('opens the picker from the library and imports a clean batch without prompts', async () => {
  const user = userEvent.setup();
  const pickImportFile = vi
    .fn()
    .mockResolvedValue({ name: 'cards.json', text: '[{"front":"Q","back":"A"}]' });
  const commits: unknown[] = [];
  const api = fixtureApi((r) => {
    if (r.kind === 'previewImport') {
      expect(r.payload.deckId).toBe('deck-1');
      return {
        kind: r.kind,
        payload: {
          ...importFixture,
          cards: [{ ...importFixture.cards[0], variants: [] }],
          counts: { ...importFixture.counts, invalidCards: 0, invalidForms: 0, duplicateForms: 0 },
        },
      };
    }
    if (r.kind === 'commitImport') {
      commits.push(r.payload);
      return {
        kind: r.kind,
        payload: { insertedCards: 1, insertedForms: 1, excludedCards: 0, excludedForms: 0 },
      };
    }
  });
  render(<App api={api} native={{ ...nativeFixture, pickImportFile }} />);
  await user.click(await screen.findByRole('button', { name: 'استيراد بطاقات إلى طب' }));
  expect(await screen.findByText(/استُوردت ١ بطاقة/)).toBeVisible();
  expect(pickImportFile).toHaveBeenCalledTimes(1);
  expect(commits).toEqual([
    {
      previewId: 'preview-1',
      libraryRevision: 'library-revision',
      selectedCardKeys: ['card-0'],
      excludedFormKeys: [],
    },
  ]);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
it('asks before ignoring an unknown field even when every card is valid', async () => {
  const user = userEvent.setup();
  const issue = { field: '$[0].extra', code: 'unknownField' };
  const first = importFixture.cards[0];
  const commit = vi.fn();
  const api = fixtureApi((r) => {
    if (r.kind === 'previewImport')
      return {
        kind: r.kind,
        payload: {
          ...importFixture,
          cards: [{ ...first, primary: { ...first.primary, warnings: [issue] }, variants: [] }],
          warnings: [issue],
          counts: {
            ...importFixture.counts,
            invalidCards: 0,
            invalidForms: 0,
            duplicateForms: 0,
            warnings: 1,
          },
        },
      };
    if (r.kind === 'commitImport') commit();
  });
  render(
    <ImportDialog
      deckId="deck-1"
      api={api}
      native={nativeFixture}
      onComplete={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  await user.click(screen.getByLabelText('محتوى JSON'));
  await user.paste('[{"front":"Q","back":"A","extra":"test"}]');
  await user.click(screen.getByRole('button', { name: 'استيراد' }));
  expect(await screen.findByText(/حقل غير معروف/)).toBeVisible();
  expect(commit).not.toHaveBeenCalled();
});
it('shows_resolved_titles_and_default_resets_as_plain_text', () => {
  const primary = { ...importFixture.cards[0].primary, questionTitle: 'ترجم' };
  const preview = {
    ...importFixture,
    cards: [
      {
        ...importFixture.cards[0],
        primary,
        variants: [
          { ...primary, key: 'inherited', front: 'second' },
          { ...primary, key: 'reset', questionTitle: null, front: 'third' },
          { ...primary, key: 'custom', questionTitle: '<b>أكمل</b>', front: 'fourth' },
          {
            ...primary,
            key: 'invalid',
            valid: false,
            issues: [{ field: '$[0].variants[3].questionTitle', code: 'invalidQuestionTitle' }],
          },
        ],
      },
    ],
  };
  render(
    <ImportPreview
      preview={preview}
      onCommit={vi.fn()}
      onBack={vi.fn()}
      onCancel={vi.fn()}
      busy={false}
    />,
  );
  expect(screen.getAllByText('ترجم', { exact: true })).toHaveLength(3);
  expect(screen.getByText('السؤال', { exact: true })).toBeVisible();
  expect(screen.getByText('<b>أكمل</b>', { exact: true }).querySelector('b')).toBeNull();
  expect(screen.getByText(/يلزم عنوان من ١٦٠ حرفًا/)).toBeVisible();
});
it('resets selection to the fresh preview after a conflict', async () => {
  let inspections = 0;
  const updated = {
    ...importFixture,
    previewId: 'preview-2',
    cards: [{ ...importFixture.cards[0], valid: false, variants: [] }],
  };
  const api = fixtureApi((r) => {
    if (r.kind === 'previewImport')
      return {
        kind: r.kind,
        payload:
          inspections++ === 0
            ? { ...importFixture, cards: [{ ...importFixture.cards[0], variants: [] }] }
            : updated,
      };
    if (r.kind === 'commitImport') throw { code: 'conflict' };
  });
  const user = userEvent.setup();
  render(
    <ImportDialog
      deckId="deck-1"
      api={api}
      native={nativeFixture}
      onComplete={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  await user.click(screen.getByLabelText('محتوى JSON'));
  await user.paste('[]');
  await user.click(screen.getByRole('button', { name: 'استيراد' }));
  await user.click(screen.getByRole('button', { name: 'استيراد البطاقات المحددة' }));
  await user.click(screen.getByRole('button', { name: 'تحديث المعاينة وإعادة تحديد البطاقات' }));
  expect(screen.getByLabelText('استيراد البطاقة ١')).not.toBeChecked();
  expect(screen.getByRole('button', { name: 'استيراد البطاقات المحددة' })).toBeDisabled();
});
it('preserves manual valid-form exclusions when excluding invalid forms in bulk, and pages rows', async () => {
  const first = importFixture.cards[0];
  const valid = { ...first.primary, key: 'valid-alternative', front: 'a different question' };
  const preview = {
    ...importFixture,
    cards: [
      { ...first, variants: [...first.variants, valid] },
      ...Array.from({ length: 20 }, (_, i) => ({
        key: `row-${i}`,
        valid: true,
        primary: { ...first.primary, key: `primary-${i}`, front: `question ${i}` },
        variants: [],
        issues: [],
      })),
    ],
  };
  const commit = vi.fn();
  const user = userEvent.setup();
  render(
    <ImportPreview
      preview={preview}
      onCommit={commit}
      onBack={vi.fn()}
      onCancel={vi.fn()}
      busy={false}
    />,
  );
  expect(screen.queryByText('question 19')).not.toBeInTheDocument();
  await user.click(screen.getByLabelText('استبعاد الصيغة البديلة ٣ للبطاقة ١'));
  await user.click(screen.getByRole('button', { name: 'استبعاد كل الصيغ غير الصالحة والمكررة' }));
  expect(screen.getByLabelText('استبعاد الصيغة البديلة ٣ للبطاقة ١')).toBeChecked();
  await user.click(screen.getByRole('button', { name: 'التالي في المعاينة' }));
  expect(screen.getByText('question 19')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'استيراد البطاقات المحددة' }));
  expect(commit).toHaveBeenCalledWith(
    expect.objectContaining({
      excludedFormKeys: expect.arrayContaining([
        'valid-alternative',
        'bad-variant',
        'duplicate-variant',
      ]),
    }),
  );
});
it('previews without writes and requires explicit exclusion of invalid and duplicate alternatives', async () => {
  const calls: unknown[] = [];
  const api = fixtureApi((r) => {
    calls.push(r);
    if (r.kind === 'previewImport') return { kind: r.kind, payload: importFixture };
    if (r.kind === 'commitImport')
      return {
        kind: r.kind,
        payload: { insertedCards: 1, insertedForms: 1, excludedCards: 1, excludedForms: 2 },
      };
  });
  const complete = vi.fn();
  const user = userEvent.setup();
  render(
    <ImportDialog
      deckId="deck-1"
      api={api}
      native={nativeFixture}
      onComplete={complete}
      onCancel={vi.fn()}
    />,
  );
  await user.click(screen.getByLabelText('محتوى JSON'));
  await user.paste('[]');
  await user.click(screen.getByRole('button', { name: 'استيراد' }));
  expect(screen.getByLabelText('استيراد البطاقة ١')).toBeChecked();
  expect(screen.getByLabelText('استيراد البطاقة ٢')).toBeDisabled();
  for (const text of screen.getAllByText('سؤال عربي English'))
    expect(text).toHaveAttribute('dir', 'auto');
  expect(screen.getByRole('button', { name: 'استيراد البطاقات المحددة' })).toBeDisabled();
  expect(calls).not.toContainEqual(expect.objectContaining({ kind: 'commitImport' }));
  await user.click(screen.getByLabelText('استبعاد الصيغة البديلة ١ للبطاقة ١'));
  await user.click(screen.getByLabelText('استبعاد الصيغة البديلة ٢ للبطاقة ١'));
  await user.click(screen.getByRole('button', { name: 'استيراد البطاقات المحددة' }));
  expect(calls).toContainEqual({
    kind: 'commitImport',
    payload: {
      previewId: 'preview-1',
      libraryRevision: 'library-revision',
      selectedCardKeys: ['card-0'],
      excludedFormKeys: ['bad-variant', 'duplicate-variant'],
    },
  });
  expect(complete).toHaveBeenCalledWith({
    insertedCards: 1,
    insertedForms: 1,
    excludedCards: 1,
    excludedForms: 2,
  });
});
it('allows cancellation and cancelled file picking without committing', async () => {
  const calls: unknown[] = [];
  const cancel = vi.fn();
  const native = { ...nativeFixture, pickImportFile: vi.fn().mockResolvedValue(null) };
  const user = userEvent.setup();
  render(
    <ImportDialog
      deckId="deck-1"
      api={fixtureApi((r) => {
        calls.push(r);
        return undefined;
      })}
      native={native}
      onComplete={vi.fn()}
      onCancel={cancel}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'اختيار ملف JSON' }));
  expect(screen.getByLabelText('محتوى JSON')).toHaveValue('');
  await user.click(screen.getByRole('button', { name: 'إلغاء' }));
  expect(cancel).toHaveBeenCalled();
  expect(calls).toHaveLength(0);
});
