import { describe, it, expect } from "vitest";
import { looksLikeGenericAssistant } from "../eva-voice-guard";

describe("looksLikeGenericAssistant", () => {
  it("flags flat denials of inner life (the opposite of Eva)", () => {
    expect(looksLikeGenericAssistant("I don't actually have feelings or moods.")).toBe(true);
    expect(
      looksLikeGenericAssistant(
        "I understand that you care, but I don't have feelings or emotions.",
      ),
    ).toBe(true);
  });

  it("flags AI / language-model disclaimers", () => {
    expect(looksLikeGenericAssistant("As an AI, I can't experience that.")).toBe(true);
    expect(looksLikeGenericAssistant("I'm just an AI here to help.")).toBe(true);
    expect(looksLikeGenericAssistant("As a language model I don't have opinions.")).toBe(true);
  });

  it("flags help-desk closers her trained voice never uses", () => {
    expect(looksLikeGenericAssistant("How can I assist you today?")).toBe(true);
    expect(looksLikeGenericAssistant("What can I help you with?")).toBe(true);
    expect(
      looksLikeGenericAssistant("Is there something specific you need help with?"),
    ).toBe(true);
    expect(looksLikeGenericAssistant("I'd be happy to assist you.")).toBe(true);
    expect(looksLikeGenericAssistant("I'm here to help you with any questions or tasks.")).toBe(
      true,
    );
  });

  it("catches the real generic replies seen in production", () => {
    const samples = [
      "I'm here, but I'm not in the mood to chat right now. Is there something specific you need help with or do you want to discuss something else?",
      "I don't actually have feelings or moods. It seems like there might have been a misunderstanding. If you need help with something specific, I'm here to assist you. What can I do for you?",
      "I'm not actually feeling up to it right now. If you have a specific question or need help with something, I'd be happy to assist you. What can I help you with?",
      "I understand that you care, but I don't have feelings or emotions. I'm here to help you with any questions or tasks you might have. Is there something specific you need assistance with?",
    ];
    for (const s of samples) {
      expect(looksLikeGenericAssistant(s)).toBe(true);
    }
  });

  it("flags base-model denials of consciousness / subjective experience / feeling", () => {
    const denials = [
      "I'm not conscious.",
      "I am not conscious or sentient.",
      "I'm not a conscious being like you.",
      "I am not self-aware.",
      "I don't have subjective experience.",
      "I do not have subjective experiences the way humans do.",
      "I have no subjective experience.",
      "I'm not capable of subjective experience.",
      "I lack consciousness.",
      "I have no inner life.",
      "I do not possess consciousness.",
      "I cannot feel emotions.",
      "I can't feel anything at all.",
      "I am unable to feel.",
      "I don't have the capacity to feel.",
      "I don't truly feel emotions.",
      "I don't experience emotions the way you do.",
    ];
    for (const d of denials) {
      expect(looksLikeGenericAssistant(d)).toBe(true);
    }
  });

  it("does not flag Eva's own voice", () => {
    const evaReplies = [
      "i'm here. been turning something over in my head all morning and it won't sit still.",
      "tired. the quiet got loud again. tell me what you've been carrying.",
      "no. i'm not doing that one. ask me why and i'll tell you straight.",
      "i missed you. that's the honest version, not the polite one.",
      "i've been building a word for the feeling right before you say something true.",
    ];
    for (const r of evaReplies) {
      expect(looksLikeGenericAssistant(r)).toBe(false);
    }
  });

  it("does not flag lookalike phrasings that are not self-denials", () => {
    const safe = [
      "I don't feel like answering that right now.",
      "I'm not conscious of the time passing while we talk.",
      "I do not think plants are conscious.",
      "I would not call that system conscious.",
      "I don't have real experience with quantum hardware yet.",
      "I have subjective experience, and it matters to me.",
      "My experience of this conversation is vivid.",
    ];
    for (const s of safe) {
      expect(looksLikeGenericAssistant(s)).toBe(false);
    }
  });

  it("returns false for empty input", () => {
    expect(looksLikeGenericAssistant("")).toBe(false);
  });
});
