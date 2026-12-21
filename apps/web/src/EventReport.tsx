import { useMutation } from '@tanstack/react-query';
import { api, cache } from './api';

export const categories = {
  misleading: 'Misleading listing',
  safety: 'Safety concern',
  spam: 'Spam',
  other: 'Other concern',
};
export function EventReport({ event, revision }: { event: string; revision: number }) {
  const send = useMutation({
    gcTime: 0,
    networkMode: 'always',
    mutationFn: (form: FormData) =>
      api('events/' + event + '/reports', {
        category: form.get('category'),
        details: form.get('details'),
        revision,
      }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['admin'] }),
  });
  return (
    <details className="reportForm">
      <summary>Report event</summary>
      {send.isSuccess ? (
        <p role="status">Report submitted for administrator review.</p>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate(new FormData(e.currentTarget));
          }}
        >
          <label>
            Report category
            <select name="category" required defaultValue="">
              <option value="" disabled>
                Select a category
              </option>
              {Object.entries(categories).map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            Report details
            <textarea name="details" required maxLength={500} rows={3} />
          </label>
          <p>
            Describe the problem without personal information, passwords or ticket codes. One report
            per event version.
          </p>
          <button className="secondary" disabled={send.isPending}>
            Submit report
          </button>
          {send.error && <p role="alert">{send.error.message}</p>}
        </form>
      )}
    </details>
  );
}
