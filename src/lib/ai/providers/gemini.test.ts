import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateGemini } from './gemini';
import { generateReply } from '../generate';
import { AiError, type AiConfig } from '../types';

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

function mockJsonResponse(body: unknown, status = 200) {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

describe('Google Gemini provider', () => {
  it('calls generateContent with key in header (never query string) and normalizes usage', async () => {
    const fetchSpy = mockJsonResponse({
      candidates: [
        { content: { parts: [{ text: 'Hello from Gemini!' }] } },
      ],
      usageMetadata: {
        promptTokenCount: 24,
        candidatesTokenCount: 6,
        totalTokenCount: 30,
      },
    });
    global.fetch = fetchSpy;

    const result = await generateGemini({
      apiKey: 'AIza-secret-test-key',
      model: 'gemini-2.5-flash',
      systemPrompt: 'Be concise.',
      messages: [
        { role: 'assistant', content: 'Leading greeting should be trimmed' },
        { role: 'user', content: 'Hi' },
        { role: 'user', content: 'What are your hours?' },
      ],
      timeoutMs: 5000,
    });

    expect(result.text).toBe('Hello from Gemini!');
    expect(result.usage).toEqual({
      promptTokens: 24,
      completionTokens: 6,
      totalTokens: 30,
    });

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(url).not.toContain('AIza-secret-test-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'AIza-secret-test-key',
    );

    const parsedBody = JSON.parse(String(init.body));
    expect(parsedBody.contents).toEqual([
      { role: 'user', parts: [{ text: 'Hi\n\nWhat are your hours?' }] },
    ]);
    expect(parsedBody.system_instruction).toEqual({
      parts: [{ text: 'Be concise.' }],
    });
  });

  it('maps Gemini 400 API_KEY_INVALID to invalid_key (401)', async () => {
    global.fetch = mockJsonResponse(
      {
        error: {
          code: 400,
          message: 'API key not valid. Please pass a valid API key.',
          details: [{ reason: 'API_KEY_INVALID' }],
        },
      },
      400,
    );

    await expect(
      generateGemini({
        apiKey: 'bad-key',
        model: 'gemini-2.5-flash',
        systemPrompt: 'sys',
        messages: [{ role: 'user', content: 'hi' }],
        timeoutMs: 5000,
      }),
    ).rejects.toMatchObject({
      code: 'invalid_key',
      status: 401,
    });
  });

  it('maps 429 to rate_limited', async () => {
    global.fetch = mockJsonResponse(
      { error: { code: 429, message: 'Quota exceeded' } },
      429,
    );

    await expect(
      generateGemini({
        apiKey: 'key',
        model: 'gemini-2.5-flash',
        systemPrompt: 'sys',
        messages: [{ role: 'user', content: 'hi' }],
        timeoutMs: 5000,
      }),
    ).rejects.toMatchObject({
      code: 'rate_limited',
      status: 502,
    });
  });

  it('maps TimeoutError to timeout (504)', async () => {
    global.fetch = vi
      .fn()
      .mockRejectedValue(new DOMException('timed out', 'TimeoutError'));

    await expect(
      generateGemini({
        apiKey: 'key',
        model: 'gemini-2.5-flash',
        systemPrompt: 'sys',
        messages: [{ role: 'user', content: 'hi' }],
        timeoutMs: 100,
      }),
    ).rejects.toMatchObject({
      code: 'timeout',
      status: 504,
    });
  });

  it('throws empty_response when Gemini blocks content', async () => {
    global.fetch = mockJsonResponse({
      promptFeedback: { blockReason: 'SAFETY' },
    });

    let caught: unknown;
    try {
      await generateGemini({
        apiKey: 'key',
        model: 'gemini-2.5-flash',
        systemPrompt: 'sys',
        messages: [{ role: 'user', content: 'hi' }],
        timeoutMs: 5000,
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(AiError);
    expect((caught as AiError).code).toBe('empty_response');
  });

  it('dispatches through generateReply and parses [[HANDOFF]] sentinel', async () => {
    global.fetch = mockJsonResponse({
      candidates: [
        { content: { parts: [{ text: 'Connecting you now [[HANDOFF]]' }] } },
      ],
    });

    const config: AiConfig = {
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      baseUrl: null,
      apiKey: 'AIza-test',
      systemPrompt: null,
      isActive: true,
      autoReplyEnabled: true,
      autoReplyMaxPerConversation: 3,
      handoffAgentId: null,
      embeddingsApiKey: null,
    };

    const res = await generateReply({
      config,
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: 'I want a human' }],
    });

    expect(res.handoff).toBe(true);
    expect(res.text).toBe('Connecting you now');
  });
});
