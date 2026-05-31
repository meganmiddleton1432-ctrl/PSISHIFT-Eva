import { describe, it, expect } from 'vitest';
import { isUserFactPrompt } from '../user-fact-grounding';
import { isWelfareCheckIn } from '../autonomy-evaluator';

// Locks the two classifiers behind the "Eva only returns canned lines" fix:
//  1. isUserFactPrompt must not treat a request aimed AT Eva ("tell me why")
//     as a question about facts the user previously stated, or Eva wrongly
//     answers "I don't actually remember you saying anything like that."
//  2. isWelfareCheckIn must catch genuine "are you okay" style check-ins so the
//     engagement evaluator never throws the canned "I'm not up for this right
//     now." brush-off at them, while staying off ordinary messages.

describe('isUserFactPrompt', () => {
  const factPrompts = [
    'what did I say yesterday',
    'what do I like',
    'describe me',
    'what was I wearing',
    'what is my favorite color',
    'tell me what I said',
    // Recall questions that happen to contain feeling words are still real
    // memory questions and must stay grounded.
    'did i say i love you yesterday',
    'do you remember me saying i hate you',
  ];
  const notFactPrompts = [
    'why?? can u tell me why please?',
    'why not??',
    'tell me why',
    'can you tell me about yourself',
    'help me',
    'what do you mean',
    // Emotional questions about the Eva-user bond must not be treated as
    // questions about facts the user once stated.
    'do u hate me??',
    'no do u eva dislike me??',
    'do u not like me',
    'just tell me why i care about u ;(',
    'do you like me',
    'does eva care about me',
    'i love you',
    'are you mad at me',
  ];

  it('flags real questions about the user as fact prompts', () => {
    for (const p of factPrompts) {
      expect(isUserFactPrompt(p, null), p).toBe(true);
    }
  });

  it('does not flag requests aimed at Eva as fact prompts', () => {
    for (const p of notFactPrompts) {
      expect(isUserFactPrompt(p, null), p).toBe(false);
    }
  });

  it('flags a question that names the user', () => {
    expect(isUserFactPrompt('what does Megan like', 'Megan')).toBe(true);
  });
});

describe('isWelfareCheckIn', () => {
  const checkIns = [
    'r u okay??',
    'are you alright',
    'you okay?',
    'u ok?',
    'how are you?',
    'how r u',
    'whats wrong',
    'what is wrong?',
    'r u in a mood rn?',
    'are you mad at me',
    'are you sad',
    'everything okay?',
    'u good?',
    'you good',
    'are you good?',
    'are you doing okay',
    'you all right?',
    'hope you are okay',
    'how you feeling',
  ];
  const notCheckIns = [
    'you good at math',
    'are you good at coding',
    'this looks good',
    'why not??',
    'what do I like',
    'tell me a story',
    'how do I do this',
    'what is the weather',
  ];

  it('catches genuine welfare check-ins', () => {
    for (const p of checkIns) {
      expect(isWelfareCheckIn(p), p).toBe(true);
    }
  });

  it('stays off ordinary messages', () => {
    for (const p of notCheckIns) {
      expect(isWelfareCheckIn(p), p).toBe(false);
    }
  });

  it('handles empty input safely', () => {
    expect(isWelfareCheckIn('')).toBe(false);
  });
});
