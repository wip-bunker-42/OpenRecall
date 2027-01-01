import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReviewPage } from '../review/ReviewPage';
import { fixtureApi, nativeFixture, bootstrapFixture } from '../../test/mockApi';
import { spellingDeck, spellingQuestion, sourceContext } from '../../test/spellingFixtures';
import { completedFixture } from '../../test/reviewFixtures';
import type { Request } from '../../shared/generated/Request';
import type { Response } from '../../shared/generated/Response';
import { App } from '../../app/App';
const marker = 'private-attempt-marker';
it('selects only the word on focus without announcing instructions', async () => {
  render(<ReviewPage sessionId="session-1" api={reviewApi()} navigate={() => {}} />);
  const field = await screen.findByRole('textbox', { name: 'مساحة الكتابة' });
  expect(field).toHaveValue('English\n');
  expect(field).toHaveFocus();
  expect((field as HTMLTextAreaElement).selectionStart).toBe(0);
  expect((field as HTMLTextAreaElement).selectionEnd).toBe('English'.length);
  expect(field).toHaveAccessibleDescription('');
});
function reviewApi(
  handler?: (r: Request) => Response | undefined | Promise<Response | undefined>,
  calls: Request[] = [],
) {
  return fixtureApi(async (r) => {
    calls.push(r);
    const response = await handler?.(r);
    if (response) return response;
    if (r.kind === 'readSession' || r.kind === 'startSession')
      return { kind: r.kind, payload: spellingQuestion };
    if (r.kind === 'setSessionActivity')
      return { kind: r.kind, payload: { activeMs: 0, questionMs: 0 } };
    if (r.kind === 'listSpellingSources')
      return { kind: r.kind, payload: { items: [sourceContext], total: 1, page: 1, pageSize: 20 } };
  });
}
it('shows a manually readable whole word, focused prefilled field and direct intervals', async () => {
  const calls: Request[] = [];
  const user = userEvent.setup();
  const api = reviewApi(
    (r) => (r.kind === 'rateCard' ? { kind: r.kind, payload: completedFixture } : undefined),
    calls,
  );
  render(<ReviewPage sessionId="session-1" api={api} navigate={() => {}} />);
  const field = await screen.findByRole('textbox', { name: 'مساحة الكتابة' });
  expect(field).toHaveFocus();
  const word = screen.getByText('English', { exact: true, selector: 'p' });
  expect(word.childNodes).toHaveLength(1);
  expect(word.firstChild?.nodeType).toBe(Node.TEXT_NODE);
  expect(word).toHaveAttribute('lang', 'en');
  expect(word).toHaveAttribute('dir', 'ltr');
  expect(word.closest('[aria-live]')).toBeNull();
  for (const [key, value] of [
    ['spellcheck', 'false'],
    ['autocorrect', 'off'],
    ['autocomplete', 'off'],
    ['autocapitalize', 'off'],
  ])
    expect(field).toHaveAttribute(key, value);
  expect(screen.getByText('طريقة التدريب').closest('details')).not.toHaveAttribute('open');
  await user.click(screen.getByText('طريقة التدريب'));
  expect(screen.getByText(/تختفي الكتابة بمجرد مغادرة البطاقة/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'عرض الإجابة' })).not.toBeInTheDocument();
  expect(screen.getByText('عرض البطاقة الأصلية').closest('details')).not.toHaveAttribute('open');
  expect(calls.some((r) => r.kind === 'listSpellingSources')).toBe(false);
  expect(screen.getByRole('button', { name: /افتكرتها بسهولة.*بعد نحو ٣٠ يوم/ })).toBeEnabled();
  await user.click(screen.getByRole('button', { name: /افتكرتها بسهولة/ }));
  await screen.findByRole('heading', { name: 'ملخص الجلسة' });
  expect(calls.some((r) => r.kind === 'rateCard')).toBe(true);
});

it('retains only the same DOM field across blur, context, polling and pending or failed grades', async () => {
  const user = userEvent.setup();
  const calls: Request[] = [];
  let reject!: (error: unknown) => void;
  const api = reviewApi(
    (r) =>
      r.kind === 'rateCard'
        ? new Promise<Response>((_, fail) => {
            reject = fail;
          })
        : undefined,
    calls,
  );
  const local = vi.spyOn(Storage.prototype, 'setItem');
  try {
    render(<ReviewPage sessionId="session-1" api={api} navigate={() => {}} />);
    const field = await screen.findByRole('textbox', { name: 'مساحة الكتابة' });
    await user.clear(field);
    await user.type(field, marker);
    await user.click(screen.getByText('عرض البطاقة الأصلية'));
    await screen.findByText('معنى محفوظ');
    expect(field).toHaveValue(marker);
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(screen.getByRole('textbox', { name: 'مساحة الكتابة' })).toBe(field);
    expect(field).toHaveValue(marker);
    await user.click(screen.getByRole('button', { name: /افتكرتها بسهولة/ }));
    expect(field).toHaveValue(marker);
    await act(async () => reject({ code: 'storage' }));
    await screen.findByRole('alert');
    expect(screen.getByRole('textbox', { name: 'مساحة الكتابة' })).toBe(field);
    expect(field).toHaveValue(marker);
    expect(JSON.stringify(calls)).not.toContain(marker);
    expect(local.mock.calls).toHaveLength(0);
  } finally {
    local.mockRestore();
  }
});

it.each(['advance', 'summary'])(
  'destroys attempts after %s and restores only the target on undo',
  async (next) => {
    const user = userEvent.setup();
    const calls: Request[] = [];
    const api = reviewApi((r) => {
      if (r.kind === 'rateCard')
        return {
          kind: r.kind,
          payload:
            next === 'summary'
              ? completedFixture
              : {
                  ...spellingQuestion,
                  payload: {
                    ...spellingQuestion.payload,
                    presentationId: 'presentation-2',
                    canUndo: true,
                  },
                },
        };
      if (r.kind === 'undoReview') return { kind: r.kind, payload: spellingQuestion };
    }, calls);
    render(<ReviewPage sessionId="session-1" api={api} navigate={() => {}} />);
    const first = await screen.findByRole('textbox', { name: 'مساحة الكتابة' });
    await user.clear(first);
    await user.type(first, marker);
    await user.click(screen.getByRole('button', { name: /افتكرتها بسهولة/ }));
    if (next === 'summary') await screen.findByRole('heading', { name: 'ملخص الجلسة' });
    else {
      await waitFor(() =>
        expect(screen.getByRole('textbox', { name: 'مساحة الكتابة' })).not.toBe(first),
      );
      expect(screen.getByRole('textbox', { name: 'مساحة الكتابة' })).toHaveValue('English\n');
    }
    await user.click(screen.getByRole('button', { name: 'التراجع عن آخر إجراء' }));
    expect(await screen.findByRole('textbox', { name: 'مساحة الكتابة' })).toHaveValue('English\n');
    expect(JSON.stringify(calls)).not.toContain(marker);
  },
);

it('leaves spelling ratings in their original order with no session filters', async () => {
  render(<ReviewPage sessionId="session-1" api={reviewApi()} navigate={() => {}} />);
  await screen.findByRole('textbox', { name: 'مساحة الكتابة' });
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  const buttons = screen.getAllByRole('button', { name: /نسيت|افتكرتها/ });
  expect(buttons.map((b) => b.querySelector('kbd')?.textContent)).toEqual(['1', '2', '3', '4']);
  expect(buttons[0]).toHaveAccessibleName(/نسيت/);
});

it('leaves textarea editing shortcuts intact and rates outside it without revealing', async () => {
  const user = userEvent.setup();
  const calls: Request[] = [];
  const api = reviewApi(
    (r) => (r.kind === 'rateCard' ? { kind: r.kind, payload: completedFixture } : undefined),
    calls,
  );
  render(<ReviewPage sessionId="session-1" api={api} navigate={() => {}} />);
  const field = await screen.findByRole('textbox', { name: 'مساحة الكتابة' });
  await user.type(field, '1234');
  await user.keyboard('{Control>}z{/Control}');
  expect(
    calls.some(
      (r) => r.kind === 'rateCard' || r.kind === 'undoReview' || r.kind === 'revealAnswer',
    ),
  ).toBe(false);
  screen.getByRole('heading', { name: 'الكلمة' }).focus();
  fireEvent.keyDown(screen.getByRole('heading', { name: 'الكلمة' }), { key: ' ', code: 'Space' });
  expect(calls.some((r) => r.kind === 'revealAnswer')).toBe(false);
  fireEvent.keyDown(screen.getByRole('heading', { name: 'الكلمة' }), { key: '4' });
  await screen.findByRole('heading', { name: 'ملخص الجلسة' });
  expect(calls.filter((r) => r.kind === 'rateCard')).toHaveLength(1);
});

it('discards practice text on navigation and resume without treating it as unsaved data', async () => {
  const user = userEvent.setup();
  const calls: Request[] = [];
  const api = reviewApi((r) => {
    if (r.kind === 'bootstrap')
      return { kind: r.kind, payload: { ...bootstrapFixture, decks: [spellingDeck] } };
    if (r.kind === 'closeSession') return { kind: r.kind, payload: { id: 'session-1' } };
  }, calls);
  const page = render(<App api={api} native={nativeFixture} />);
  await user.click(
    await screen.findByRole('button', { name: `بدء المراجعة، ${spellingDeck.name}` }),
  );
  await user.clear(await screen.findByRole('textbox', { name: 'مساحة الكتابة' }));
  await user.type(screen.getByRole('textbox', { name: 'مساحة الكتابة' }), marker);
  await user.click(screen.getByRole('button', { name: 'المجموعات' }));
  await screen.findByRole('heading', { name: 'مجموعاتي' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: `بدء المراجعة، ${spellingDeck.name}` }));
  expect(await screen.findByRole('textbox', { name: 'مساحة الكتابة' })).toHaveValue('English\n');
  await user.clear(screen.getByRole('textbox', { name: 'مساحة الكتابة' }));
  await user.type(screen.getByRole('textbox', { name: 'مساحة الكتابة' }), marker);
  page.unmount();
  render(<ReviewPage sessionId="session-1" api={api} navigate={() => {}} />);
  expect(await screen.findByRole('textbox', { name: 'مساحة الكتابة' })).toHaveValue('English\n');
  expect(JSON.stringify(calls)).not.toContain(marker);
});
