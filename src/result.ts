export function jsonToolResult(value: unknown) {
  const json = JSON.stringify(value, null, 2);
  return {
    content: [{ type: 'text' as const, text: json }],
    structuredContent: { result: value }
  };
}
