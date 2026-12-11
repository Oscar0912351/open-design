import CopyButton from '../CopyButton';

const MCP_ENDPOINT = 'https://design.ossidev.dk/mcp';
const MCP_TOOLS = [
  'search_references',
  'get_design_brief',
  'recommend_palette',
  'recommend_motion',
  'get_patterns',
  'ingest_reference',
  'approve_reference'
];

export default function Setup() {
  return (
    <section id="setup" className="console-section">
      <div className="section-row">
        <div>
          <p className="kicker">Setup</p>
          <h2>Connect an agent</h2>
        </div>
      </div>
      <div className="setup-grid">
        <article className="panel">
          <h3>Streamable HTTP MCP</h3>
          <p>Use the authenticated endpoint directly in any MCP-capable client.</p>
          <div className="copy-line">
            <code>{MCP_ENDPOINT}</code>
            <CopyButton text={MCP_ENDPOINT} label="Copy" className="text-button" />
          </div>
        </article>
        <article className="panel">
          <h3>Client configuration</h3>
          <pre className="setup-code">
            <code>
              {`{
  "mcpServers": {
    "open-design": {
      "url": "https://design.ossidev.dk/mcp",
      "headers": {
        "Authorization": "Bearer <key>"
      }
    }
  }
}`}
            </code>
          </pre>
        </article>
        <article className="panel wide-panel">
          <h3>Available MCP tools</h3>
          <div className="tool-list">
            {MCP_TOOLS.map((tool) => (
              <span key={tool}>{tool}</span>
            ))}
          </div>
        </article>
      </div>
    </section>
  );
}
