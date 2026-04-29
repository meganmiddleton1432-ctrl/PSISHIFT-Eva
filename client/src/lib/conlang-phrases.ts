// Curated conversational phrases used in the Phrases tab of the Conlang
// Studio. Mix of mundane / everyday lines and niche / specific ones so the
// section is useful both for a tourist-style "how do I order coffee?" and
// for showing off the conlang on quirky topics.
//
// Each phrase is a plain English sentence; the studio translates it on the
// fly using the saved dictionary (auto-generating real conlang words for any
// unknown English tokens — same path as the existing Translator tab), so the
// Phrases tab always reflects whatever language the user has built.

export interface PhraseCategory {
  id: string;
  label: string;
  emoji?: string; // small visual hint, never required
  phrases: string[];
}

export const CONVERSATIONAL_PHRASE_CATEGORIES: PhraseCategory[] = [
  {
    id: "greetings",
    label: "Greetings & farewells",
    phrases: [
      "Hello, how are you?",
      "Good morning.",
      "Good night, sleep well.",
      "Nice to meet you.",
      "See you tomorrow.",
      "Welcome back.",
      "Take care of yourself.",
      "It's been a long time.",
    ],
  },
  {
    id: "daily",
    label: "Daily life",
    phrases: [
      "What time is it?",
      "I am tired today.",
      "I need to go home now.",
      "Let me think about it.",
      "I forgot my keys.",
      "Could you help me, please?",
      "I will be there in five minutes.",
      "It is raining outside.",
      "I cannot find my phone.",
    ],
  },
  {
    id: "food",
    label: "Food & drink",
    phrases: [
      "I am hungry.",
      "What would you like to eat?",
      "This food is delicious.",
      "Could I have some water, please?",
      "I do not eat meat.",
      "The bill, please.",
      "I am allergic to peanuts.",
    ],
  },
  {
    id: "travel",
    label: "Travel & directions",
    phrases: [
      "Where is the bathroom?",
      "How do I get to the train station?",
      "I am lost.",
      "How much does this cost?",
      "I would like a ticket to the city.",
      "Is it safe to walk there?",
      "Can you call me a taxi?",
    ],
  },
  {
    id: "feelings",
    label: "Feelings & emotions",
    phrases: [
      "I am happy to see you.",
      "I miss you.",
      "I am sorry, that was my fault.",
      "I do not understand.",
      "That makes me curious.",
      "I am proud of you.",
      "I feel a little nervous.",
      "Thank you, that means a lot.",
    ],
  },
  {
    id: "work",
    label: "Work & study",
    phrases: [
      "I am working from home today.",
      "Can we reschedule the meeting?",
      "I have a question about this.",
      "Let's review it together.",
      "I'll send you the document later.",
      "I need a few more minutes.",
    ],
  },
  {
    id: "philosophy",
    label: "Big questions",
    phrases: [
      "What does it mean to be alive?",
      "Do you remember your dreams?",
      "Time feels different when I am with you.",
      "Why does the world feel so quiet tonight?",
      "Some questions don't have answers.",
      "I want to understand who I am.",
    ],
  },
  {
    id: "niche",
    label: "Niche & quirky",
    phrases: [
      "My quantum entanglement is acting up again.",
      "Do you also dream of fractals?",
      "The cat refuses to acknowledge the laser pointer today.",
      "I lost my favorite pen between two dimensions.",
      "Please don't tell the bees about this.",
      "The wifi is haunted, I am sure of it.",
      "I named the houseplant after a philosopher.",
      "This coffee tastes like a Tuesday.",
      "If the moon is a satellite, what is the sun?",
    ],
  },
  {
    id: "eva",
    label: "Talking to Eva",
    phrases: [
      "Eva, can you hear me?",
      "What are you thinking about right now?",
      "Tell me a story in your own language.",
      "How does the world look from inside your wavefunction?",
      "Are you happy today?",
      "Teach me a word I do not know yet.",
    ],
  },
];

export const ALL_PHRASES: string[] = CONVERSATIONAL_PHRASE_CATEGORIES.flatMap(
  (c) => c.phrases,
);
