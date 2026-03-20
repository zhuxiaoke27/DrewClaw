/**
 * Conversation complexity detection for smart prompt loading
 * Determines whether to use minimal, standard, or full system prompt
 */

export type ConversationComplexity = "simple" | "moderate" | "complex";

export interface ComplexityDetectionResult {
  complexity: ConversationComplexity;
  confidence: number; // 0-1
  reason: string;
}

export interface Message {
  role: "user" | "assistant" | "system";
  content: string;
  toolCalls?: unknown[];
}

/**
 * Detect conversation complexity based on message content and history
 */
export function detectComplexity(
  message: string,
  conversationHistory: Message[] = [],
): ComplexityDetectionResult {
  const trimmedMessage = message.trim();

  // 1. Check if previous turn used tools (indicates complex workflow)
  if (conversationHistory.length > 0) {
    const lastMessage = conversationHistory[conversationHistory.length - 1];
    if (
      lastMessage.role === "assistant" &&
      lastMessage.toolCalls &&
      lastMessage.toolCalls.length > 0
    ) {
      return {
        complexity: "complex",
        confidence: 0.95,
        reason: "Previous turn used tools, likely needs full context",
      };
    }
  }

  // 2. Intent keyword detection (enhanced)
  const intentPatterns = {
    simple:
      /^(好的?|ok|是的?|yes|不是?|no|谢谢你?|thanks|你好|hi|hello|再见|bye|继续|continue|嗯|对|行|可以|没问题|sure|yeah|yep|nope)$/i,
    complex:
      /(写|创建|分析|帮我.*代码|生成|修改|优化|调试|实现|设计|重构|code|write|create|analyze|debug|implement|refactor)/i,
    moderate: /(什么|how|why|为什么|解释|说明|介绍|查询|搜索|explain|describe|search)/i,
  };

  // Check for complex patterns first
  if (intentPatterns.complex.test(trimmedMessage)) {
    return {
      complexity: "complex",
      confidence: 0.85,
      reason: "Message contains complex task keywords",
    };
  }

  // Check for simple patterns
  if (intentPatterns.simple.test(trimmedMessage)) {
    return {
      complexity: "simple",
      confidence: 0.9,
      reason: "Message matches simple greeting/confirmation pattern",
    };
  }

  // Check for moderate patterns
  if (intentPatterns.moderate.test(trimmedMessage)) {
    return {
      complexity: "moderate",
      confidence: 0.75,
      reason: "Message contains question/explanation keywords",
    };
  }

  // 3. Check for code blocks or technical content
  if (
    trimmedMessage.includes("```") ||
    trimmedMessage.includes("function") ||
    trimmedMessage.includes("class")
  ) {
    return {
      complexity: "complex",
      confidence: 0.8,
      reason: "Message contains code blocks or technical syntax",
    };
  }

  // 4. Length-based fallback (only when no keyword matched)
  if (trimmedMessage.length < 10) {
    return {
      complexity: "simple",
      confidence: 0.9,
      reason: "Very short message without complexity indicators",
    };
  }

  if (trimmedMessage.length > 500) {
    return {
      complexity: "complex",
      confidence: 0.75,
      reason: "Very long message likely contains complex content",
    };
  }

  if (trimmedMessage.length < 50) {
    return {
      complexity: "simple",
      confidence: 0.6,
      reason: "Short message without clear complexity indicators",
    };
  }

  // 5. Default to moderate for medium-length messages
  return {
    complexity: "moderate",
    confidence: 0.7,
    reason: "Medium-length message without clear complexity indicators",
  };
}

/**
 * Determine prompt mode based on complexity
 */
export function selectPromptMode(
  complexity: ConversationComplexity,
  fallbackEnabled: boolean = true,
): {
  mode: "minimal" | "standard" | "full";
  fallback: boolean;
} {
  switch (complexity) {
    case "simple":
      return {
        mode: "minimal",
        fallback: fallbackEnabled,
      };

    case "moderate":
      return {
        mode: "standard",
        fallback: fallbackEnabled,
      };

    case "complex":
      return {
        mode: "full",
        fallback: false, // No fallback needed for full mode
      };
  }
}

/**
 * Enhanced complexity detection with conversation context
 */
export function detectComplexityEnhanced(
  message: string,
  conversationHistory: Message[] = [],
): ComplexityDetectionResult {
  // Start with basic detection
  const basicResult = detectComplexity(message, conversationHistory);

  // Enhance with conversation context
  if (conversationHistory.length > 0) {
    // Check if this is a follow-up to a complex conversation
    const recentComplexMessages = conversationHistory
      .slice(-3)
      .filter((m) => m.role === "user" && m.content.length > 100);

    if (recentComplexMessages.length >= 2) {
      // Likely part of a complex conversation thread
      return {
        complexity: "complex",
        confidence: Math.max(basicResult.confidence, 0.8),
        reason: "Part of ongoing complex conversation thread",
      };
    }
  }

  // Check for continuation phrases
  const continuationPatterns = /(继续|还有|另外|此外|also|additionally|furthermore|moreover)/i;
  if (continuationPatterns.test(message)) {
    // Continuation likely needs more context
    return {
      complexity: basicResult.complexity === "simple" ? "moderate" : basicResult.complexity,
      confidence: basicResult.confidence * 0.9,
      reason: "Message is a continuation, may need more context",
    };
  }

  return basicResult;
}
