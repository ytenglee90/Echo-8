/** Shared cloud transport bound: header hints never replace actual byte accounting. */
export async function readJsonBody(request, maxBytes) {
  const fail = (status, message) => Object.assign(new Error(message), { status });
  if (Number(request.headers.get('content-length') || 0) > maxBytes) throw fail(413, '请求过大');
  const reader = request.body?.getReader();
  if (!reader) throw fail(400, 'JSON 请求无效');
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > maxBytes) throw fail(413, '请求过大');
      text += decoder.decode(part.value, { stream: true });
    }
    text += decoder.decode();
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  let value;
  try { value = JSON.parse(text); } catch { throw fail(400, 'JSON 请求无效'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail(400, '请求结构无效');
  return value;
}
