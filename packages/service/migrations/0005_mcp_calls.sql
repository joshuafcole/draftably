-- Every MCP tool call: what the agent sent and what it got back, so a session can be read again.
-- `args` is the call's arguments as JSON, in full. `result` is the reply as JSON, with image data
-- replaced by its size and each text cut at 20,000 characters. `client` is the User-Agent.
CREATE TABLE mcp_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  account_id TEXT NOT NULL,
  client TEXT,
  tool TEXT NOT NULL,
  args TEXT NOT NULL,
  result TEXT NOT NULL,
  is_error INTEGER NOT NULL,
  ms INTEGER NOT NULL
);
CREATE INDEX mcp_calls_at ON mcp_calls (at);
