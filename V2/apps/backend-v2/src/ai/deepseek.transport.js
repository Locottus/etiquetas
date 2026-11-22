'use strict';

const { AiError } = require('./errors');

function createDeepSeekTransport({ fetcher = fetch } = {}) {
  async function complete({ apiKey, model, timeoutMs, maxTokens, messages, tools, onDelta, signal }) {
    let response;
    try {
      response = await fetcher('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model, messages, tools, tool_choice: tools?.length ? 'auto' : 'none',
          stream: true, stream_options: { include_usage: true }, max_tokens: maxTokens, thinking: { type: 'disabled' } }),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError') throw new AiError(504, 'AI_PROVIDER_TIMEOUT');
      throw new AiError(503, 'AI_PROVIDER_UNAVAILABLE');
    }
    if (!response.ok || !response.body) throw new AiError(502, 'AI_PROVIDER_ERROR');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    let bytes = 0;
    let content = '';
    let usage = null;
    let requestId = null;
    let finishReason = null;
    let doneMarker = false;
    const calls = new Map();
    const processLine = (line) => {
      if (!line.startsWith('data:')) return;
      const data = line.slice(5).trim();
      if (data === '[DONE]') { doneMarker = true; return; }
      if (!data) return;
      let chunk;
      try { chunk = JSON.parse(data); } catch { throw new AiError(502, 'AI_PROVIDER_INVALID_RESPONSE'); }
      if (typeof chunk.id === 'string') requestId = chunk.id.slice(0, 255);
      if (chunk.usage) usage = chunk.usage;
      const choice = chunk.choices?.[0];
      if (choice?.finish_reason) finishReason = choice.finish_reason;
      const fragment = choice?.delta?.content;
      if (typeof fragment === 'string') {
        content += fragment;
        if (content.length > 100000) throw new AiError(502, 'AI_PROVIDER_RESPONSE_TOO_LARGE');
        onDelta?.(fragment);
      }
      if (choice?.delta?.tool_calls !== undefined) {
        if (!Array.isArray(choice.delta.tool_calls)) throw new AiError(502, 'AI_PROVIDER_INVALID_RESPONSE');
        for (const part of choice.delta.tool_calls) {
          if (!Number.isInteger(part.index) || part.index < 0 || part.index > 2) throw new AiError(502, 'AI_PROVIDER_INVALID_RESPONSE');
          const call = calls.get(part.index) ?? { id: '', type: 'function', function: { name: '', arguments: '' } };
          if (typeof part.id === 'string') call.id += part.id;
          if (typeof part.function?.name === 'string') call.function.name += part.function.name;
          if (typeof part.function?.arguments === 'string') call.function.arguments += part.function.arguments;
          if (call.id.length > 255 || call.function.name.length > 128 || call.function.arguments.length > 4000) throw new AiError(502, 'AI_PROVIDER_INVALID_RESPONSE');
          calls.set(part.index, call);
        }
      }
    };
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 1024 * 1024) throw new AiError(502, 'AI_PROVIDER_RESPONSE_TOO_LARGE');
        pending += decoder.decode(value, { stream: true });
        const lines = pending.split('\n');
        pending = lines.pop();
        for (const line of lines) processLine(line.trimEnd());
      }
      pending += decoder.decode();
      if (pending) processLine(pending.trimEnd());
    } catch (error) {
      if (error instanceof AiError) throw error;
      throw new AiError(error?.name === 'TimeoutError' ? 504 : 502, error?.name === 'TimeoutError' ? 'AI_PROVIDER_TIMEOUT' : 'AI_PROVIDER_ERROR');
    } finally { reader.releaseLock(); }
    if (!doneMarker || !usage || !Number.isSafeInteger(usage.prompt_tokens) || usage.prompt_tokens < 0 ||
      !Number.isSafeInteger(usage.completion_tokens) || usage.completion_tokens < 0 ||
      !Number.isSafeInteger(usage.prompt_cache_hit_tokens) || usage.prompt_cache_hit_tokens < 0 ||
      usage.prompt_cache_hit_tokens > usage.prompt_tokens || !finishReason) throw new AiError(502, 'AI_PROVIDER_USAGE_UNKNOWN');
    const toolCalls = [...calls.values()];
    if (toolCalls.some((call) => !call.id || !call.function.name || !call.function.arguments)) throw new AiError(502, 'AI_PROVIDER_INVALID_RESPONSE');
    if ((finishReason === 'stop' && toolCalls.length) || (finishReason === 'tool_calls' && !toolCalls.length) ||
      !['stop', 'tool_calls'].includes(finishReason)) throw new AiError(502, 'AI_PROVIDER_INCOMPLETE_RESPONSE');
    return { content, toolCalls, usage: { promptTokens: usage.prompt_tokens, cachedPromptTokens: usage.prompt_cache_hit_tokens,
      completionTokens: usage.completion_tokens }, finishReason, requestId };
  }
  return { complete };
}

module.exports = { createDeepSeekTransport };
