import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Api, NativeApi } from '../../shared/api';
import type { ImportPreview as Preview } from '../../shared/generated/ImportPreview';
import type { CommitImportInput } from '../../shared/generated/CommitImportInput';
import type { ImportReport } from '../../shared/generated/ImportReport';
import { Dialog } from '../../components/Dialog';
import { FormErrors } from '../../components/FormErrors';
import { ImportPreview } from './ImportPreview';
export function ImportDialog({
  pickOnOpen = false,
  deckId,
  api,
  native,
  onComplete,
  onCancel,
}: {
  pickOnOpen?: boolean;
  deckId: string;
  api: Api;
  native: NativeApi;
  onComplete: (report: ImportReport) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState('');
  const [filename, setFilename] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(pickOnOpen);
  const started = useRef(false);
  const [error, setError] = useState<unknown>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (preview) title.current?.focus();
  }, [preview]);
  const initialPick = useEffectEvent(() => void pick(true));
  useEffect(() => {
    if (pickOnOpen && !started.current) {
      started.current = true;
      initialPick();
    }
  }, [pickOnOpen]);
  async function pick(closeOnCancel = false) {
    setBusy(true);
    setError(null);
    try {
      const picked = await native.pickImportFile();
      if (picked) {
        setText(picked.text);
        setFilename(picked.name);
        await inspect(picked.text);
      } else if (closeOnCancel) onCancel();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  async function inspect(source = text, allowAutomatic = true) {
    setBusy(true);
    setError(null);
    try {
      const batch = await api.call('previewImport', { deckId, text: source });
      const counts = batch.counts;
      if (
        allowAutomatic &&
        batch.cards.length > 0 &&
        counts.validCards === batch.cards.length &&
        !counts.invalidCards &&
        !counts.duplicateCards &&
        !counts.invalidForms &&
        !counts.duplicateForms &&
        !counts.warnings &&
        !batch.warnings.length &&
        batch.cards.every(
          (card) =>
            card.valid &&
            !card.issues.length &&
            [card.primary, ...card.variants].every(
              (form) =>
                form.valid && !form.duplicate && !form.issues.length && !form.warnings.length,
            ),
        )
      ) {
        await commit(
          {
            previewId: batch.previewId,
            libraryRevision: batch.libraryRevision,
            selectedCardKeys: batch.cards.map((card) => card.key),
            excludedFormKeys: [],
          },
          batch,
        );
      } else setPreview(batch);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  async function commit(input: CommitImportInput, attempted?: Preview) {
    setBusy(true);
    setError(null);
    try {
      onComplete(await api.call('commitImport', input));
    } catch (e) {
      if (attempted) setPreview(attempted);
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="استيراد بطاقات JSON"
      onDismiss={() => {
        if (!busy) onCancel();
      }}
    >
      <FormErrors error={error} />
      {preview ? (
        <>
          <h3 ref={title} tabIndex={-1}>
            معاينة البطاقات
          </h3>
          <ImportPreview
            key={preview.previewId}
            preview={preview}
            busy={busy}
            onCommit={(input) => void commit(input)}
            onBack={() => {
              setPreview(null);
              setError(null);
            }}
            onCancel={onCancel}
          />
          {error && (
            <button disabled={busy} onClick={() => void inspect(text, false)}>
              تحديث المعاينة وإعادة تحديد البطاقات
            </button>
          )}
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void inspect();
          }}
        >
          <p>
            اختر ملفًا أو الصق مصفوفة JSON بحد أقصى ٥٠ ميبيبايت. تُستورد البطاقات مباشرة إذا لم توجد
            مشكلات.
          </p>
          <button type="button" disabled={busy} onClick={() => void pick()}>
            اختيار ملف JSON
          </button>
          {filename && (
            <p>
              الملف: <bdi>{filename}</bdi>
            </p>
          )}
          <label>
            محتوى JSON
            <textarea
              className="json-input"
              data-autofocus
              disabled={busy}
              value={text}
              onChange={(e) => setText(e.target.value)}
              dir="ltr"
              spellCheck={false}
            />
          </label>
          <div className="actions">
            <button className="primary" disabled={busy || !text.trim()} type="submit">
              {busy ? 'جارٍ الاستيراد…' : 'استيراد'}
            </button>
            <button type="button" disabled={busy} onClick={onCancel}>
              إلغاء
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
