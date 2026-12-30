type ErrorStateProps = { message: string; onRetry: () => void }

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div className="panel actions">
      <span role="alert" className="error">{message}</span>
      <button type="button" className="secondary" onClick={onRetry}>다시 시도</button>
    </div>
  )
}
