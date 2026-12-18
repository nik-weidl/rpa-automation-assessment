export interface ModelRates {
  inputRate: number;
  outputRate: number;
}

/**
 * Resolves input and output token rates (USD per 1M tokens) for a given OpenRouter model ID.
 * Synchronised with live OpenRouter pricing (2026-12-18).
 */
export function getModelRates(modelId: string): ModelRates {
  const model = (modelId.startsWith("~") ? modelId.slice(1) : modelId).toLowerCase();

  // Anthropic
  if (model.includes("claude-haiku-5.5") || model.includes("claude-haiku-latest")) {
    return { inputRate: 0.10, outputRate: 0.50 };
  }
  if (model.includes("claude-3-haiku")) {
    return { inputRate: 0.25, outputRate: 1.25 };
  }
  if (model.includes("claude-sonnet-5.5") || model.includes("claude-sonnet-latest") || model.includes("claude-sonnet")) {
    return { inputRate: 2.00, outputRate: 10.00 };
  }
  if (model.includes("claude-opus-5.5") || model.includes("claude-opus-latest")) {
    return { inputRate: 4.00, outputRate: 20.00 };
  }
  if (model.includes("claude-fable") || model.includes("claude-mythos-5.2")) {
    return { inputRate: 8.00, outputRate: 40.00 };
  }

  // OpenAI
  if (model.includes("gpt-6.2-sol") || model.includes("gpt-sol-latest")) {
    return { inputRate: 2.00, outputRate: 10.00 };
  }
  if (model.includes("gpt-6.3-astra") || model.includes("gpt-6.2-astra") || model.includes("gpt-astra-latest")) {
    return { inputRate: 8.00, outputRate: 40.00 };
  }
  if (model.includes("gpt-terra")) {
    return { inputRate: 1.00, outputRate: 5.00 };
  }
  if (model.includes("gpt-luna")) {
    return { inputRate: 0.10, outputRate: 0.50 };
  }
  if (model.includes("gpt-mini-latest")) {
    return { inputRate: 0.75, outputRate: 4.50 };
  }
  if (model.includes("gpt-4o-mini")) {
    return { inputRate: 0.15, outputRate: 0.60 };
  }
  if (model.includes("gpt-latest") || model.includes("gpt-4o")) {
    return { inputRate: 2.50, outputRate: 10.00 };
  }

  // Google
  if (model.includes("gemini-4-hydrogen") || model.includes("gemini-flash-latest") || model.includes("gemini-flash")) {
    return { inputRate: 1.50, outputRate: 7.50 };
  }
  if (model.includes("gemini-4-neon") || model.includes("gemini-neon")) {
    return { inputRate: 3.00, outputRate: 15.00 };
  }
  if (model.includes("gemini-4-carbon") || model.includes("gemini-pro-latest") || model.includes("gemini-pro")) {
    return { inputRate: 4.00, outputRate: 20.00 };
  }

  // Mistral
  if (model.includes("mistral-large-4-0") || model.includes("mistral-large")) {
    return { inputRate: 0.70, outputRate: 2.10 };
  }
  if (model.includes("mistral-5-flash")) {
    return { inputRate: 0.084, outputRate: 0.24 };
  }
  if (model.includes("mistral-5-nano")) {
    return { inputRate: 0.042, outputRate: 0.12 };
  }
  if (model.includes("mistral-medium")) {
    return { inputRate: 1.50, outputRate: 7.50 };
  }
  if (model.includes("mistral-small")) {
    return { inputRate: 0.15, outputRate: 0.60 };
  }

  // DeepSeek / Qwen / xAI
  if (model.includes("deepseek-v4-pro") || model.includes("deepseek-pro")) {
    return { inputRate: 0.66, outputRate: 1.98 };
  }
  if (model.includes("deepseek-v4.1-flash") || model.includes("deepseek-flash")) {
    return { inputRate: 0.034, outputRate: 0.50 };
  }
  if (model.includes("qwen4-max")) {
    return { inputRate: 1.425, outputRate: 4.275 };
  }
  if (model.includes("qwen4-35b")) {
    return { inputRate: 0.06, outputRate: 0.36 };
  }
  if (model.includes("grok-4.7") || model.includes("grok-latest")) {
    return { inputRate: 2.00, outputRate: 6.00 };
  }

  return { inputRate: 0, outputRate: 0 };
}

/**
 * Calculates the USD token cost of an LLM completion request.
 */
export function calculateLlmCost(modelId: string, promptTokens: number, completionTokens: number): number {
  const { inputRate, outputRate } = getModelRates(modelId);
  return (promptTokens * inputRate + completionTokens * outputRate) / 1_000_000;
}
