import { useEffect, useRef, useState } from 'react';
import type { Api } from '../../shared/api';
import type { Navigate } from '../../app/navigation';
import type { DeckDetail } from '../../shared/generated/DeckDetail';
import type { ProfileDetail } from '../../shared/generated/ProfileDetail';
import { Field } from '../../components/Field';
import { FormErrors } from '../../components/FormErrors';
import { StatusRegion } from '../../components/StatusRegion';
import { numeric } from '../../shared/forms';
import { focusSubmitter } from '../../shared/focus';
import { AssignmentDialog } from '../profiles/AssignmentDialog';
import { useUnsaved } from '../../app/unsaved';
export function SchedulingSettings({
  deck,
  api,
  onSaved,
  navigate,
  onDirtyChange,
  disabled = false,
}: {
  deck: DeckDetail;
  api: Api;
  onSaved: () => void | Promise<void>;
  navigate: Navigate;
  onDirtyChange?: (value: boolean) => void;
  disabled?: boolean;
}) {
  const [profiles, setProfiles] = useState<ProfileDetail[]>([]);
  const [profileReadError, setProfileReadError] = useState<unknown>(null);
  const [selected, setSelected] = useState(deck.profileId);
  const [confirm, setConfirm] = useState<ProfileDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [assignmentMessage, setAssignmentMessage] = useState('');
  const [hasDraft, setHasDraft] = useState(false);
  const draftBaseline = useRef(deck);
  const policy = hasDraft ? draftBaseline.current : deck;
  const [resetKey, setResetKey] = useState(0);
  const { setDirty } = useUnsaved();
  useEffect(() => {
    onDirtyChange?.(hasDraft);
    return () => onDirtyChange?.(false);
  }, [hasDraft, onDirtyChange]);
  useEffect(() => {
    let mounted = true;
    void api
      .call('listProfiles', {})
      .then((p) => {
        if (mounted) setProfiles(p);
      })
      .catch((e) => {
        if (mounted) setProfileReadError(e);
      });
    return () => {
      mounted = false;
      setDirty(false);
    };
  }, [api, setDirty]);
  async function save(data: FormData) {
    if (disabled || busy) return;
    setError(null);
    setMessage('');
    try {
      const value = numeric(data, 'desiredRetention', 70, 99, false, true);
      const input = {
        deckId: deck.id,
        desiredRetention: value === null ? null : value / 100,
        minIntervalSeconds: numeric(data, 'minIntervalSeconds', 10, 3600, true, true),
        maxIntervalDays: numeric(data, 'maxIntervalDays', 1, 36500, true, true),
        expectedRevision: policy.revision,
      };
      setBusy(true);
      setMessage('جارٍ حفظ إعدادات المجموعة…');
      await api.call('saveDeckPolicy', input);
      setDirty(false);
      setMessage('حُفظت إعدادات المجموعة.');
      await Promise.resolve().then(onSaved).catch(setError);
      setHasDraft(false);
    } catch (e) {
      setMessage('');
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  async function assign() {
    if (disabled || busy) return;
    setBusy(true);
    setError(null);
    setAssignmentMessage('');
    try {
      setConfirm(await api.call('getProfile', { profileId: selected }));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form
        noValidate
        onInput={() => {
          if (disabled || busy) return;
          if (!hasDraft) draftBaseline.current = deck;
          setMessage('');
          setDirty(true);
          setHasDraft(true);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          focusSubmitter(e.nativeEvent);
          void save(new FormData(e.currentTarget));
        }}
      >
        <fieldset key={`${policy.revision}-${resetKey}`} disabled={busy || disabled}>
          <legend>حدود هذه المجموعة</legend>
          <p>
            اترك الحقول فارغة لاستخدام الإعدادات العامة. لا تغيّر هذه الحقول أوزان نموذج التحسين
            المشترك.
          </p>
          <Field
            name="desiredRetention"
            label="الاحتفاظ لهذه المجموعة (٪)"
            type="number"
            min={70}
            max={99}
            step="any"
            defaultValue={policy.desiredRetention === null ? '' : policy.desiredRetention * 100}
            error={error}
          />
          <Field
            name="minIntervalSeconds"
            label="أقل فاصل لهذه المجموعة (ثانية)"
            type="number"
            min={10}
            max={3600}
            step={1}
            defaultValue={policy.minIntervalSeconds ?? ''}
            error={error}
          />
          <Field
            name="maxIntervalDays"
            label="أقصى فاصل لهذه المجموعة (يوم)"
            type="number"
            min={1}
            max={36500}
            step={1}
            defaultValue={policy.maxIntervalDays ?? ''}
            error={error}
          />
        </fieldset>
        <FormErrors error={error} />
        <div className="actions">
          <button
            className="primary"
            type="submit"
            disabled={disabled}
            aria-disabled={busy || disabled}
          >
            حفظ إعدادات المجموعة
          </button>
          <StatusRegion message={message} feedback />
          {hasDraft && (
            <button
              type="button"
              disabled={busy || disabled}
              onClick={() => {
                setResetKey((n) => n + 1);
                setDirty(false);
                setHasDraft(false);
                setError(null);
                setMessage('');
              }}
            >
              تجاهل تعديلات المجموعة
            </button>
          )}
        </div>
      </form>
      <h3>نموذج التحسين المرتبط</h3>
      <FormErrors error={profileReadError} focus={false} />
      {!profileReadError && (
        <p>{profiles.find((p) => p.id === deck.profileId)?.name ?? 'جارٍ تحميل النموذج…'}</p>
      )}
      <label>
        نموذج التحسين
        <select
          disabled={busy || disabled || hasDraft}
          value={selected}
          onChange={(e) => {
            setSelected(e.target.value);
            setAssignmentMessage('');
          }}
        >
          {profiles.map((p) => (
            <option value={p.id} key={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <div className="actions">
        <button
          disabled={busy || disabled || hasDraft || selected === deck.profileId}
          onClick={() => void assign()}
        >
          تغيير نموذج المجموعة
        </button>
        <button onClick={() => navigate({ page: 'profiles' })}>إدارة نماذج التحسين</button>
        <StatusRegion message={assignmentMessage} feedback />
      </div>
      {confirm && (
        <AssignmentDialog
          deck={deck}
          profile={confirm}
          api={api}
          onCancel={() => setConfirm(null)}
          onSaved={async () => {
            setConfirm(null);
            setAssignmentMessage('رُبطت المجموعة بالنموذج.');
            await Promise.resolve().then(onSaved).catch(setError);
          }}
        />
      )}
    </>
  );
}
