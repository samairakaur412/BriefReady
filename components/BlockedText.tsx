/** The browser refused to copy, so the text is shown to copy by hand. */
export function BlockedText({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="blocked" role="alert">
      <label htmlFor="blocked-text">Your browser blocked copying. Copy the text from here instead.</label>
      <textarea id="blocked-text" readOnly autoFocus rows={6} value={text} onFocus={(event) => event.target.select()} />
      <button type="button" className="link" onClick={onClose}>Close</button>
    </div>
  );
}
