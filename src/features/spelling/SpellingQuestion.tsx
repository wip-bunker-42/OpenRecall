import { useId, useLayoutEffect, useRef } from 'react';
import type { Api } from '../../shared/api';
import type { ReviewFrame } from '../../shared/generated/ReviewFrame';
import type { Rating } from '../../shared/generated/Rating';
import { RatingButtons } from '../review/RatingButtons';
import { SourceContexts } from './SourceContexts';
export function SpellingQuestion({
  api,
  frame,
  onRate,
  disabled,
}: {
  api: Api;
  frame: ReviewFrame;
  onRate: (rating: Rating) => void;
  disabled: boolean;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    input.current?.setSelectionRange(0, frame.form.front.length);
    input.current?.focus();
  }, [frame.presentationId, frame.form.front]);
  return (
    <div className="study-column">
      <section aria-labelledby={`${id}-word`}>
        <h1 id={`${id}-word`} tabIndex={-1}>
          الكلمة
        </h1>
        <p className="study-text spelling-word" lang="en" dir="ltr">
          {frame.form.front}
        </p>
      </section>
      <label htmlFor={`${id}-practice`}>مساحة الكتابة</label>
      <textarea
        ref={input}
        defaultValue={`${frame.form.front}\n`}
        id={`${id}-practice`}
        lang="en"
        dir="ltr"
        spellCheck={false}
        autoCorrect="off"
        autoComplete="off"
        autoCapitalize="off"
      />
      <RatingButtons frame={frame} onRate={onRate} disabled={disabled || !frame.canRate} />
      <details className="field-help">
        <summary>طريقة التدريب</summary>
        <p>
          الكلمة محددة في السطر الأول. اكتب بدلًا منها أو انتقل للسطر التالي. تختفي الكتابة بمجرد
          مغادرة البطاقة وتعود الكلمة الأصلية عند الرجوع.
        </p>
      </details>
      <SourceContexts api={api} cardId={frame.card.id} />
    </div>
  );
}
