/** Marks for form labels: a red * after required fields, the word "Optional" after optional ones. */

export function Req() {
  return (
    <>
      <span className="req-mark" aria-hidden="true">*</span>
      <span className="sr-only"> (required)</span>
    </>
  );
}

export function Opt() {
  return <span className="opt-mark">Optional</span>;
}
