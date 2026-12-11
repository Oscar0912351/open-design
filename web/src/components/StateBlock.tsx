interface StateBlockProps {
  kind: 'loading' | 'error' | 'empty';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export default function StateBlock({ kind, message, actionLabel, onAction }: StateBlockProps) {
  return (
    <div className={`state-block${kind === 'error' ? ' error' : ''}`} role={kind === 'error' ? 'alert' : 'status'}>
      <span>{message}</span>
      {actionLabel && onAction ? (
        <button type="button" className="button outline small" onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
