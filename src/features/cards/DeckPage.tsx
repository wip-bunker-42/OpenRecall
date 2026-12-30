import { useCallback, useEffect, useState } from 'react';
import type { Api, NativeApi } from '../../shared/api';
import type { Navigate } from '../../app/navigation';
import type { DeckDetail } from '../../shared/generated/DeckDetail';
import type { CardDetail } from '../../shared/generated/CardDetail';
import { CardEditor } from './CardEditor';
import { CardList } from './CardList';
import { ImportDialog } from '../import/ImportDialog';
import { Dialog } from '../../components/Dialog';
import { FormErrors } from '../../components/FormErrors';
import { StatusRegion } from '../../components/StatusRegion';
import { focusHeading } from '../../shared/focus';
import { number } from '../../shared/format';
import { DeckStatistics } from '../statistics/DeckStatistics';
import { SchedulingSettings } from '../settings/SchedulingSettings';
import { useMountedView } from '../../shared/useMountedView';
import { SpellingSettings } from '../spelling/SpellingSettings';
export function DeckPage({
  deckId,
  api,
  native,
  navigate,
  pageSize = 20,
  timezone = 'Africa/Cairo',
}: {
  deckId: string;
  api: Api;
  native: NativeApi;
  navigate: Navigate;
  pageSize?: number;
  timezone?: string;
}) {
  const [deck, setDeck] = useState<DeckDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [editor, setEditor] = useState<{ card: CardDetail | null } | null>(null);
  const [importing, setImporting] = useState<'file' | 'paste' | null>(null);
  const [deleting, setDeleting] = useState<CardDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState('');
  const [editFeedback, setEditFeedback] = useState<{ cardId: string; saved: boolean } | null>(null);
  const [statisticsOpen, setStatisticsOpen] = useState(false);
  const [policyDirty, setPolicyDirty] = useState(false);
  const [sourceBlocked, setSourceBlocked] = useState(false);
  const actionsBlocked = policyDirty || sourceBlocked;
  const mounted = useMountedView();
  const refresh = useCallback(async () => {
    setDeck(await api.call('getDeck', { deckId }));
    setRevision((n) => n + 1);
  }, [api, deckId]);
  useEffect(() => {
    void refresh()
      .then(() => focusHeading())
      .catch(setError);
  }, [refresh]);
  async function start() {
    if (actionsBlocked) return;
    setBusy(true);
    setError(null);
    try {
      const view = await api.call('startSession', { deckId });
      if (!mounted.current) return;
      navigate({ page: 'review', sessionId: view.payload.sessionId, deckId });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!deleting) return;
    setBusy(true);
    setError(null);
    try {
      await api.call('deleteCard', { cardId: deleting.id, expectedRevision: deleting.revision });
      setDeleting(null);
      if (editFeedback?.cardId === deleting.id) setEditFeedback(null);
      await refresh();
      setMessage('حُذفت البطاقة وسجل مراجعاتها.');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  if (!deck)
    return (
      <>
        <h1 tabIndex={-1}>المجموعة</h1>
        <FormErrors error={error} />
        <p role="status">جارٍ تحميل المجموعة…</p>
        <button onClick={() => void refresh().catch(setError)}>إعادة المحاولة</button>
      </>
    );
  return (
    <>
      <button onClick={() => navigate({ page: 'library' })}>العودة إلى المجموعات</button>
      <div className="page-heading">
        <div>
          <h1 tabIndex={-1} dir="auto">
            {deck.name}
          </h1>
          <p className="muted">
            {number(deck.logicalCards)} بطاقة، {number(deck.dueNow)} مستحقة الآن،{' '}
            {number(deck.newCards)} جديدة.
          </p>
        </div>
        <button className="primary" disabled={busy || actionsBlocked} onClick={() => void start()}>
          بدء المراجعة
        </button>
      </div>
      {deck.kind === 'standard' && (
        <div className="actions">
          <button
            disabled={policyDirty}
            onClick={() => {
              setEditFeedback(null);
              setMessage('');
              setEditor({ card: null });
            }}
          >
            إنشاء بطاقة
          </button>
          <button disabled={policyDirty} onClick={() => setImporting('file')}>
            استيراد بطاقات JSON
          </button>
          <button disabled={policyDirty} onClick={() => setImporting('paste')}>
            لصق بطاقات JSON
          </button>
        </div>
      )}
      <StatusRegion message={message} feedback />
      <nav className="section-links" aria-label="أقسام المجموعة">
        <a href="#deck-cards">البطاقات</a>
        {deck.kind === 'spelling' && <a href="#deck-source">مصدر كلمات الكتابة</a>}
        <a href="#deck-scheduling">الجدولة والتحسين</a>
        <a href="#deck-statistics">إحصاءات المجموعة</a>
      </nav>
      {policyDirty && (
        <p>
          احفظ تعديلات الجدولة والتحسين أو تجاهلها قبل تعديل البطاقات أو مصدر الكلمات أو بدء
          المراجعة.
        </p>
      )}
      {sourceBlocked && (
        <p>
          احفظ اختيار المصدر أو تجاهله، وانتظر اكتمال عمليته قبل تعديل الجدولة أو بدء المراجعة أو
          حذف كلمة.
        </p>
      )}
      {!deleting && <FormErrors error={error} />}
      {error && (
        <button
          onClick={() =>
            void refresh()
              .then(() => setError(null))
              .catch(setError)
          }
        >
          تحديث المجموعة
        </button>
      )}
      <section className="page-section" aria-labelledby="deck-cards">
        <h2 id="deck-cards" tabIndex={-1}>
          البطاقات
        </h2>
        <CardList
          deckId={deckId}
          api={api}
          pageSize={pageSize}
          onEdit={(card) => {
            setMessage('');
            setEditFeedback({ cardId: card.id, saved: false });
            setEditor({ card });
          }}
          onDelete={setDeleting}
          revision={revision}
          editFeedback={editFeedback}
          timezone={timezone}
          editingDisabled={actionsBlocked}
          managed={deck.kind === 'spelling'}
        />
      </section>
      {deck.kind === 'spelling' && (
        <section className="page-section" aria-labelledby="deck-source">
          <h2 id="deck-source" tabIndex={-1}>
            مصدر كلمات الكتابة
          </h2>
          <SpellingSettings
            api={api}
            deck={deck}
            onChanged={refresh}
            onBlockedChange={setSourceBlocked}
            disabled={policyDirty}
          />
        </section>
      )}
      <section className="page-section" aria-labelledby="deck-scheduling">
        <h2 id="deck-scheduling" tabIndex={-1}>
          الجدولة والتحسين
        </h2>
        <SchedulingSettings
          deck={deck}
          api={api}
          navigate={navigate}
          onSaved={refresh}
          onDirtyChange={setPolicyDirty}
          disabled={sourceBlocked}
        />
      </section>
      <details
        className="disclosure"
        onToggle={(e) => {
          setStatisticsOpen(e.currentTarget.open);
        }}
      >
        <summary id="deck-statistics">
          <h2>إحصاءات المجموعة</h2>
        </summary>
        <div className="disclosure-body">
          {statisticsOpen && (
            <DeckStatistics
              deckId={deckId}
              api={api}
              timezone={timezone}
              revision={deck.revision}
              deckKind={deck.kind}
            />
          )}
        </div>
      </details>
      {editor && (
        <CardEditor
          card={editor.card}
          deckId={deckId}
          api={api}
          onCancel={() => {
            setEditor(null);
            setEditFeedback(null);
          }}
          onSaved={(saved) => {
            setEditor(null);
            if (editor.card) setEditFeedback({ cardId: saved.id, saved: true });
            else setMessage('حُفظت البطاقة.');
            void refresh().catch(setError);
          }}
        />
      )}
      {importing && (
        <ImportDialog
          pickOnOpen={importing === 'file'}
          deckId={deckId}
          api={api}
          native={native}
          onCancel={() => setImporting(null)}
          onComplete={(report) => {
            setImporting(null);
            setMessage(
              `استُوردت ${number(report.insertedCards)} بطاقة و${number(report.insertedForms)} صيغة. استُبعدت ${number(report.excludedCards)} بطاقة و${number(report.excludedForms)} صيغة.`,
            );
            void refresh().catch(setError);
          }}
        />
      )}
      {deleting && (
        <Dialog
          title="حذف البطاقة"
          onDismiss={() => {
            if (!busy) setDeleting(null);
          }}
        >
          <FormErrors error={error} />
          <p>ستُحذف البطاقة وكل صيغها وسجل مراجعاتها نهائيًا.</p>
          {deck.kind === 'spelling' && (
            <p>
              لن تُجمع هذه الكلمة مجددًا حتى تسمح بها في الكلمات المستبعدة. حذفها يمحو تقدمها، وتبقى
              البطاقة الأصلية كما هي.
            </p>
          )}
          <div className="actions">
            <button data-autofocus disabled={busy} onClick={() => setDeleting(null)}>
              إلغاء
            </button>
            <button className="danger" disabled={busy} onClick={() => void remove()}>
              حذف البطاقة نهائيًا
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
