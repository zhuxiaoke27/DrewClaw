import type { StreamFn } from "@mariozechner/pi-agent-core";
import type { Context, Model } from "@mariozechner/pi-ai";
import { createAssistantMessageEventStream } from "@mariozechner/pi-ai";
import { describe, expect, it } from "vitest";
import { createAnthropicPromptCachingWrapper } from "./anthropic-stream-wrappers.js";

type CapturedCall = {
  payload: Record<string, unknown>;
  options?: Record<string, unknown>;
};

function runWrappedPayload(params: {
  enabled: boolean;
  model: Model<"anthropic-messages"> | Model<"openai-completions">;
  payload: Record<string, unknown>;
  options?: Record<string, unknown>;
}): CapturedCall {
  const captured: CapturedCall = { payload: params.payload, options: undefined };
  const baseStreamFn: StreamFn = (model, _context, options) => {
    captured.options = options as Record<string, unknown> | undefined;
    options?.onPayload?.(params.payload, model);
    return createAssistantMessageEventStream();
  };
  const wrapped = createAnthropicPromptCachingWrapper(baseStreamFn, params.enabled);
  const context: Context = { messages: [] };

  void wrapped(params.model, context, params.options);
  return captured;
}

describe("createAnthropicPromptCachingWrapper", () => {
  it("injects cache_control into direct Anthropic system and tools when enabled", () => {
    const payload = {
      system: "You are a helpful assistant.",
      tools: [
        { name: "read", description: "Read file" },
        { name: "write", description: "Write file" },
      ],
    };

    const result = runWrappedPayload({
      enabled: true,
      model: {
        api: "anthropic-messages",
        provider: "anthropic",
        id: "claude-sonnet-4-6",
      } as Model<"anthropic-messages">,
      payload,
    });

    expect(payload.system).toEqual([
      {
        type: "text",
        text: "You are a helpful assistant.",
        cache_control: { type: "ephemeral" },
      },
    ]);
    expect(payload.tools).toEqual([
      { name: "read", description: "Read file" },
      {
        name: "write",
        description: "Write file",
        cache_control: { type: "ephemeral" },
      },
    ]);
    expect(result.options?.cacheRetention).toBe("short");
  });

  it("strips cache markers and disables cache retention when disabled", () => {
    const payload = {
      system: [{ type: "text", text: "You are helpful.", cache_control: { type: "ephemeral" } }],
      tools: [
        { name: "read", description: "Read file" },
        { name: "write", description: "Write file", cache_control: { type: "ephemeral" } },
      ],
    };

    const result = runWrappedPayload({
      enabled: false,
      model: {
        api: "anthropic-messages",
        provider: "anthropic",
        id: "claude-sonnet-4-6",
      } as Model<"anthropic-messages">,
      payload,
      options: { cacheRetention: "long" },
    });

    expect(payload.system).toEqual([{ type: "text", text: "You are helpful." }]);
    expect(payload.tools).toEqual([
      { name: "read", description: "Read file" },
      { name: "write", description: "Write file" },
    ]);
    expect(result.options?.cacheRetention).toBe("none");
  });

  it("injects cache_control into OpenRouter Anthropic system messages when enabled", () => {
    const payload = {
      messages: [
        { role: "system", content: "You are a helpful assistant." },
        { role: "user", content: "Hello" },
      ],
    };

    const result = runWrappedPayload({
      enabled: true,
      model: {
        api: "openai-completions",
        provider: "openrouter",
        id: "anthropic/claude-opus-4-6",
      } as Model<"openai-completions">,
      payload,
    });

    expect(payload.messages[0]?.content).toEqual([
      {
        type: "text",
        text: "You are a helpful assistant.",
        cache_control: { type: "ephemeral" },
      },
    ]);
    expect(payload.messages[1]?.content).toBe("Hello");
    expect(result.options?.cacheRetention).toBe("short");
  });

  it("leaves non-Anthropic models unchanged", () => {
    const payload = {
      messages: [{ role: "system", content: "You are a helpful assistant." }],
    };

    const result = runWrappedPayload({
      enabled: true,
      model: {
        api: "openai-completions",
        provider: "openai",
        id: "gpt-5.4",
      } as Model<"openai-completions">,
      payload,
      options: { cacheRetention: "long" },
    });

    expect(payload.messages[0]?.content).toBe("You are a helpful assistant.");
    expect(result.options?.cacheRetention).toBe("long");
  });
});
