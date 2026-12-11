import { useState, type FormEvent } from 'react';
import CopyButton from '../CopyButton';
import StateBlock from '../StateBlock';
import { apiJson } from '../../lib/client';
import { useLoad } from '../../lib/hooks';
import type { ApiKeyRow } from '../../lib/types';

interface CreatedKeyResponse {
  id: string;
  name: string;
  prefix: string;
  api_key: string;
}

export default function AccessKeys({ reloadKey }: { reloadKey: number }) {
  const [internalKey, setInternalKey] = useState(0);
  const keys = useLoad(() => apiJson<ApiKeyRow[]>('/api/api-keys'), [reloadKey, internalKey]);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const bump = () => setInternalKey((key) => key + 1);

  const onCreate = async (event: FormEvent) => {
    event.preventDefault();
    setCreateError('');
    setCreating(true);
    try {
      const data = await apiJson<CreatedKeyResponse>('/api/api-keys', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim() })
      });
      setCreatedKey(data.api_key);
      setName('');
      bump();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create the API key.');
    } finally {
      setCreating(false);
    }
  };

  const onRevoke = async (id: string) => {
    setActionError('');
    setRevokingId(id);
    try {
      await apiJson(`/api/api-keys/${id}`, { method: 'DELETE' });
      setConfirmRevokeId(null);
      bump();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not revoke the API key.');
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <section id="access" className="console-section">
      <div className="section-row">
        <div>
          <p className="kicker">Access</p>
          <h2>API keys</h2>
        </div>
      </div>
      <div className="access-grid">
        <article className="panel">
          <h3>Create a key</h3>
          <p>Create one key per agent or environment. The plaintext key is shown only once.</p>
          <form id="create-key-form" className="key-form" onSubmit={onCreate}>
            <div className="field">
              <label htmlFor="key-name">Key name</label>
              <input
                id="key-name"
                maxLength={80}
                placeholder="Devin MCP, Claude Desktop, Cursor…"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                disabled={creating}
              />
            </div>
            <button className="button light" type="submit" disabled={creating || !name.trim()}>
              {creating ? 'Creating…' : 'Create API key'}
            </button>
            {createError ? (
              <div className="form-error" role="alert">
                {createError}
              </div>
            ) : null}
          </form>
          {createdKey ? (
            <div className="created-key">
              <span>New key — copy it now. It will not be shown again.</span>
              <code>{createdKey}</code>
              <div className="created-key-actions">
                <CopyButton text={createdKey} label="Copy key" />
                <button type="button" className="text-button" onClick={() => setCreatedKey(null)}>
                  Done
                </button>
              </div>
            </div>
          ) : null}
        </article>

        <article className="panel wide-panel">
          <div className="panel-heading">
            <span>Your keys</span>
            <button type="button" className="text-button" onClick={bump}>
              Refresh
            </button>
          </div>
          {actionError ? (
            <div className="form-error" role="alert">
              {actionError}
            </div>
          ) : null}
          {keys.status === 'loading' ? (
            <StateBlock kind="loading" message="Loading API keys…" />
          ) : keys.status === 'error' ? (
            <StateBlock kind="error" message="API keys could not be loaded." actionLabel="Retry" onAction={bump} />
          ) : keys.data.length === 0 ? (
            <StateBlock kind="empty" message="No API keys yet. Create one to connect an agent." />
          ) : (
            <div className="table-wrap compact-table">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Prefix</th>
                    <th>Created</th>
                    <th>Last used</th>
                    <th>Status</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {keys.data.map((key) => {
                    const revoked = Boolean(key.revoked_at);
                    const confirming = confirmRevokeId === key.id;
                    return (
                      <tr key={key.id}>
                        <td>{key.name}</td>
                        <td>
                          <code>{key.prefix}…</code>
                        </td>
                        <td className="num">{new Date(key.created_at).toLocaleDateString()}</td>
                        <td className="num">{key.last_used_at ? new Date(key.last_used_at).toLocaleString() : 'Never'}</td>
                        <td>
                          <span className={revoked ? 'status-error' : 'status-ok'}>{revoked ? 'Revoked' : 'Active'}</span>
                        </td>
                        <td>
                          {revoked ? null : confirming ? (
                            <span className="revoke-confirm">
                              <button
                                type="button"
                                className="text-button danger"
                                disabled={revokingId === key.id}
                                onClick={() => void onRevoke(key.id)}
                              >
                                {revokingId === key.id ? 'Revoking…' : 'Confirm revoke'}
                              </button>
                              <button type="button" className="text-button" onClick={() => setConfirmRevokeId(null)}>
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button type="button" className="text-button danger" onClick={() => setConfirmRevokeId(key.id)}>
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </div>
    </section>
  );
}
