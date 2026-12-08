export function StatusRegion({
  message,
  feedback = false,
}: {
  message: string;
  feedback?: boolean;
}) {
  return (
    <p
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={feedback ? 'status action-status' : 'status'}
    >
      {message}
    </p>
  );
}
