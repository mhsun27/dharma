// Text for the Lam Rim walk. My own paraphrase.
// Station order is the walking order; `room` groups stations behind each door.
// The Diamond Way stations (room "diamond") stay deliberately brief: outline only.
window.LAMRIM = {
  credit: 'The structure of this path follows Geshe Michael Roach’s teaching “The Mandala of the Steps to Enlightenment” (Asian Classics Institute, 1999), based on Je Tsongkapa’s Source of All My Good. The words here are my own.',
  intro: 'Get ready to walk the stages of the path to enlightenment.',

  stations: [
    {
      id: 'river', room: 'approach', scope: 'The approach', verse: 'Verse 1',
      title: 'The guide on the far bank',
      body: [
        'With any kind of learning, we need a teacher or someone who knows the path well. We have encountered many different teachers, sometimes without even noticing them, as we grew up and became who we are today. The same is true of the path to enlightenment. We cannot get enlightened on our own, without a personal guide or teacher.',
        'Visualize someone you consider a teacher waiting on the riverbank. They are delighted to see you and will guide you along the path to enlightenment.'
      ]
    },
    {
      id: 'boat', room: 'approach', scope: 'The approach', verse: 'Verse 2',
      title: 'The boat',
      body: [
        'This boat is your life as it is right now: a body that works, a mind that can think clearly, some time, and enough curiosity to be here.',
        'Conditions like these are rare, and they don’t last. One day the boat will fall apart, so let’s use these conditions while we have them to get as far as we can.'
      ],
      hint: 'Walk to the water’s edge to step in'
    },
    {
      id: 'coffin', room: 'lesser', scope: 'Lesser scope', verse: 'Verses 3–4',
      title: 'The coffin',
      body: [
        'A glass-topped coffin. Look in, and the face is your own.',
        'Death is the only certain thing in this life, and we have no idea when that date will fall. If today were the last day, is this how you’d want to spend it? Perhaps this can be a wake-up call that pushes us to do what is truly important, such as investigating the cause of and solution to suffering.'
      ]
    },
    {
      id: 'fire', room: 'lesser', scope: 'Lesser scope', verse: 'Verses 3–4',
      title: 'The fire',
      body: [
        'Under the glass lie the things you regret, small and crawling. Carry them here and let them burn.',
        'Actions bring results that match them: kindness brings kindness, harm brings harm, and neither simply fades away. We can start clearing old harm through honest regret and a clear resolve.'
      ]
    },
    {
      id: 'robe', room: 'lesser', scope: 'Lesser scope', verse: 'Verses 3–4',
      title: 'The robe',
      body: [
        'The good you’ve done becomes jewels on a robe. Put it on.',
        'Refuge isn’t a hiding place; it’s understanding. When someone is unkind, instead of responding with anger, you can ask, “Okay, how do we fix this?” Being able to free yourself from that old pattern is one of the first steps toward ending your suffering.'
      ]
    },
    {
      id: 'windows', room: 'medium', scope: 'Medium scope', verse: 'Verse 5',
      title: 'The hallway of windows',
      body: ['Your friends, your family, your treasured things, and even your own body. The good things in life wear out as we enjoy them. We have to let go of the things we are attached to in this life.']
    },
    {
      id: 'mirrors', room: 'medium', scope: 'Medium scope', verse: 'Verse 6',
      title: 'The room of mirrors',
      body: ['The room of mirrors is just like our reality, because we are only seeing the world through the filters of our own mind. Everything we see is merely a projection that comes from impressions in our own mind, planted by how we have treated others in the past. If this is true, we need to change our actions to change our perception of the world.']
    },
    {
      id: 'incense', room: 'great', scope: 'Great scope', verse: 'Verse 7',
      title: 'The incense',
      body: [
        'Light the incense and let it fill the room.',
        'This scent is bodhichitta: the wish to become enlightened so that we can help every living being, not just ourselves. The six practices in this room only become perfections when we do them with this wish in mind.'
      ]
    },
    {
      id: 'giving', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 8',
      title: 'Giving',
      body: ['A gift wrapped in white with a red ribbon. Inside are the four kinds of giving: material things, a sense of safety, love, and the teachings themselves. Whatever we give to others plants a seed for us to receive the same in the future.']
    },
    {
      id: 'ethics', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 8',
      title: 'Ethics',
      body: ['A small tree that needs care every day. Ethics means keeping our commitments, from simply not harming others up to the deepest vows. Like a tree, they only grow strong if we look after them.']
    },
    {
      id: 'patience', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 8',
      title: 'Not getting angry',
      body: ['A still pool edged with moss. Anger is one of the most destructive emotions, because a moment of it can wipe out much of the good we have done. Patience means catching anger before it carries us away, so the mind stays as clear as this water.']
    },
    {
      id: 'joy', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 8',
      title: 'Joyful effort',
      body: ['A bright window with children playing outside. Nobody has to push children to play. Effort on this path should feel the same: not forcing ourselves, but enjoying doing good.']
    },
    {
      id: 'concentration', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 9',
      title: 'Concentration',
      body: [
        'A microscope with a small tag: “use me one hour a day.”',
        'Before the mind can see anything clearly, it has to be calm and steady, like still water. That is why we practice concentration every day, even if only for a short time.'
      ]
    },
    {
      id: 'wisdom', room: 'great', scope: 'Great scope · the six perfections', verse: 'Verse 9',
      title: 'Wisdom',
      body: [
        'Place the diamond under the microscope.',
        'Wisdom means seeing how things really are. Nothing has a fixed or inherent nature of its own. Things appear the way they do because of the impressions in our own mind, as we saw in the room of mirrors. Seeing this clearly, even once, changes the whole path.'
      ]
    },
    {
      id: 'palace', room: 'diamond', scope: 'The Diamond Way', verse: 'Verse 10',
      title: 'The crystal hall',
      body: [
        'A round hall of light. At its centre sits a teacher you have known and trusted for many years.',
        'Here the teacher opens the deeper practices. Four seeds are planted, and we take commitments to protect them. These practices are taught in person, after the right preparation, so here we only give an outline.'
      ]
    },
    {
      id: 'book', room: 'diamond', scope: 'The Diamond Way', verse: 'Verse 11',
      title: 'The book of commitments',
      body: ['A book of the commitments we take when we enter these practices. We keep them with care.']
    },
    {
      id: 'lamps', room: 'diamond', scope: 'The Diamond Way', verse: 'Verse 12',
      title: 'Four lamps',
      body: ['Four lamps, one for each of the four long retreats on this part of the path.']
    },
    {
      id: 'stages', room: 'diamond', scope: 'The Diamond Way', verse: 'Verse 12',
      title: 'Two archways',
      body: ['Two archways for the two stages of inner practice. In the first, we learn to see the world as pure. In the second, we complete that work at a subtler level.']
    },
    {
      id: 'fountain', room: 'centre', scope: 'The courtyard', verse: 'Verses 13–14',
      title: 'The courtyard',
      body: [
        'Open sky, warm stone, the sound of water. Rest here.',
        'This is where the whole walk was leading: a mind completely free of anger, clear and kind, able to help others wherever it is needed.',
        'Before we leave, we make a wish: that our teachers stay well, that good friends surround us, and that we meet this path again in every life.'
      ]
    }
  ]
};
