import { useState } from 'react';
import type { Api, NativeApi } from '../../shared/api';
import { ImportDialog } from '../import/ImportDialog';
import type { DeckDetail } from '../../shared/generated/DeckDetail';
import type { Bootstrap } from '../../shared/generated/Bootstrap';
import type { Navigate } from '../../app/navigation';
import { Dialog } from '../../components/Dialog';
import { FormErrors } from '../../components/FormErrors';
import { StatusRegion } from '../../components/StatusRegion';
import { number } from '../../shared/format';
import { useMountedView } from '../../shared/useMountedView';
import { SpellingSetup } from '../spelling/SpellingSetup';
import { LibraryStatistics } from '../statistics/LibraryStatistics';
type Editing = { action: 'create' } | { action: 'rename' | 'delete'; deck: DeckDetail };
export function LibraryPage({
  native,
  bootstrap,
  api,
  navigate,
  refresh,
}: {
  native: NativeApi;
  bootstrap: Bootstrap;
  api: Api;
  navigate: Navigate;
  refresh: () => Promise<void>;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [importing, setImporting] = useState<DeckDetail | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [copying, setCopying] = useState(false);
  async function copyStatistics() {
    if (copying) return;
    setCopying(true);
    setMessage('جارٍ نسخ الإحصائيات…');
    try {
      await native.copyStatistics();
      if (mounted.current) setMessage('نُسخت الإحصائيات إلى الحافظة.');
    } catch {
      if (mounted.current) setMessage('تعذر نسخ الإحصائيات إلى الحافظة. حاول مرة أخرى.');
    } finally {
      if (mounted.current) setCopying(false);
    }
  }
  const [spellingSetup, setSpellingSetup] = useState(false);
  const [statisticsOpen, setStatisticsOpen] = useState(false);
  const spelling = bootstrap.decks.find((d) => d.kind === 'spelling');
  const sources = bootstrap.decks.filter((d) => d.kind === 'standard');
  const mounted = useMountedView();
  function edit(value: Editing) {
    setError(null);
    setName(value.action === 'create' ? '' : value.deck.name);
    setEditing(value);
  }
  async function save() {
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      if (editing.action === 'create') await api.call('createDeck', { name, profileId: null });
      else if (editing.action === 'rename')
        await api.call('renameDeck', {
          deckId: editing.deck.id,
          name,
          expectedRevision: editing.deck.revision,
        });
      else
        await api.call('deleteDeck', {
          deckId: editing.deck.id,
          expectedRevision: editing.deck.revision,
        });
      await refresh();
      setMessage(
        editing.action === 'delete'
          ? 'حُذفت المجموعة.'
          : editing.action === 'create'
            ? 'أُنشئت المجموعة.'
            : 'حُفظ الاسم.',
      );
      setEditing(null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  async function review(deckId: string) {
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
  return (
    <>
      <div className="page-heading">
        <div>
          <h1 tabIndex={-1}>مجموعاتي</h1>
          <p className="muted">مساحة للمذاكرة، على إيقاعك.</p>
        </div>
        <button className="primary" disabled={busy} onClick={() => edit({ action: 'create' })}>
          إنشاء مجموعة
        </button>
      </div>
      <div className="actions">
        <button aria-disabled={copying} disabled={busy} onClick={() => void copyStatistics()}>
          نسخ الإحصائيات
        </button>
        {spelling ? (
          <button onClick={() => navigate({ page: 'deck', deckId: spelling.id })}>
            فتح مجموعة التدرب على الكتابة
          </button>
        ) : (
          <button disabled={busy || !sources.length} onClick={() => setSpellingSetup(true)}>
            إنشاء مجموعة التدرب على الكتابة
          </button>
        )}
      </div>
      {!spelling && !sources.length && (
        <p>أنشئ مجموعة عادية أولًا لتكون مصدر الكلمات الإنجليزية للتدرب على الكتابة.</p>
      )}
      <StatusRegion message={message} />
      <details className="disclosure" onToggle={(e) => setStatisticsOpen(e.currentTarget.open)}>
        <summary>
          <h2>إحصاءات المكتبة</h2>
        </summary>
        <div className="disclosure-body">
          {statisticsOpen && (
            <LibraryStatistics
              api={api}
              revision={bootstrap.libraryRevision}
              timezone={bootstrap.settings.timezone}
            />
          )}
        </div>
      </details>
      {!editing && <FormErrors error={error} />}
      {bootstrap.resumableSessions.length > 0 && (
        <section aria-label="جلسات غير مكتملة">
          <h2>أكمل من حيث توقفت</h2>
          {bootstrap.resumableSessions.map((s) => (
            <button
              key={s.sessionId}
              onClick={() => navigate({ page: 'review', sessionId: s.sessionId, deckId: s.deckId })}
            >
              استكمال مراجعة {bootstrap.decks.find((d) => d.id === s.deckId)?.name}
            </button>
          ))}
        </section>
      )}
      {bootstrap.decks.length === 0 ? (
        <p className="empty">أنشئ مجموعتك الأولى، ثم أضف بطاقاتك أو استورد ملف JSON.</p>
      ) : (
        <ul className="collection-list">
          {bootstrap.decks.map((d) => (
            <li key={d.id} className="collection">
              <h2>
                <button
                  className="collection-title"
                  onClick={() => navigate({ page: 'deck', deckId: d.id })}
                  dir="auto"
                >
                  {d.name}
                </button>
              </h2>
              {d.kind === 'spelling' && (
                <p className="muted">تدرب على الكتابة · كلمات مولّدة من المصدر</p>
              )}
              <p className="muted">
                {number(d.logicalCards)} بطاقة، {number(d.dueNow)} مستحقة الآن، {number(d.newCards)}{' '}
                جديدة
              </p>
              <div className="actions">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => void review(d.id)}
                  aria-label={`بدء المراجعة، ${d.name}`}
                >
                  بدء المراجعة
                </button>
                {d.kind === 'standard' && (
                  <button
                    disabled={busy}
                    aria-label={`استيراد بطاقات إلى ${d.name}`}
                    onClick={() => {
                      setMessage('');
                      setError(null);
                      setImporting(d);
                    }}
                  >
                    استيراد بطاقات
                  </button>
                )}
                <button
                  onClick={() => edit({ action: 'rename', deck: d })}
                  aria-label={`إعادة تسمية ${d.name}`}
                >
                  إعادة تسمية
                </button>
                <button
                  className="danger"
                  onClick={() => edit({ action: 'delete', deck: d })}
                  aria-label={`حذف ${d.name}`}
                >
                  حذف
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {importing && (
        <ImportDialog
          pickOnOpen
          deckId={importing.id}
          api={api}
          native={native}
          onCancel={() => setImporting(null)}
          onComplete={(report) => {
            setImporting(null);
            setMessage(`استُوردت ${number(report.insertedCards)} بطاقة إلى ${importing.name}.`);
            void refresh().catch(setError);
          }}
        />
      )}
      {editing && (
        <Dialog
          title={
            editing.action === 'create'
              ? 'إنشاء مجموعة'
              : editing.action === 'rename'
                ? 'إعادة تسمية المجموعة'
                : 'حذف المجموعة'
          }
          onDismiss={() => {
            if (!busy) setEditing(null);
          }}
        >
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <FormErrors error={error} />
            {editing.action === 'delete' ? (
              <p>
                ستُحذف مجموعة «{editing.deck.name}» وبطاقاتها وسجل مراجعاتها نهائيًا. صدّر نسخة
                احتياطية للاحتفاظ بها.
                {editing.deck.kind === 'spelling' &&
                  ' حذف مجموعة الكتابة يمحو كلماتها وتقدمها واستبعاداتها، وتبقى مجموعات المصدر كما هي.'}
              </p>
            ) : (
              <label>
                اسم المجموعة
                <input
                  data-autofocus
                  required
                  maxLength={256}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  dir="auto"
                />
              </label>
            )}
            <div className="actions">
              <button
                className={editing.action === 'delete' ? 'danger' : 'primary'}
                disabled={busy}
                type="submit"
              >
                {editing.action === 'create'
                  ? 'إنشاء'
                  : editing.action === 'rename'
                    ? 'حفظ الاسم'
                    : 'حذف المجموعة نهائيًا'}
              </button>
              <button type="button" disabled={busy} onClick={() => setEditing(null)}>
                إلغاء
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {spellingSetup && (
        <SpellingSetup
          api={api}
          sources={sources}
          onCancel={() => setSpellingSetup(false)}
          onCreated={async (result) => {
            await refresh();
            if (!mounted.current) return;
            setSpellingSetup(false);
            navigate({ page: 'deck', deckId: result.deck.id });
          }}
        />
      )}
    </>
  );
}
