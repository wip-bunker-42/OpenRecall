import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Api, NativeApi } from '../../shared/api';
import type { Navigate } from '../../app/navigation';
import type { ReviewFilter } from '../../shared/generated/ReviewFilter';
import { useReviewSession } from './useReviewSession';
import { ReviewQuestion } from './ReviewQuestion';
import { EssayQuestion } from './EssayQuestion';
import { MultipleChoiceQuestion } from './MultipleChoiceQuestion';
import { ChoiceFeedback } from './ChoiceFeedback';
import { SpellingQuestion } from '../spelling/SpellingQuestion';
import { ReviewSummary } from './ReviewSummary';
import { ratings } from './RatingButtons';
import { FormErrors } from '../../components/FormErrors';
import { StatusRegion } from '../../components/StatusRegion';
import { dateTime, interval, number } from '../../shared/format';
const filters: { value: ReviewFilter; label: string }[] = [
  { value: 'all', label: 'كل البطاقات المستحقة' },
  { value: 'new', label: 'البطاقات الجديدة فقط' },
  { value: 'previouslyReviewed', label: 'بطاقات سبق تقييمها' },
];
export function ReviewPage({
  sessionId,
  api,
  native,
  navigate,
  shortcutsEnabled = true,
  timezone = 'Africa/Cairo',
  deckId,
  onBusyChange,
  externalBusy = false,
}: {
  sessionId: string;
  api: Api;
  native?: NativeApi;
  navigate: Navigate;
  shortcutsEnabled?: boolean;
  timezone?: string;
  deckId?: string;
  onBusyChange?: (busy: boolean) => void;
  externalBusy?: boolean;
}) {
  const session = useReviewSession(api, sessionId);
  const { view, busy: sessionBusy, pendingRating } = session;
  const busy = sessionBusy || externalBusy;
  const latest = useRef(session);
  latest.current = session;
  const emptyHeading = useRef<HTMLHeadingElement>(null);
  const [drafts, setDrafts] = useState<Record<string, { revision: string; ids: string[] }>>({});
  const frame = view?.state === 'question' ? view.payload : null;
  const displayKey = frame && `${frame.sessionId}:${frame.presentationId}:${frame.cardRevision}`;
  const choiceDraft = frame ? drafts[frame.presentationId] : undefined;
  const selected =
    frame && choiceDraft?.revision === frame.cardRevision
      ? choiceDraft.ids
      : (frame?.choices?.selectedIds ?? []);
  const [edit, setEdit] = useState<{ key: string; ids: string[] } | null>(null);
  const choiceUndo = edit && edit.key === displayKey && !frame?.choices?.confirmedCorrect;
  const canUndo = choiceUndo || view?.payload.canUndo;
  function undo() {
    if (choiceUndo && frame && edit) {
      setDrafts((values) => ({
        ...values,
        [frame.presentationId]: { revision: frame.cardRevision, ids: edit.ids },
      }));
      setEdit(null);
    } else if (view?.payload.canUndo) void session.undo();
  }
  const keyboardUndo = useEffectEvent((event: KeyboardEvent) => {
    if (!canUndo) return;
    event.preventDefault();
    undo();
  });
  const confirming = useRef<string | null>(null);
  function clearConfirmedDraft() {
    const id = confirming.current;
    confirming.current = null;
    if (!id) return;
    setEdit(null);
    setDrafts((values) => {
      const next = { ...values };
      delete next[id];
      return next;
    });
  }
  useEffect(() => {
    onBusyChange?.(sessionBusy);
    return () => onBusyChange?.(false);
  }, [sessionBusy, onBusyChange]);
  useEffect(() => {
    if (view?.state === 'emptyFilter') emptyHeading.current?.focus();
  }, [view?.state]);
  useEffect(() => {
    if (!shortcutsEnabled) return;
    const keydown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const s = latest.current;
      if (
        e.repeat ||
        externalBusy ||
        e.altKey ||
        s.busy ||
        s.pendingRating ||
        target.closest(
          'textarea,select,[contenteditable=true],[role=textbox],input:not([type=radio]):not([type=checkbox])',
        )
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        keyboardUndo(e);
        return;
      }
      if (e.ctrlKey || e.metaKey || target.closest('input')) return;
      if (
        e.code === 'Space' &&
        !target.closest('button,summary') &&
        s.view?.state === 'question' &&
        s.view.payload.mode === 'standard' &&
        s.view.payload.form.questionType === 'recall' &&
        !s.view.payload.answerRevealed
      ) {
        e.preventDefault();
        void s.reveal();
      } else if (/^[1-4]$/.test(e.key) && s.view?.state === 'question' && s.view.payload.canRate) {
        e.preventDefault();
        void s.rate(ratings[Number(e.key) - 1]);
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [shortcutsEnabled, externalBusy]);
  const last = view?.state === 'choiceFeedback' ? null : view?.payload.lastReview;
  const lastMessage = last
    ? `موعد المراجعة الجديد: ${dateTime(last.dueAt, timezone)}، ${interval(last.intervalSeconds)}.`
    : '';
  return (
    <>
      <div className="review-toolbar">
        <button
          disabled={busy}
          onClick={() => navigate(deckId ? { page: 'deck', deckId } : { page: 'library' })}
        >
          {deckId ? 'العودة إلى المجموعة' : 'العودة إلى المجموعات'}
        </button>
        <button disabled={busy || pendingRating || !canUndo} onClick={undo}>
          التراجع عن آخر إجراء
        </button>
        {(view?.state === 'question' || view?.state === 'choiceFeedback') && (
          <button
            className="danger"
            disabled={busy || pendingRating}
            onClick={async (event) => {
              if (event.detail <= 1 && (await session.deleteCard())) setEdit(null);
            }}
          >
            حذف البطاقة
          </button>
        )}
        {view && view.state !== 'summary' && (
          <button
            disabled={busy || pendingRating}
            onClick={async () => {
              if (await session.end()) setEdit(null);
            }}
          >
            إنهاء الجلسة
          </button>
        )}
      </div>
      <FormErrors error={session.error} focus={!session.errorIsBackground} />
      {session.error && (
        <div className="actions">
          {pendingRating && (
            <button
              disabled={busy}
              onClick={async () => {
                if (await session.retryRating()) clearConfirmedDraft();
              }}
            >
              {session.pendingAction === 'deleteReviewCard'
                ? 'إعادة محاولة الحذف'
                : session.pendingAction === 'confirmChoices'
                  ? 'إعادة محاولة تأكيد الإجابة'
                  : 'إعادة محاولة التقييم'}
            </button>
          )}
          <button
            disabled={busy}
            onClick={async () => {
              const result = await session.recover();
              if (
                result &&
                (result.state !== 'question' ||
                  result.payload.choices?.confirmedCorrect ||
                  result.payload.presentationId !== confirming.current)
              )
                clearConfirmedDraft();
            }}
          >
            تحديث الجلسة
          </button>
        </div>
      )}
      <StatusRegion message={[session.message, lastMessage].filter(Boolean).join(' ')} />
      {!view ? (
        <>
          <h1 tabIndex={-1}>المراجعة</h1>
          <p role="status">جارٍ فتح الجلسة…</p>
        </>
      ) : (
        <>
          {view.state !== 'summary' && (
            <>
              <fieldset className="review-filters" disabled={busy || pendingRating}>
                <legend>بطاقات هذه الجلسة</legend>
                {filters.map((f) => (
                  <label key={f.value}>
                    <input
                      type="radio"
                      name={`review-filter-${sessionId}`}
                      value={f.value}
                      checked={view.payload.filter === f.value}
                      onChange={async () => {
                        if (await session.setFilter(f.value)) setEdit(null);
                      }}
                    />
                    {f.label}
                  </label>
                ))}
              </fieldset>
              <details className="filter-help">
                <summary>كيف تعمل الفلاتر؟</summary>
                <p>
                  الجديدة هي التي لم تُقيَّم من قبل. بعد أول تقييم، حتى «نسيت»، تنتقل إلى البطاقات التي
                  سبق تقييمها. تبديل الفلتر يحتفظ بالسؤال وصيغته وإظهار إجابته.
                </p>
              </details>
              <p className="review-progress" role="status" aria-live="polite">
                {view.state === 'question'
                  ? `البطاقة ${number(view.payload.progress.current)} من ${number(view.payload.progress.total)}`
                  : `راجعت ${number(view.payload.progress.completed)} بطاقة في الجلسة`}
              </p>
              <progress
                aria-label="تقدم الجلسة"
                value={view.payload.progress.completed}
                max={Math.max(1, view.payload.progress.total)}
              />
            </>
          )}
          {view.state === 'question' && view.payload.mode === 'spelling' ? (
            <SpellingQuestion
              key={`${view.payload.sessionId}:${view.payload.presentationId}`}
              api={api}
              frame={view.payload}
              disabled={busy || pendingRating}
              onRate={(r) => void session.rate(r)}
            />
          ) : frame?.form.questionType === 'essay' ? (
            <EssayQuestion
              key={displayKey}
              frame={frame}
              copy={native?.copyQuestion}
              disabled={busy || pendingRating}
              onRate={(rating) => void session.rate(rating)}
            />
          ) : frame?.form.questionType === 'multipleChoice' ? (
            <MultipleChoiceQuestion
              key={displayKey}
              frame={frame}
              copy={native?.copyQuestion}
              disabled={busy || pendingRating}
              selected={selected}
              onSelection={(ids) => {
                if (displayKey) setEdit({ key: displayKey, ids: selected });
                setDrafts((values) => ({
                  ...values,
                  [frame.presentationId]: { revision: frame.cardRevision, ids },
                }));
              }}
              onConfirm={async (submission) => {
                confirming.current = frame.presentationId;
                if (await session.confirmChoices(submission)) clearConfirmedDraft();
              }}
              onRate={(rating) => void session.rate(rating)}
            />
          ) : view.state === 'question' ? (
            <ReviewQuestion
              frame={view.payload}
              disabled={busy || pendingRating}
              onReveal={() => void session.reveal()}
              onRate={(r) => void session.rate(r)}
            />
          ) : view.state === 'emptyFilter' ? (
            <>
              <h1 tabIndex={-1} ref={emptyHeading}>
                لا توجد بطاقات مطابقة الآن
              </h1>
              <p>
                اختر فلترًا آخر أو أنهِ الجلسة. تدخل البطاقات التي يحين موعدها تلقائيًا ما دامت الجلسة
                مفتوحة.
              </p>
              {view.payload.nextDueAt && (
                <p>الاستحقاق القادم لهذا الفلتر: {dateTime(view.payload.nextDueAt, timezone)}</p>
              )}
            </>
          ) : view.state === 'choiceFeedback' ? (
            <ChoiceFeedback
              key={`${view.payload.sessionId}:${view.payload.feedbackId}:${view.payload.cardRevision}`}
              frame={view.payload}
              copy={native?.copyQuestion}
              disabled={busy || pendingRating}
              onContinue={() => void session.continueFeedback()}
              timezone={timezone}
            />
          ) : (
            <ReviewSummary summary={view.payload} timezone={timezone} />
          )}
        </>
      )}
      {shortcutsEnabled && (
        <details className="shortcuts-help">
          <summary>اختصارات المراجعة</summary>
          <p>
            مسافة لعرض الإجابة، والأرقام 1 إلى 4 للتقييم، وCtrl+Z للتراجع. تتوقف الاختصارات داخل
            حقول النص وعلى الأزرار وعند تعطيلها في الإعدادات.
          </p>
        </details>
      )}
    </>
  );
}
