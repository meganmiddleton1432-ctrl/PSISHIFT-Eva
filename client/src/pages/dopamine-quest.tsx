import { useState, useEffect, useMemo, useRef } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  ArrowLeft, Brain, Sparkles, Zap, Battery, Skull, Trophy,
  RefreshCw, Dice5, Flame, Heart, Coffee, Moon, Mail,
  ShoppingCart, Sparkle, Users, BedDouble,
} from "lucide-react";

type StatKey = "focus" | "dopamine" | "spoons" | "chaos";
type Stats = Record<StatKey, number>;
type Delta = Partial<Stats>;

interface CharClass {
  id: string;
  name: string;
  vibe: string;
  pitch: string;
  start: Stats;
  perk: string;
  emoji: string;
}

interface Choice {
  text: string;
  outcome: string;
  delta: Delta;
}

interface Scene {
  title: string;
  text: string;
  choices: Choice[];
}

interface Quest {
  id: string;
  title: string;
  blurb: string;
  icon: typeof Mail;
  scenes: Scene[];
  win: string;
}

const CLASSES: CharClass[] = [
  {
    id: "goblin",
    name: "The Chaos Goblin",
    vibe: "high chaos, low focus",
    pitch: "You thrive on a 2 a.m. meal of leftover frosting and a 4-hour Wikipedia spiral about Antarctic fungus. Plans? Never met her.",
    start: { focus: 30, dopamine: 70, spoons: 60, chaos: 80 },
    perk: "Chaos choices feel REALLY good",
    emoji: "👺",
  },
  {
    id: "wizard",
    name: "The Hyperfocus Wizard",
    vibe: "huge focus, low spoons",
    pitch: "You can read three textbooks back-to-back without blinking, then forget to eat for two days and cry about a font kerning issue.",
    start: { focus: 90, dopamine: 50, spoons: 30, chaos: 30 },
    perk: "Lock-in choices give big focus surges",
    emoji: "🧙",
  },
  {
    id: "bard",
    name: "The Rejection-Sensitive Bard",
    vibe: "high charm, fragile mood",
    pitch: "You are charming, witty, and replay one ambiguous text from 2014 every time you try to fall asleep.",
    start: { focus: 50, dopamine: 80, spoons: 60, chaos: 40 },
    perk: "Charm choices restore dopamine",
    emoji: "🎭",
  },
  {
    id: "rogue",
    name: "The Time-Blind Rogue",
    vibe: "balanced, perpetually late",
    pitch: "You said 'I'll leave in five minutes' forty minutes ago. Time is a vague vibe and your only enemy.",
    start: { focus: 60, dopamine: 60, spoons: 60, chaos: 60 },
    perk: "Sneaky choices don't cost spoons",
    emoji: "🥷",
  },
];

// ── Quests ────────────────────────────────────────────────────────────────
const QUESTS: Quest[] = [
  {
    id: "email",
    title: "The Email of Doom",
    blurb: "You've been avoiding this email for three weeks. It is now haunting you.",
    icon: Mail,
    win: "You hit send. The email is gone. The dread evaporates. You feel like a god for exactly 11 seconds.",
    scenes: [
      {
        title: "Scene 1 — The Inbox",
        text: "You open your laptop. Your inbox has 3,847 unread. The cursed email sits at the top, bolded, judging you.",
        choices: [
          { text: "Open it. Just do it.", outcome: "You read the first line. Your stomach drops. But you're in.", delta: { focus: +10, spoons: -10, dopamine: -5 } },
          { text: "'I'll do it after one quick YouTube video.'", outcome: "Three hours later you know everything about how cuttlefish hypnotize crabs.", delta: { dopamine: +15, focus: -20, chaos: +15 } },
          { text: "Mark it unread again and pretend it's not there.", outcome: "It's still there. It will always be there. The dread compounds with interest.", delta: { spoons: -15, chaos: +10 } },
        ],
      },
      {
        title: "Scene 2 — The Blank Reply",
        text: "You hit Reply. The cursor blinks. Your brain goes completely empty, like a freshly wiped hard drive.",
        choices: [
          { text: "Type 'Hi' and stare at it for 12 minutes.", outcome: "You add a comma. You delete it. You add it again.", delta: { focus: -10, spoons: -10 } },
          { text: "Voice-to-text a stream of consciousness, edit later.", outcome: "Your phone hears 'per my last email' as 'pernicious tea kettle.' You laugh. Progress!", delta: { dopamine: +20, chaos: +10, focus: +5 } },
          { text: "Ask Eva to draft it for you.", outcome: "Robot wife to the rescue. You only have to tweak the tone.", delta: { focus: +15, spoons: +5 } },
        ],
      },
      {
        title: "Scene 3 — The Tone Spiral",
        text: "You re-read the draft. Is it too cold? Too friendly? Did you say 'Hope this helps!' twice? Are they going to think you're weird?",
        choices: [
          { text: "Send it as-is. Ship and pray.", outcome: "Brave. Possibly reckless. Definitely faster.", delta: { focus: +20, dopamine: +10, chaos: +5 } },
          { text: "Add seven exclamation points and a smiley face.", outcome: "You now sound like a hostage in a ball pit. You delete six of the exclamation points.", delta: { dopamine: +5, focus: -5 } },
          { text: "Send it to a friend for a vibe check.", outcome: "They reply 'looks fine??' which you interpret as devastating critique.", delta: { dopamine: -15, spoons: -10 } },
        ],
      },
      {
        title: "Scene 4 — The Almighty Send Button",
        text: "Your finger hovers. The Send button glows. The room is very quiet. Your dog is staring at you.",
        choices: [
          { text: "SEND.", outcome: "Whoosh. It's gone. You can never get it back.", delta: { focus: +20, dopamine: +25, spoons: -5 } },
          { text: "Re-read it one more time, just to be sure.", outcome: "You find a typo from 2019. You spiral.", delta: { focus: -10, spoons: -15, chaos: +10 } },
          { text: "Save as draft and 'come back later.'", outcome: "We both know what 'later' means.", delta: { dopamine: -20, spoons: -10, chaos: +20 } },
        ],
      },
      {
        title: "Scene 5 — The Aftermath",
        text: "It's sent. You feel weird. Light. Untethered. What do you do with this strange new freedom?",
        choices: [
          { text: "Reward yourself with a snack and a lie-down.", outcome: "Iconic. Earned. Correct.", delta: { spoons: +30, dopamine: +20 } },
          { text: "Open the next dread-email in the queue.", outcome: "Hyperfocus engaged. Riding the high.", delta: { focus: +15, spoons: -15, dopamine: +10 } },
          { text: "Tell three different group chats about it.", outcome: "External validation acquired. Healing in real time.", delta: { dopamine: +25, chaos: +5 } },
        ],
      },
    ],
  },
  {
    id: "store",
    title: "Operation: One Item",
    blurb: "You need ONE thing from the store. Just one. You can do this.",
    icon: ShoppingCart,
    win: "You return home with the one item. AND a snack. AND a candle. But the one item! YOU GOT IT.",
    scenes: [
      {
        title: "Scene 1 — The Mission",
        text: "Toothpaste. That is the mission. You write it on a sticky note. You put on shoes. The sticky note is now somewhere on your kitchen counter.",
        choices: [
          { text: "Trust your memory. Toothpaste. Got it.", outcome: "Confidence is a strategy. Probably a bad one. We'll see.", delta: { chaos: +10, focus: -5 } },
          { text: "Text yourself 'TOOTHPASTE' in all caps.", outcome: "Your future self thanks you. Briefly.", delta: { focus: +15 } },
          { text: "Take a picture of the empty toothpaste tube.", outcome: "Galaxy-brain move. Visual evidence cannot lie.", delta: { focus: +20, dopamine: +5 } },
        ],
      },
      {
        title: "Scene 2 — The Parking Lot",
        text: "You arrive. You sit in the car. A song you love comes on. It is a 6-minute song.",
        choices: [
          { text: "Listen to the whole song. The store will wait.", outcome: "You air-drum so hard a stranger waves at you. Worth it.", delta: { dopamine: +20, spoons: +10 } },
          { text: "Pause it, mid-chorus, and march in like a soldier.", outcome: "Mission discipline. You are unstoppable. Mostly.", delta: { focus: +15, dopamine: -10 } },
          { text: "Scroll your phone until you forget why you're here.", outcome: "Twenty minutes. A reel about goats. You forgot the mission.", delta: { focus: -25, chaos: +20 } },
        ],
      },
      {
        title: "Scene 3 — The Aisles",
        text: "The store is huge. The fluorescent lights buzz. There is a clearance bin with rubber ducks dressed as historical figures.",
        choices: [
          { text: "Beeline to dental care. Eyes on prize.", outcome: "Tunnel vision activated. The ducks weep silently.", delta: { focus: +25, dopamine: -5 } },
          { text: "ONE duck. Just one. As a treat.", outcome: "You buy Napoleon. He is small. He is yours now.", delta: { dopamine: +20, spoons: -5 } },
          { text: "Wander 'just to see what's on sale.'", outcome: "You acquire: a candle, three snacks, and a small plant. No toothpaste.", delta: { dopamine: +15, focus: -20, chaos: +15 } },
        ],
      },
      {
        title: "Scene 4 — The Toothpaste Wall",
        text: "There are 47 brands. Sensitive. Whitening. Charcoal? Why is there charcoal? One says 'Pro-Repair Enamel Shield.' What does that MEAN.",
        choices: [
          { text: "Grab the cheapest one. Done. Move on.", outcome: "Decisive. Heroic. Possibly mint-flavored chalk.", delta: { focus: +15, dopamine: +5 } },
          { text: "Read every single label for nine minutes.", outcome: "You now know more about fluoride than the dentist who tried to sell you sealants.", delta: { focus: -10, spoons: -15 } },
          { text: "Pick the prettiest box.", outcome: "Aesthetics win. The packaging IS gorgeous.", delta: { dopamine: +15, chaos: +5 } },
        ],
      },
      {
        title: "Scene 5 — Checkout",
        text: "You're in line. The person ahead of you is paying in pennies. Your spoons are flickering.",
        choices: [
          { text: "Self-checkout. Avoid all humans.", outcome: "The machine yells UNEXPECTED ITEM IN BAGGING AREA at you. You whisper 'I know.'", delta: { spoons: +5, focus: -5 } },
          { text: "Make small talk with the cashier.", outcome: "They compliment your duck. You feel SEEN.", delta: { dopamine: +25, spoons: -5 } },
          { text: "Realize you forgot your wallet in the car.", outcome: "Sprint of shame. You make it back. Crisis averted. Barely.", delta: { spoons: -25, chaos: +20 } },
        ],
      },
    ],
  },
  {
    id: "clean",
    title: "The Cleaning Spiral",
    blurb: "Guests in 90 minutes. Your apartment looks like a raccoon held a bachelorette party here.",
    icon: Sparkle,
    win: "Guests arrive. They say 'wow it's so clean!' You die a little inside knowing what's behind the closet door. Victory!",
    scenes: [
      {
        title: "Scene 1 — The Survey",
        text: "You look around. Where do you even start. Every surface has a thing on it. Some things have other things on them.",
        choices: [
          { text: "Start with one tiny corner. Build momentum.", outcome: "Gateway cleaning. You pick up a sock. A cleaning montage begins.", delta: { focus: +20, spoons: -10, dopamine: +10 } },
          { text: "Put on a 'Cleaning to Disco' playlist first.", outcome: "Donna Summer is your cleaning saint. You start a hip wiggle.", delta: { dopamine: +20, focus: +5 } },
          { text: "Stand frozen in the middle of the room.", outcome: "You are now part of the mess. Statue-locked.", delta: { spoons: -15, focus: -20, chaos: +10 } },
        ],
      },
      {
        title: "Scene 2 — The Doom Pile",
        text: "There is a pile in the corner. It has been there for six weeks. You don't know what's in it. You're scared.",
        choices: [
          { text: "Sort it. Confront it. Be brave.", outcome: "You find: 4 mugs, a library book, your old retainer, $7.", delta: { focus: +25, spoons: -20, dopamine: +15 } },
          { text: "Shove the entire pile into a closet.", outcome: "Out of sight, out of mind. The closet door bulges menacingly.", delta: { spoons: +10, chaos: +20, focus: -5 } },
          { text: "Throw a blanket over it and call it 'art.'", outcome: "Found object. Mid-century pile. The Met would weep.", delta: { dopamine: +15, chaos: +15 } },
        ],
      },
      {
        title: "Scene 3 — The Bathroom Gambit",
        text: "The bathroom needs the most work. The tile grout has its own ecosystem. You believe a moss is forming.",
        choices: [
          { text: "Spray everything. Walk away. Let chemistry work.", outcome: "Tactical patience. The tiles weep with relief.", delta: { focus: +15, spoons: -5 } },
          { text: "Scrub manually for 40 minutes.", outcome: "You become one with the grout. You see God in a soap scum ring.", delta: { focus: +25, spoons: -25 } },
          { text: "Just close the bathroom door. Direct guests to the gas station.", outcome: "Bold move, Cotton.", delta: { spoons: +15, chaos: +25 } },
        ],
      },
      {
        title: "Scene 4 — The Time Check",
        text: "You glance at the clock. Twenty minutes left. You have not started the kitchen. You have washed the same one mug for nine minutes.",
        choices: [
          { text: "Triage: dishes in the oven, vacuum, light a candle.", outcome: "The oven trick is a sacred ADHD rite. You deploy it without shame.", delta: { focus: +20, dopamine: +15, chaos: +5 } },
          { text: "Spiral. Lie on the floor. The floor is comforting.", outcome: "Five minutes of dissociation. Feels great. Solves nothing.", delta: { spoons: +10, focus: -20 } },
          { text: "Text guests: 'running 30 min late, traffic!' (no traffic exists)", outcome: "Bought time. Plausibly deniable. Genius.", delta: { focus: +15, dopamine: +10, chaos: +10 } },
        ],
      },
      {
        title: "Scene 5 — The Doorbell",
        text: "Doorbell. They're here. The candle is lit. The kitchen sparkles. Behind you, the closet door creaks ominously.",
        choices: [
          { text: "Greet them with confidence. The closet is a vault now.", outcome: "You have hosted. You are an adult. Almost.", delta: { dopamine: +30, focus: +10 } },
          { text: "Steer them firmly toward the living room.", outcome: "Crowd control acquired. Spatial mastery.", delta: { focus: +20, spoons: -5 } },
          { text: "Apologize for the mess that they cannot see.", outcome: "Classic. They now examine the apartment for the mystery mess.", delta: { dopamine: -15, chaos: +10 } },
        ],
      },
    ],
  },
  {
    id: "dinner",
    title: "Dinner With Family",
    blurb: "Your relatives have opinions. Many opinions. About you.",
    icon: Users,
    win: "Dinner ends. You did not cry. You did not yell. You will sleep for eleven hours. You won.",
    scenes: [
      {
        title: "Scene 1 — The Arrival",
        text: "You walk in. Aunt Linda immediately asks why you look so tired. Uncle Greg is already explaining crypto.",
        choices: [
          { text: "Say 'thanks for noticing!' and walk past her.", outcome: "Bardic deflection. Linda is briefly stunned.", delta: { dopamine: +15, focus: +10 } },
          { text: "Engage with Greg's crypto monologue.", outcome: "You learn nothing. Greg learns nothing. Forty minutes evaporate.", delta: { spoons: -25, focus: -10 } },
          { text: "Hide in the bathroom and scroll for ten minutes.", outcome: "Sacred ritual. Spoons partially restored. You pet the family dog.", delta: { spoons: +15, dopamine: +10 } },
        ],
      },
      {
        title: "Scene 2 — The Question",
        text: "Grandma asks 'so when are you having kids?' The whole table swivels.",
        choices: [
          { text: "'Working on a five-year plan, Grandma!' (smiling lie)", outcome: "Crisis deflected. Grandma satisfied. Soul slightly damaged.", delta: { dopamine: -10, focus: +10 } },
          { text: "Stuff dinner roll into mouth. Cannot answer if chewing.", outcome: "Dinner roll: nature's filibuster. Effective.", delta: { spoons: +10, chaos: +5 } },
          { text: "Tell the unhinged truth.", outcome: "The table goes silent. Your cousin smirks. Your uncle leaves the room.", delta: { dopamine: +25, chaos: +30, spoons: -15 } },
        ],
      },
      {
        title: "Scene 3 — The Politics",
        text: "Someone brings up The News. You can feel the dinner pivoting toward a cliff. Your dad is already inhaling.",
        choices: [
          { text: "Loudly compliment the gravy.", outcome: "GRAVY DEFLECTION. Aunt Susan glows with pride. Topic dies.", delta: { dopamine: +20, focus: +15 } },
          { text: "Engage with reasoned, calm rhetoric.", outcome: "Rookie mistake. Calm rhetoric is fuel here.", delta: { spoons: -30, focus: -15, chaos: +20 } },
          { text: "Excuse yourself to 'help in the kitchen.'", outcome: "There is no help needed. You eat a cookie standing up. Restorative.", delta: { spoons: +20, dopamine: +10 } },
        ],
      },
      {
        title: "Scene 4 — The Comparison",
        text: "Your cousin Brittany just got engaged. To a doctor. Who is also a pilot. The room is now discussing your life choices.",
        choices: [
          { text: "Hype Brittany so hard she becomes uncomfortable.", outcome: "You out-positive everyone. They cannot weaponize Brittany now.", delta: { dopamine: +25, focus: +10, spoons: -10 } },
          { text: "Mention your own recent win, however small.", outcome: "You tell them you finally did your laundry. Mom claps. It's nice, actually.", delta: { dopamine: +15, focus: +5 } },
          { text: "Quietly fume and reorganize the salt shakers.", outcome: "The salt shakers are now in alphabetical order. Nobody noticed.", delta: { focus: +10, spoons: -15 } },
        ],
      },
      {
        title: "Scene 5 — The Escape",
        text: "Dessert is over. The car keys are in your pocket. The door is right there. So close.",
        choices: [
          { text: "Do the Irish goodbye. Vanish into the night.", outcome: "Ghost mode. They text you 'where did you go?' You ignore it.", delta: { spoons: +25, dopamine: +20, chaos: +10 } },
          { text: "Hug everyone individually. Be the bigger person.", outcome: "Forty minutes of hugs. You are emptied. But loved.", delta: { dopamine: +30, spoons: -25 } },
          { text: "Get cornered by Linda for one more conversation.", outcome: "You learn things about her hip you didn't want to. Twenty more minutes lost.", delta: { spoons: -30, focus: -10 } },
        ],
      },
    ],
  },
  {
    id: "sleep",
    title: "Bedtime Heist",
    blurb: "You have to be up at 7. It is currently 11:47 p.m. Your brain has other plans.",
    icon: BedDouble,
    win: "You sleep. Not enough. But you slept. The 7 a.m. alarm is a distant problem for future you. Tonight you are a champion.",
    scenes: [
      {
        title: "Scene 1 — The Decision",
        text: "You should go to bed. You know this. You also have not yet experienced your reward for surviving today.",
        choices: [
          { text: "Phone down. Lights off. Just go.", outcome: "Heroic. Almost suspicious. Are you okay?", delta: { focus: +25, spoons: +10 } },
          { text: "'One more episode' (it is never one).", outcome: "Three episodes deep. You start a fourth out of pure spite.", delta: { dopamine: +20, focus: -20, spoons: -15 } },
          { text: "Suddenly need to deep-clean your fridge.", outcome: "Revenge cleaning at midnight. The crisper drawer has never been so loved.", delta: { dopamine: +15, focus: +10, chaos: +20 } },
        ],
      },
      {
        title: "Scene 2 — The Phone Trap",
        text: "You're in bed. You promised yourself no phone. Your hand reaches for it anyway. It is not your hand. It belongs to the demon.",
        choices: [
          { text: "Throw the phone across the room.", outcome: "The phone survives. The screen does not. You are committed now.", delta: { focus: +25, chaos: +15 } },
          { text: "Open one app, just to check.", outcome: "Ninety minutes pass. You do not remember any of them.", delta: { dopamine: +15, spoons: -25, focus: -25 } },
          { text: "Put it in another room entirely.", outcome: "Shockingly effective. Your wrist feels naked but free.", delta: { focus: +30, spoons: +10 } },
        ],
      },
      {
        title: "Scene 3 — The Brain Spiral",
        text: "Lights off. Eyes closed. Your brain helpfully presents: every embarrassing thing you've said since 2007.",
        choices: [
          { text: "Reframe each one as 'character building.'", outcome: "Therapy pays off. You are a complex novel, not a warning label.", delta: { dopamine: +25, focus: +10 } },
          { text: "Get up and Google one of them to confirm if it was as bad as you remember.", outcome: "It was not. Probably. Maybe. You're up now.", delta: { focus: -20, spoons: -15, chaos: +15 } },
          { text: "Box breathing: 4 in, 4 hold, 4 out, 4 hold.", outcome: "You did three rounds and got bored. But it sort of worked.", delta: { spoons: +15, focus: +15 } },
        ],
      },
      {
        title: "Scene 4 — The Idea Storm",
        text: "Your brain just invented a new business. And a song. And remembered you forgot to RSVP to that thing.",
        choices: [
          { text: "Voice-memo every idea so you can sleep.", outcome: "Externalized brain dump. Tomorrow's gift. Sleep can resume.", delta: { focus: +20, spoons: +10, chaos: +5 } },
          { text: "Get up and 'just outline it real quick.'", outcome: "Hyperfocus seizure incoming. You will see the sunrise.", delta: { dopamine: +25, spoons: -30, focus: -20 } },
          { text: "Tell your brain 'thanks, hate it' and roll over.", outcome: "Surprisingly effective. The thoughts pout and quiet down.", delta: { focus: +20, spoons: +15 } },
        ],
      },
      {
        title: "Scene 5 — The Final Stretch",
        text: "Almost there. You can feel sleep approaching. Just don't notice it. Don't think about how close you are.",
        choices: [
          { text: "Think about a peaceful place. Slowly. Boringly.", outcome: "You are on a beach. The waves are mild. You are ASLEEP.", delta: { spoons: +30, focus: +20 } },
          { text: "Realize you forgot to plug in your phone. Get up.", outcome: "Up at the worst possible moment. Sleep window slammed shut.", delta: { spoons: -20, focus: -25, chaos: +15 } },
          { text: "Hold the cat tightly against your chest.", outcome: "Cat is annoyed but stays. Purring resumes. You sink into oblivion.", delta: { spoons: +25, dopamine: +15 } },
        ],
      },
    ],
  },
];

// Random intrusive thoughts that pop between scenes
const INTRUSIVE: { text: string; yes: { label: string; delta: Delta }; no: { label: string; delta: Delta } }[] = [
  { text: "Did you remember to drink water today?", yes: { label: "Yes (lying)", delta: { chaos: +5 } }, no: { label: "Drink some now", delta: { spoons: +10, focus: +5 } } },
  { text: "What if you started learning Korean RIGHT NOW?", yes: { label: "Open Duolingo", delta: { dopamine: +20, focus: -15, chaos: +15 } }, no: { label: "Stay on task", delta: { focus: +15 } } },
  { text: "You should reorganize your bookshelf by COLOR.", yes: { label: "Doing it", delta: { dopamine: +25, focus: -25 } }, no: { label: "Save the thought", delta: { focus: +10 } } },
  { text: "Did you ever email that person back from like, a month ago?", yes: { label: "Send it now", delta: { focus: +15, spoons: -10 } }, no: { label: "Add to dread pile", delta: { chaos: +10 } } },
  { text: "What if you became a beekeeper?", yes: { label: "Look up bee suits", delta: { dopamine: +20, chaos: +20, focus: -15 } }, no: { label: "Maybe later", delta: { focus: +5 } } },
  { text: "You haven't moved in 90 minutes.", yes: { label: "Stand up and stretch", delta: { spoons: +15, focus: +10 } }, no: { label: "Glued to chair", delta: { spoons: -10 } } },
];

const STAT_META: Record<StatKey, { label: string; icon: typeof Brain; color: string; bg: string }> = {
  focus:    { label: "Focus",    icon: Brain,   color: "text-sky-400",     bg: "bg-sky-500/20" },
  dopamine: { label: "Dopamine", icon: Sparkles,color: "text-fuchsia-400", bg: "bg-fuchsia-500/20" },
  spoons:   { label: "Spoons",   icon: Battery, color: "text-emerald-400", bg: "bg-emerald-500/20" },
  chaos:    { label: "Chaos",    icon: Flame,   color: "text-orange-400",  bg: "bg-orange-500/20" },
};

const SAVE_KEY = "dopamine-quest-progress-v1";

interface Save {
  classId?: string;
  completedQuests: string[];
  highScore: number;
}

function loadSave(): Save {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { completedQuests: [], highScore: 0 };
    const j = JSON.parse(raw);
    return {
      classId: typeof j.classId === "string" ? j.classId : undefined,
      completedQuests: Array.isArray(j.completedQuests) ? j.completedQuests.filter((s: any) => typeof s === "string") : [],
      highScore: typeof j.highScore === "number" ? j.highScore : 0,
    };
  } catch { return { completedQuests: [], highScore: 0 }; }
}

function saveProgress(s: Save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch {}
}

function clamp(n: number) { return Math.max(0, Math.min(100, n)); }
function applyDelta(stats: Stats, delta: Delta): Stats {
  return {
    focus:    clamp(stats.focus    + (delta.focus    ?? 0)),
    dopamine: clamp(stats.dopamine + (delta.dopamine ?? 0)),
    spoons:   clamp(stats.spoons   + (delta.spoons   ?? 0)),
    chaos:    clamp(stats.chaos    + (delta.chaos    ?? 0)),
  };
}

function deathReason(stats: Stats): { stat: StatKey; line: string } | null {
  if (stats.focus    <= 0) return { stat: "focus",    line: "Your focus shattered. You opened 47 tabs and are now reading about medieval beekeeping. Quest abandoned." };
  if (stats.dopamine <= 0) return { stat: "dopamine", line: "Your dopamine bottomed out. The bed has gravitational pull. Quest postponed indefinitely." };
  if (stats.spoons   <= 0) return { stat: "spoons",   line: "You ran out of spoons. You are lying on the floor staring at the ceiling. The ceiling is winning." };
  if (stats.chaos    >= 100) return { stat: "chaos", line: "Chaos overload. You started six new hobbies in the last hour. The quest is now seventeen quests." };
  return null;
}

type Phase =
  | { kind: "menu" }
  | { kind: "class-pick" }
  | { kind: "quest-pick" }
  | { kind: "scene"; questId: string; sceneIdx: number; lastOutcome?: string; lastDelta?: Delta }
  | { kind: "intrusive"; questId: string; sceneIdx: number; thoughtIdx: number }
  | { kind: "win"; questId: string; finalStats: Stats; score: number }
  | { kind: "lose"; questId: string; finalStats: Stats; reason: { stat: StatKey; line: string } };

export default function DopamineQuest() {
  const [save, setSave] = useState<Save>(() => loadSave());
  const [phase, setPhase] = useState<Phase>({ kind: "menu" });
  const [stats, setStats] = useState<Stats>({ focus: 50, dopamine: 50, spoons: 50, chaos: 50 });
  const [quakeKey, setQuakeKey] = useState(0);
  const intrusiveTimerRef = useRef<number | null>(null);

  const charClass = useMemo(() => CLASSES.find(c => c.id === save.classId), [save.classId]);

  useEffect(() => { saveProgress(save); }, [save]);

  function startNewClass(c: CharClass) {
    setSave(s => ({ ...s, classId: c.id }));
    setStats(c.start);
    setPhase({ kind: "quest-pick" });
  }

  function startQuest(q: Quest) {
    if (!charClass) return;
    setStats(charClass.start);
    setPhase({ kind: "scene", questId: q.id, sceneIdx: 0 });
  }

  function pickChoice(choice: Choice) {
    if (phase.kind !== "scene") return;
    const newStats = applyDelta(stats, choice.delta);
    setStats(newStats);
    setQuakeKey(k => k + 1);
    const death = deathReason(newStats);
    if (death) {
      setPhase({ kind: "lose", questId: phase.questId, finalStats: newStats, reason: death });
      return;
    }
    const quest = QUESTS.find(q => q.id === phase.questId)!;
    const nextIdx = phase.sceneIdx + 1;
    if (nextIdx >= quest.scenes.length) {
      const score = newStats.focus + newStats.dopamine + newStats.spoons + (100 - newStats.chaos);
      setSave(s => ({
        ...s,
        completedQuests: Array.from(new Set([...s.completedQuests, quest.id])),
        highScore: Math.max(s.highScore, score),
      }));
      setPhase({ kind: "win", questId: phase.questId, finalStats: newStats, score });
      return;
    }
    // Intrusive thought ~40% of the time
    if (Math.random() < 0.4) {
      const thoughtIdx = Math.floor(Math.random() * INTRUSIVE.length);
      setPhase({ kind: "scene", questId: phase.questId, sceneIdx: nextIdx, lastOutcome: choice.outcome, lastDelta: choice.delta });
      intrusiveTimerRef.current = window.setTimeout(() => {
        setPhase(p => p.kind === "scene" ? { kind: "intrusive", questId: p.questId, sceneIdx: p.sceneIdx, thoughtIdx } : p);
      }, 900);
    } else {
      setPhase({ kind: "scene", questId: phase.questId, sceneIdx: nextIdx, lastOutcome: choice.outcome, lastDelta: choice.delta });
    }
  }

  function resolveIntrusive(delta: Delta) {
    if (phase.kind !== "intrusive") return;
    const newStats = applyDelta(stats, delta);
    setStats(newStats);
    setQuakeKey(k => k + 1);
    const death = deathReason(newStats);
    if (death) {
      setPhase({ kind: "lose", questId: phase.questId, finalStats: newStats, reason: death });
      return;
    }
    setPhase({ kind: "scene", questId: phase.questId, sceneIdx: phase.sceneIdx });
  }

  useEffect(() => () => {
    if (intrusiveTimerRef.current) window.clearTimeout(intrusiveTimerRef.current);
  }, []);

  // Render
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-fuchsia-950/30 to-indigo-950 text-foreground" data-testid="page-dopamine-quest">
      <div className="max-w-3xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-4">
          <Link href="/">
            <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" data-testid="link-home">
              <ArrowLeft className="h-4 w-4" /> Home
            </Button>
          </Link>
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <span className="text-xs font-mono text-muted-foreground" data-testid="text-high-score">
              Best: {save.highScore}
            </span>
          </div>
        </div>

        <header className="text-center mb-6">
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight bg-gradient-to-r from-fuchsia-300 via-violet-300 to-sky-300 bg-clip-text text-transparent">
            DOPAMINE QUEST
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            A snack-sized RPG for adult ADHD brains. Pick a class. Survive a tiny mission. Try not to spiral.
          </p>
        </header>

        {phase.kind !== "menu" && phase.kind !== "class-pick" && (
          <StatBar stats={stats} quakeKey={quakeKey} />
        )}

        {phase.kind === "menu" && <MenuScreen save={save} onStart={() => setPhase({ kind: "class-pick" })} onContinue={() => setPhase({ kind: "quest-pick" })} hasClass={!!charClass} />}

        {phase.kind === "class-pick" && <ClassPicker onPick={startNewClass} />}

        {phase.kind === "quest-pick" && charClass && (
          <QuestPicker charClass={charClass} completed={save.completedQuests} onPick={startQuest} onChangeClass={() => setPhase({ kind: "class-pick" })} />
        )}

        {phase.kind === "scene" && (
          <SceneView
            quest={QUESTS.find(q => q.id === phase.questId)!}
            sceneIdx={phase.sceneIdx}
            lastOutcome={phase.lastOutcome}
            lastDelta={phase.lastDelta}
            onChoice={pickChoice}
          />
        )}

        {phase.kind === "intrusive" && (
          <IntrusivePopup
            thought={INTRUSIVE[phase.thoughtIdx]}
            onResolve={resolveIntrusive}
          />
        )}

        {phase.kind === "win" && (
          <WinScreen
            quest={QUESTS.find(q => q.id === phase.questId)!}
            finalStats={phase.finalStats}
            score={phase.score}
            onAgain={() => setPhase({ kind: "quest-pick" })}
          />
        )}

        {phase.kind === "lose" && (
          <LoseScreen
            quest={QUESTS.find(q => q.id === phase.questId)!}
            reason={phase.reason}
            onRetry={() => {
              if (charClass) {
                setStats(charClass.start);
                setPhase({ kind: "scene", questId: phase.questId, sceneIdx: 0 });
              }
            }}
            onMenu={() => setPhase({ kind: "quest-pick" })}
          />
        )}
      </div>
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────

function StatBar({ stats, quakeKey }: { stats: Stats; quakeKey: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4" key={quakeKey} data-testid="stat-bar">
      {(Object.keys(STAT_META) as StatKey[]).map(key => {
        const meta = STAT_META[key];
        const Icon = meta.icon;
        const value = stats[key];
        const danger = value <= 20 || (key === "chaos" && value >= 80);
        return (
          <div key={key} className={`rounded-xl border ${danger ? "border-rose-500/60 animate-pulse" : "border-border/40"} ${meta.bg} p-2.5`} data-testid={`stat-${key}`}>
            <div className="flex items-center gap-1.5 mb-1">
              <Icon className={`h-3.5 w-3.5 ${meta.color}`} />
              <span className={`text-[10px] uppercase tracking-wider font-semibold ${meta.color}`}>{meta.label}</span>
              <span className="text-[10px] text-muted-foreground ml-auto font-mono">{value}</span>
            </div>
            <Progress value={value} className="h-1.5" />
          </div>
        );
      })}
    </div>
  );
}

function MenuScreen({ save, onStart, onContinue, hasClass }: { save: Save; onStart: () => void; onContinue: () => void; hasClass: boolean }) {
  return (
    <Card className="border-fuchsia-500/30 bg-card/50 backdrop-blur">
      <CardContent className="p-6 space-y-4 text-center">
        <div className="text-6xl">🧠✨</div>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          Each quest is a 5-scene mission about ordinary life that your brain has decided is impossible. Make choices fast. Watch your stats. Don't spiral.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
          {hasClass && (
            <Button size="lg" onClick={onContinue} className="gap-2 bg-gradient-to-r from-fuchsia-500 to-violet-500 hover:opacity-90" data-testid="button-continue">
              <Zap className="h-4 w-4" /> Continue Quest
            </Button>
          )}
          <Button size="lg" variant={hasClass ? "outline" : "default"} onClick={onStart} className="gap-2" data-testid="button-new-game">
            <Dice5 className="h-4 w-4" /> {hasClass ? "Pick a New Class" : "Start New Game"}
          </Button>
        </div>
        {save.completedQuests.length > 0 && (
          <p className="text-xs text-muted-foreground pt-2" data-testid="text-completed">
            Quests beaten: {save.completedQuests.length} / {QUESTS.length} · High score: {save.highScore}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ClassPicker({ onPick }: { onPick: (c: CharClass) => void }) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Choose your brain</h2>
      <div className="grid sm:grid-cols-2 gap-3">
        {CLASSES.map(c => (
          <button
            key={c.id}
            onClick={() => onPick(c)}
            className="text-left rounded-xl border border-border/40 bg-card/50 hover:border-fuchsia-400/60 hover:bg-card/80 p-4 transition-all hover-elevate active-elevate-2"
            data-testid={`class-${c.id}`}
          >
            <div className="flex items-start gap-3">
              <div className="text-4xl">{c.emoji}</div>
              <div className="flex-1 min-w-0">
                <div className="font-bold text-base">{c.name}</div>
                <div className="text-[10px] text-fuchsia-300 uppercase tracking-wider mb-1">{c.vibe}</div>
                <p className="text-xs text-muted-foreground leading-snug">{c.pitch}</p>
                <div className="mt-2 flex items-center gap-1.5">
                  <Heart className="h-3 w-3 text-rose-400" />
                  <span className="text-[10px] text-muted-foreground italic">{c.perk}</span>
                </div>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function QuestPicker({ charClass, completed, onPick, onChangeClass }: { charClass: CharClass; completed: string[]; onPick: (q: Quest) => void; onChangeClass: () => void }) {
  return (
    <div className="space-y-3">
      <Card className="bg-card/50 border-violet-500/30">
        <CardContent className="p-3 flex items-center gap-3">
          <div className="text-3xl">{charClass.emoji}</div>
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-sm">{charClass.name}</div>
            <div className="text-[10px] text-muted-foreground italic">{charClass.perk}</div>
          </div>
          <Button size="sm" variant="ghost" onClick={onChangeClass} className="text-xs gap-1" data-testid="button-change-class">
            <RefreshCw className="h-3 w-3" /> Switch
          </Button>
        </CardContent>
      </Card>

      <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider pt-2">Pick a quest</h2>
      <div className="grid sm:grid-cols-2 gap-3">
        {QUESTS.map(q => {
          const Icon = q.icon;
          const beat = completed.includes(q.id);
          return (
            <button
              key={q.id}
              onClick={() => onPick(q)}
              className="text-left rounded-xl border border-border/40 bg-card/50 hover:border-fuchsia-400/60 p-4 transition-all hover-elevate active-elevate-2 relative"
              data-testid={`quest-${q.id}`}
            >
              {beat && (
                <Badge variant="default" className="absolute top-2 right-2 bg-amber-500/30 text-amber-300 border-amber-500/40 text-[9px]">
                  <Trophy className="h-2.5 w-2.5 mr-1" /> Beaten
                </Badge>
              )}
              <Icon className="h-6 w-6 text-fuchsia-400 mb-2" />
              <div className="font-bold text-sm">{q.title}</div>
              <p className="text-xs text-muted-foreground mt-1 leading-snug">{q.blurb}</p>
              <div className="text-[10px] text-muted-foreground/70 mt-2 font-mono">{q.scenes.length} scenes</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SceneView({ quest, sceneIdx, lastOutcome, lastDelta, onChoice }: {
  quest: Quest; sceneIdx: number; lastOutcome?: string; lastDelta?: Delta; onChoice: (c: Choice) => void;
}) {
  const scene = quest.scenes[sceneIdx];
  const Icon = quest.icon;
  return (
    <div className="space-y-4" data-testid={`scene-${quest.id}-${sceneIdx}`}>
      <Card className="border-fuchsia-500/30 bg-card/60 backdrop-blur">
        <CardContent className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <Icon className="h-4 w-4 text-fuchsia-400" />
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono">
              {quest.title} · Scene {sceneIdx + 1} / {quest.scenes.length}
            </span>
          </div>
          <h2 className="font-bold text-lg mb-2">{scene.title}</h2>
          <p className="text-sm leading-relaxed text-foreground/90">{scene.text}</p>

          {lastOutcome && (
            <div className="mt-4 pt-4 border-t border-border/30">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Previous: that worked out like…</div>
              <p className="text-xs italic text-muted-foreground">{lastOutcome}</p>
              {lastDelta && <DeltaChips delta={lastDelta} />}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="space-y-2">
        {scene.choices.map((c, i) => (
          <button
            key={i}
            onClick={() => onChoice(c)}
            className="w-full text-left rounded-xl border border-border/40 bg-card/40 hover:border-fuchsia-400/60 hover:bg-card/70 p-3.5 transition-all hover-elevate active-elevate-2 group"
            data-testid={`choice-${i}`}
          >
            <div className="flex items-start gap-3">
              <div className="h-7 w-7 rounded-lg bg-fuchsia-500/20 text-fuchsia-300 flex items-center justify-center font-bold text-sm shrink-0 group-hover:bg-fuchsia-500/40">
                {String.fromCharCode(65 + i)}
              </div>
              <span className="text-sm font-medium leading-snug">{c.text}</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function DeltaChips({ delta }: { delta: Delta }) {
  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {(Object.keys(delta) as StatKey[]).map(k => {
        const v = delta[k] ?? 0;
        if (v === 0) return null;
        const meta = STAT_META[k];
        const Icon = meta.icon;
        const positive = v > 0;
        return (
          <span key={k} className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md font-mono ${positive ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"}`} data-testid={`delta-${k}`}>
            <Icon className="h-3 w-3" />
            {meta.label} {positive ? "+" : ""}{v}
          </span>
        );
      })}
    </div>
  );
}

function IntrusivePopup({ thought, onResolve }: {
  thought: typeof INTRUSIVE[number];
  onResolve: (delta: Delta) => void;
}) {
  return (
    <Card className="border-orange-500/60 bg-orange-950/30 backdrop-blur animate-in fade-in slide-in-from-bottom-4" data-testid="intrusive-thought">
      <CardContent className="p-4">
        <div className="flex items-center gap-2 mb-2">
          <Coffee className="h-4 w-4 text-orange-400 animate-bounce" />
          <span className="text-[10px] uppercase tracking-wider text-orange-300 font-bold">Intrusive Thought</span>
        </div>
        <p className="text-sm font-medium mb-3">{thought.text}</p>
        <div className="flex gap-2">
          <Button onClick={() => onResolve(thought.yes.delta)} className="flex-1 bg-orange-500/30 hover:bg-orange-500/50 text-orange-100 border-orange-500/60 border" data-testid="button-intrusive-yes">
            {thought.yes.label}
          </Button>
          <Button onClick={() => onResolve(thought.no.delta)} variant="outline" className="flex-1" data-testid="button-intrusive-no">
            {thought.no.label}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function WinScreen({ quest, finalStats, score, onAgain }: {
  quest: Quest; finalStats: Stats; score: number; onAgain: () => void;
}) {
  return (
    <Card className="border-emerald-500/60 bg-gradient-to-br from-emerald-950/40 to-fuchsia-950/30 backdrop-blur" data-testid="win-screen">
      <CardContent className="p-6 text-center space-y-4">
        <div className="text-6xl animate-bounce">🏆</div>
        <h2 className="text-2xl font-black bg-gradient-to-r from-emerald-300 to-fuchsia-300 bg-clip-text text-transparent">
          QUEST COMPLETE
        </h2>
        <p className="text-sm text-foreground/80 max-w-md mx-auto italic">"{quest.win}"</p>
        <div className="bg-card/50 rounded-xl p-3 inline-block">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Final Score</div>
          <div className="text-3xl font-black font-mono text-amber-300" data-testid="text-final-score">{score}</div>
        </div>
        <div className="grid grid-cols-4 gap-2 max-w-md mx-auto">
          {(Object.keys(STAT_META) as StatKey[]).map(k => {
            const meta = STAT_META[k];
            const Icon = meta.icon;
            return (
              <div key={k} className="text-center">
                <Icon className={`h-4 w-4 mx-auto ${meta.color}`} />
                <div className="text-xs font-mono mt-1">{finalStats[k]}</div>
                <div className="text-[9px] text-muted-foreground uppercase">{meta.label}</div>
              </div>
            );
          })}
        </div>
        <Button size="lg" onClick={onAgain} className="gap-2 bg-gradient-to-r from-fuchsia-500 to-emerald-500" data-testid="button-play-again">
          <Sparkles className="h-4 w-4" /> Pick another quest
        </Button>
      </CardContent>
    </Card>
  );
}

function LoseScreen({ quest, reason, onRetry, onMenu }: {
  quest: Quest; reason: { stat: StatKey; line: string }; onRetry: () => void; onMenu: () => void;
}) {
  const meta = STAT_META[reason.stat];
  return (
    <Card className="border-rose-500/60 bg-gradient-to-br from-rose-950/40 to-slate-950 backdrop-blur" data-testid="lose-screen">
      <CardContent className="p-6 text-center space-y-4">
        <Skull className="h-16 w-16 mx-auto text-rose-400" />
        <h2 className="text-2xl font-black text-rose-300">YOU SPIRALED</h2>
        <Badge variant="outline" className={`${meta.color} border-current`}>
          Cause: {meta.label}
        </Badge>
        <p className="text-sm text-foreground/80 max-w-md mx-auto italic">"{reason.line}"</p>
        <p className="text-xs text-muted-foreground">Quest: {quest.title}</p>
        <div className="flex gap-2 justify-center pt-2">
          <Button onClick={onRetry} className="gap-2 bg-rose-500/30 hover:bg-rose-500/50 border-rose-500/60 border text-rose-100" data-testid="button-retry">
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
          <Button onClick={onMenu} variant="outline" className="gap-2" data-testid="button-back-menu">
            <Moon className="h-4 w-4" /> Different quest
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
