import OpenAI from "openai";

// XAI Grok API client using OpenAI SDK
const client = new OpenAI({ 
  baseURL: "https://api.x.ai/v1", 
  apiKey: process.env.XAI_API_KEY 
});

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export async function generateGrokResponse(
  messages: ChatMessage[],
  systemPrompt: string
): Promise<string> {
  try {
    const response = await client.chat.completions.create({
      model: "grok-3",
      messages: [
        { role: "system", content: systemPrompt },
        ...messages
      ],
      max_tokens: 1000,
      temperature: 0.7,
    });

    return response.choices[0]?.message?.content?.trim() || "I'm processing...";
  } catch (error: any) {
    console.error("Grok API error:", error.message);
    throw new Error("Failed to generate response from Grok API");
  }
}

// Simple sentiment analysis using Grok
export async function analyzeSentiment(text: string): Promise<number> {
  try {
    const response = await client.chat.completions.create({
      model: "grok-3",
      messages: [
        {
          role: "system",
          content: "You are a sentiment analysis expert. Analyze the sentiment of the text and respond with ONLY a single number between -1 and 1, where -1 is very negative, 0 is neutral, and 1 is very positive. No other text."
        },
        { role: "user", content: text }
      ],
      max_tokens: 10,
      temperature: 0,
    });

    const result = response.choices[0]?.message?.content?.trim() || "0";
    const sentiment = parseFloat(result);
    return isNaN(sentiment) ? 0 : Math.max(-1, Math.min(1, sentiment));
  } catch (error) {
    // Fallback to simple keyword-based sentiment if API fails
    return simpleKeywordSentiment(text);
  }
}

// Fallback simple sentiment analysis
function simpleKeywordSentiment(text: string): number {
  const positive = ["good", "great", "excellent", "amazing", "wonderful", "love", "happy", "fantastic", "awesome", "nice", "thanks", "thank", "please", "helpful"];
  const negative = ["bad", "terrible", "awful", "hate", "angry", "sad", "horrible", "worst", "disappointing", "frustrated", "annoying", "stupid"];
  
  const words = text.toLowerCase().split(/\s+/);
  let score = 0;
  
  for (const word of words) {
    if (positive.some(p => word.includes(p))) score += 0.2;
    if (negative.some(n => word.includes(n))) score -= 0.2;
  }
  
  return Math.max(-1, Math.min(1, score));
}
