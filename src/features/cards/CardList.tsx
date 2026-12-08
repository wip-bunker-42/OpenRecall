import { useEffect, useRef, useState } from 'react';
import type { Api } from '../../shared/api';
import type { CardDetail } from '../../shared/generated/CardDetail';
import type { Page } from '../../shared/generated/Page';
import { FormErrors } from '../../components/FormErrors';
import { StatusRegion } from '../../components/StatusRegion';
import { number, dateTime } from '../../shared/format';
import { questionTypeLabel } from '../../shared/questionTypes';
const phases: Record<string, string> = {
  new: 'جديدة',
  learning: 'تعلّم',
  relearning: 'إعادة تعلّم',
  review: 'مراجعة',
};
export function CardList({
  deckId,
  api,
  pageSize,
  onEdit,
  onDelete,
  revision,
  editFeedback,
  timezone = 'Africa/Cairo',
  editingDisabled = false,
  managed = false,
}: {
  deckId: string;
  api: Api;
  pageSize: number;
  onEdit: (card: CardDetail) => void;
  onDelete: (card: CardDetail) => void;
  revision: number;
  editFeedback: { cardId: string; saved: boolean } | null;
  timezone?: string;
  editingDisabled?: boolean;
  managed?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [input, setInput] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<CardDetail> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const searchInput = useRef<HTMLInputElement>(null);
  const editTrigger = useRef<{ cardId: string; button: HTMLButtonElement } | null>(null);
  const editMessage = editFeedback?.saved ? 'حُفظت البطاقة.' : '';
  const editedCardListed = result?.items.some((card) => card.id === editFeedback?.cardId);
  useEffect(() => {
    let current = true;
    setBusy(true);
    setError(null);
    void api
      .call('listCards', { deckId, query, page, pageSize })
      .then((r) => {
        if (current) {
          if (r.items.length === 0 && page > 1) {
            setPage((p) => p - 1);
          } else {
            const trigger = editTrigger.current;
            if (
              trigger &&
              trigger.button === document.activeElement &&
              !r.items.some((card) => card.id === trigger.cardId)
            ) {
              searchInput.current?.focus();
            }
            setResult(r);
          }
        }
      })
      .catch((e) => {
        if (current) setError(e);
      })
      .finally(() => {
        if (current) setBusy(false);
      });
    return () => {
      current = false;
    };
  }, [api, deckId, query, page, pageSize, revision, reload]);
  return (
    <>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQuery(input);
          setReload((n) => n + 1);
        }}
      >
        <label>
          البحث في البطاقات
          <input
            ref={searchInput}
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            dir="auto"
          />
        </label>
        <button type="submit">بحث</button>
      </form>
      <FormErrors error={error} focus={false} />
      {error && <button onClick={() => setReload((n) => n + 1)}>تحديث البطاقات</button>}
      <StatusRegion
        message={
          busy
            ? 'جارٍ تحميل البطاقات…'
            : result
              ? `${number(result.total)} بطاقة في النتائج، الصفحة ${number(page)}.`
              : ''
        }
      />
      <StatusRegion message={editedCardListed ? '' : editMessage} feedback />
      <div aria-busy={busy}>
        {result?.items.length === 0 ? (
          <p>لا توجد بطاقات مطابقة. أضف بطاقة أو عدّل البحث.</p>
        ) : (
          <ul className="collection-list">
            {result?.items.map((card, i) => {
              const ordinal = number((page - 1) * pageSize + i + 1);
              const primary = card.forms[0];
              return (
                <li className="collection" key={card.id}>
                  <p className="study-text" dir="auto" lang={primary.language ?? undefined}>
                    {primary.front}
                  </p>
                  <p className="muted">
                    {managed ? '' : `${questionTypeLabel[primary.questionType]}، `}
                    {phases[card.phase]}، {number(card.forms.length)} صيغة. الموعد:{' '}
                    {dateTime(card.dueAt, timezone)}
                  </p>
                  <details>
                    <summary>عرض إجابات وصيغ البطاقة {ordinal}</summary>
                    {card.forms.map((f, index) => (
                      <div className="card-form-preview" key={f.id}>
                        <h3>الصيغة {number(index + 1)}</h3>
                        {index > 0 && (
                          <p className="study-text" dir="auto" lang={f.language ?? undefined}>
                            {f.front}
                          </p>
                        )}
                        {!managed && <p>{questionTypeLabel[f.questionType]}</p>}
                        {f.back && (
                          <p className="study-text" dir="auto" lang={f.language ?? undefined}>
                            {f.back}
                          </p>
                        )}
                        {f.multipleChoice && (
                          <ol>
                            {f.multipleChoice.choices.map((choice) => (
                              <li key={choice.id}>
                                <bdi lang={f.language ?? undefined}>{choice.text}</bdi>{' '}
                                {f.multipleChoice?.correctChoiceIds.includes(choice.id) && (
                                  <span>إجابة صحيحة</span>
                                )}
                              </li>
                            ))}
                          </ol>
                        )}
                        {f.notes && (
                          <p className="study-text muted" dir="auto" lang={f.language ?? undefined}>
                            {f.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </details>
                  <div className="actions">
                    {!managed && (
                      <button
                        disabled={editingDisabled}
                        aria-disabled={busy || editingDisabled}
                        aria-label={`تعديل البطاقة ${ordinal}`}
                        onClick={(event) => {
                          if (busy || editingDisabled) return;
                          editTrigger.current = { cardId: card.id, button: event.currentTarget };
                          onEdit(card);
                        }}
                      >
                        تعديل
                      </button>
                    )}
                    <button
                      className="danger"
                      aria-label={`حذف البطاقة ${ordinal}`}
                      disabled={busy || editingDisabled}
                      onClick={() => onDelete(card)}
                    >
                      حذف
                    </button>
                    {editFeedback?.cardId === card.id && (
                      <StatusRegion message={editMessage} feedback />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="actions" aria-label="صفحات البطاقات">
        <button disabled={busy || page <= 1} onClick={() => setPage((p) => p - 1)}>
          الصفحة السابقة
        </button>
        <button
          disabled={busy || !result || page * pageSize >= result.total}
          onClick={() => setPage((p) => p + 1)}
        >
          الصفحة التالية
        </button>
      </div>
    </>
  );
}
