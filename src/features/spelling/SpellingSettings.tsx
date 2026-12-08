import { useCallback, useEffect, useRef, useState } from 'react';
import type { Api } from '../../shared/api';
import type { DeckDetail } from '../../shared/generated/DeckDetail';
import type { SpellingConfig } from '../../shared/generated/SpellingConfig';
import { FormErrors } from '../../components/FormErrors';
import { StatusRegion } from '../../components/StatusRegion';
import { useUnsaved } from '../../app/unsaved';
import { useMountedView } from '../../shared/useMountedView';
import { number } from '../../shared/format';
import { ExcludedWords } from './ExcludedWords';

export function SpellingSettings({
  api,
  deck,
  onChanged,
  onBlockedChange,
  disabled = false,
}: {
  api: Api;
  deck: DeckDetail;
  onChanged: () => Promise<void>;
  onBlockedChange?: (value: boolean) => void;
  disabled?: boolean;
}) {
  const [config, setConfig] = useState<SpellingConfig | null>(null);
  const [sources, setSources] = useState<DeckDetail[]>([]);
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState(false);
  const [excludedOpen, setExcludedOpen] = useState(false);
  const [excludedBusy, setExcludedBusy] = useState(false);
  const dirty = useRef(false);
  const readVersion = useRef(0);
  const mounted = useMountedView();
  const { setDirty } = useUnsaved();
  const load = useCallback(async () => {
    const version = ++readVersion.current;
    try {
      const [next, decks] = await Promise.all([
        api.call('getSpellingConfig', { deckId: deck.id }),
        api.call('listDecks', {}),
      ]);
      if (!mounted.current || version !== readVersion.current) return;
      setSources(decks.filter((d) => d.kind === 'standard'));
      if (!dirty.current) {
        setConfig(next);
        setSource(next.sourceDeckId ?? '');
      }
    } catch (e) {
      if (mounted.current && version === readVersion.current) throw e;
    }
  }, [api, deck.id, mounted]);
  useEffect(() => {
    void load().catch((e) => {
      if (mounted.current) setError(e);
    });
  }, [load, deck.dataRevision, mounted]);
  useEffect(() => () => setDirty(false), [setDirty]);
  useEffect(() => {
    onBlockedChange?.(draft || busy || excludedBusy);
  }, [draft, busy, excludedBusy, onBlockedChange]);
  useEffect(() => () => onBlockedChange?.(false), [onBlockedChange]);
  const actionBusy = busy || excludedBusy || disabled;
  async function changed() {
    await onChanged();
    await load();
  }
  async function save(rescan: boolean) {
    if (!config || actionBusy) return;
    if (rescan ? draft || !config.sourceDeckId : !draft || !source) return;
    setBusy(true);
    setError(null);
    setMessage('');
    ++readVersion.current;
    try {
      const input = { deckId: deck.id, expectedRevision: config.revision };
      const result = rescan
        ? await api.call('rescanSpellingSource', input)
        : await api.call('setSpellingSource', { ...input, sourceDeckId: source });
      if (!mounted.current) return;
      ++readVersion.current;
      dirty.current = false;
      setDraft(false);
      setDirty(false);
      setConfig(result.config);
      setSource(result.config.sourceDeckId ?? '');
      const action = rescan ? 'اكتمل فحص المصدر.' : 'حُفظ مصدر الكلمات.';
      setMessage(`${action} أُضيفت ${number(result.addedWords)} كلمة.`);
      await changed();
    } catch (e) {
      if (mounted.current) setError(e);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <>
      <FormErrors error={error} focus={Boolean(config)} />
      {Boolean(error) && !config && (
        <button
          disabled={busy}
          onClick={() => {
            setError(null);
            void load().catch(setError);
          }}
        >
          تحديث إعدادات المصدر
        </button>
      )}
      {config ? (
        <>
          {config.sourceDeckId ? (
            <p>
              المصدر الحالي: <bdi>{config.sourceDeckName}</bdi>.
            </p>
          ) : (
            <p>
              حُذفت المجموعة المصدر «{config.sourceDeckName}». كلمات الكتابة وتقدمها وآخر سياقاتها
              محفوظة. اختر مصدرًا جديدًا لاستقبال كلمات جديدة.
            </p>
          )}
          <p>
            تُجمع الكلمات تلقائيًا دون تكرار. تغيير المصدر أو حذفه لا يحذف الكلمات السابقة أو يعيد
            تقدمها. حذف كلمة من هذه المجموعة يستبعدها حتى تسمح بجمعها مجددًا.
          </p>
          <details>
            <summary>كيف تُجمع الكلمات؟</summary>
            <p>
              تُجمع الكلمات والمصطلحات المكتوبة بحروف لاتينية، بما فيها الأسماء والكلمات غير
              المعروفة. قد تظهر كلمات من لغات أخرى تستخدم هذه الحروف؛ احذف ما لا تريد التدرب عليه
              لاستبعاده. تُتجاهل الروابط والبريد الإلكتروني والأرقام وحدها، وتظل الكلمات ذات
              التصريفات المختلفة بطاقات مستقلة.
            </p>
          </details>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save(false);
            }}
          >
            <label>
              المجموعة المصدر
              <select
                value={source}
                disabled={actionBusy}
                onChange={(e) => {
                  setSource(e.target.value);
                  setMessage('');
                  dirty.current = true;
                  setDraft(true);
                  setDirty(true);
                }}
              >
                <option value="">اختر مجموعة</option>
                {sources.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="actions">
              <button
                type="submit"
                disabled={disabled || excludedBusy || !source}
                aria-disabled={actionBusy || !source || !draft}
              >
                حفظ المصدر
              </button>
              <button
                type="button"
                disabled={disabled || excludedBusy || draft || !config.sourceDeckId}
                aria-disabled={busy}
                onClick={() => void save(true)}
              >
                فحص المصدر مجددًا
              </button>
              {(draft || Boolean(error)) && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => {
                    dirty.current = false;
                    setDraft(false);
                    setDirty(false);
                    setError(null);
                    void load().catch(setError);
                  }}
                >
                  تجاهل الاختيار وتحديث المصدر
                </button>
              )}
            </div>
            <StatusRegion
              message={busy && !message ? 'جارٍ تحديث مصدر الكلمات…' : message}
              feedback
            />
          </form>
          <details
            className="disclosure"
            onToggle={(e) => {
              if (e.currentTarget.open) setExcludedOpen(true);
            }}
          >
            <summary>
              <h3>الكلمات المستبعدة</h3>
            </summary>
            <div className="disclosure-body">
              {excludedOpen && (
                <ExcludedWords
                  api={api}
                  config={config}
                  onChanged={changed}
                  disabled={draft || busy || disabled}
                  onBusyChange={setExcludedBusy}
                />
              )}
            </div>
          </details>
        </>
      ) : (
        <p role="status">جارٍ تحميل إعدادات المصدر…</p>
      )}
    </>
  );
}
