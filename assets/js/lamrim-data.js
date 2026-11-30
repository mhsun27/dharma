// Text for the Lam Rim walk. Draft wording, written as a paraphrase — edit freely.
// Station order is the walking order; `room` groups stations behind each door.
// The Diamond Way stations (room "diamond") stay deliberately brief: outline only.
window.LAMRIM = {
  credit: 'The structure of this path follows Geshe Michael Roach’s teaching “The Mandala of the Steps to Enlightenment” (Asian Classics Institute, 1999), based on Je Tsongkapa’s Source of All My Good. The words here are my own.',
  intro: 'The stages of the path to awakening, laid out as a building you walk through — from a dark forest, across a river, through rooms that grow larger and brighter, to an open courtyard at the centre.',

  stations: [
    {
      id: 'river', room: 'approach', scope: 'The approach', verse: 'Verse 1',
      title: 'The guide on the far bank',
      body: [
        'Every path starts with someone who has walked it before. Across the water, a guide is waiting.',
        'In this tradition the teacher comes first, because everything after depends on learning from someone who knows the way. Picture them however helps you most — and picture them kindly, without judging by appearances.'
      ],
      reflection: 'Who has guided you so far, perhaps without your noticing?'
    },
    {
      id: 'boat', room: 'approach', scope: 'The approach', verse: 'Verse 2',
      title: 'The boat',
      body: [
        'This boat is your life as it is right now: a body that works, a mind that can think clearly, some time, and enough curiosity to be here.',
        'Conditions like these are rare, and they don’t last. The point isn’t to feel lucky — it’s to use them while you have them.'
      ],
      reflection: 'Which of your good conditions would you miss most if it were gone?',
      hint: 'Walk to the water\u2019s edge to step in'
    },
    {
      id: 'coffin', room: 'lesser', scope: 'Lesser scope', verse: 'Verses 3–4',
      title: 'The coffin',
      body: [
        'A glass-topped coffin. Look in, and the face is your own.',
        'Death is certain; its timing is not. The question here is simple: if today were the last day, is this how you’d want to spend it? Not to frighten — to let go of what doesn’t matter.'
      ],
      reflection: 'If you knew you would die tonight, what would you stop doing today?'
    },
    {
      id: 'fire', room: 'lesser', scope: 'Lesser scope', verse: 'Verses 3–4',
      title: 'The fire',
      body: [
        'Under the glass lie the things you regret, small and crawling. Carry them here and let them burn.',
        'Actions bring results that match them: kindness brings kindness, harm brings harm, and neither simply fades away. Honest regret and a clear resolve are how old harm is cleared.'
      ],
      reflection: 'What would you like to put into the fire?'
    },
    {
      id: 'robe', room: 'lesser', scope: 'Lesser scope', verse: 'Verses 3–4',
      title: 'The robe',
      body: [
        'The good you’ve done becomes jewels on a robe. Put it on.',
        'Refuge isn’t a hiding place; it’s understanding. When someone is unkind, you can choose not to answer in kind — “okay, how do we fix this?” That choice is the protection.'
      ],
      reflection: 'Where could you choose not to react this week?'
    },
    {
      id: 'windows', room: 'medium', scope: 'Medium scope', verse: 'Verse 5',
      title: 'The hallway of windows',
      body: [
        'Through each window, something lovely — and the same thing, years from now.',
        'The good things in life wear out as we enjoy them. Seeing this isn’t meant to make us sad; it turns our wish toward something that lasts.'
      ],
      reflection: 'What are you spending like fuel that you could invest instead?'
    },
    {
      id: 'mirrors', room: 'medium', scope: 'Medium scope', verse: 'Verse 6',
      title: 'The room of mirrors',
      body: [
        'Mirrors on every wall, and small glass figures on the floor. Move carefully.',
        'What we meet reflects what we’ve done, so the real work is in our own actions. Ethics here means care with small things — watching the mind the way you’d carry a bowl filled to the brim.'
      ],
      reflection: 'Which small, repeated habit shapes your days the most?'
    },
    {
      id: 'incense', room: 'great', scope: 'Great scope', verse: 'Verse 7',
      title: 'The incense',
      body: [
        'Light the incense and let it fill the room.',
        'This is bodhichitta: wanting to become fully awake, not for yourself alone but so you can help everyone. Each practice on these six walls only becomes a perfection when this scent is in the air.'
      ],
      reflection: 'Who would you most want to be able to help?'
    },
    {
      id: 'giving', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 8',
      title: 'Giving',
      body: [
        'A gift wrapped in white with a red ribbon. Inside: something material, a promise of safety, some love, and a few words of wisdom — the four kinds of giving.'
      ],
      reflection: 'Which kind of giving comes easily to you, and which doesn’t?'
    },
    {
      id: 'ethics', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 8',
      title: 'Ethics',
      body: [
        'A small tree, carefully tended. Its roots, trunk and branches are the commitments we keep, from basic decency up to the deepest vows.'
      ],
      reflection: 'Which commitment of yours most needs tending?'
    },
    {
      id: 'patience', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 8',
      title: 'Not getting angry',
      body: [
        'A still pool edged with moss. Patience here means catching the surge of anger before it carries you away — and staying as clear as this water.'
      ],
      reflection: 'What reliably makes the water ripple for you?'
    },
    {
      id: 'joy', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 8',
      title: 'Joyful effort',
      body: [
        'A bright window, children playing outside. Effort on this path is meant to be light, even delighted — joy in doing good.'
      ],
      reflection: 'When does doing good feel like play for you?'
    },
    {
      id: 'concentration', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 9',
      title: 'Concentration',
      body: [
        'A microscope with a small tag: “use me one hour a day.”',
        'Calm, steady attention is a tool, not a goal. The mind has to settle like still water before it can reflect anything clearly.'
      ],
      reflection: 'Where in your day could an hour of stillness fit?'
    },
    {
      id: 'wisdom', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 9',
      title: 'Wisdom',
      body: [
        'Place the diamond under the microscope.',
        'Wisdom is seeing how things really are — free of the fixed nature we project onto them. Even a clear glimpse changes the rest of the path.'
      ],
      reflection: 'What do you see differently when you look more closely?'
    },
    {
      id: 'palace', room: 'diamond', scope: 'The Diamond Way', verse: 'Verse 10',
      title: 'The crystal hall',
      body: [
        'A round hall of light. At its centre sits a teacher you have known and trusted for many years.',
        'Here the deeper practices are opened: four seeds are planted, and the commitments that protect them are given. This part of the path is taught in person, after the right preparation — so here it stays an outline.'
      ]
    },
    {
      id: 'book', room: 'diamond', scope: 'The Diamond Way', verse: 'Verse 11',
      title: 'The book of commitments',
      body: ['Commitments taken at the threshold, kept with care.']
    },
    {
      id: 'lamps', room: 'diamond', scope: 'The Diamond Way', verse: 'Verse 12',
      title: 'Four lamps',
      body: ['Four lamps for four long retreats.']
    },
    {
      id: 'stages', room: 'diamond', scope: 'The Diamond Way', verse: 'Verse 12',
      title: 'Two archways',
      body: ['Two stages of inner practice: learning to see the world as pure, and the subtle work that completes it.']
    },
    {
      id: 'fountain', room: 'centre', scope: 'The courtyard', verse: 'Verses 13–14',
      title: 'The courtyard',
      body: [
        'Open sky, warm stone, the sound of water. Rest here.',
        'This is where the whole walk was leading: a mind with no anger, clear and kind, able to help wherever it’s needed.',
        'Before leaving, a wish — that our teachers stay well, that good companions surround us, and that we meet this path again.'
      ],
      reflection: 'What will you carry back with you?'
    }
  ]
};
