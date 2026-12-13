/**
 * Curated Wavelength-style spectrum cards.
 * Each card represents a Left <-> Right continuum on the dial (0 to 100).
 */
export const SPECTRUM_CARDS = [
  // Classic & Everyday
  { id: 'c001', left: 'Cold', right: 'Hot', category: 'Classic' },
  { id: 'c002', left: 'Rough', right: 'Smooth', category: 'Classic' },
  { id: 'c003', left: 'Boring', right: 'Exciting', category: 'Classic' },
  { id: 'c004', left: 'Cheap', right: 'Expensive', category: 'Classic' },
  { id: 'c005', left: 'Soft', right: 'Hard', category: 'Classic' },
  { id: 'c006', left: 'Quiet', right: 'Loud', category: 'Classic' },
  { id: 'c007', left: 'Light', right: 'Heavy', category: 'Classic' },
  { id: 'c008', left: 'Weak', right: 'Strong', category: 'Classic' },
  { id: 'c009', left: 'Ugly', right: 'Beautiful', category: 'Classic' },
  { id: 'c010', left: 'Simple', right: 'Complicated', category: 'Classic' },
  { id: 'c011', left: 'Safe', right: 'Dangerous', category: 'Classic' },
  { id: 'c012', left: 'Clean', right: 'Messy', category: 'Classic' },
  { id: 'c013', left: 'Rare', right: 'Common', category: 'Classic' },
  { id: 'c014', left: 'Slow', right: 'Fast', category: 'Classic' },
  { id: 'c015', left: 'Dry', right: 'Wet', category: 'Classic' },
  { id: 'c016', left: 'Tiny', right: 'Gigantic', category: 'Classic' },
  { id: 'c017', left: 'Ancient', right: 'Futuristic', category: 'Classic' },
  { id: 'c018', left: 'Useless', right: 'Essential', category: 'Classic' },
  { id: 'c019', left: 'Temporary', right: 'Permanent', category: 'Classic' },
  { id: 'c020', left: 'Relaxing', right: 'Stressful', category: 'Classic' },

  // Food & Drink
  { id: 'f001', left: 'Bad Pizza Topping', right: 'Elite Pizza Topping', category: 'Food' },
  { id: 'f002', left: 'Breakfast Food', right: 'Dinner Food', category: 'Food' },
  { id: 'f003', left: 'Healthy', right: 'Unhealthy', category: 'Food' },
  { id: 'f004', left: 'Bland', right: 'Flavor Explosion', category: 'Food' },
  { id: 'f005', left: 'Snack', right: 'Full Meal', category: 'Food' },
  { id: 'f006', left: 'Tastes Cheap', right: 'Michelin Star', category: 'Food' },
  { id: 'f007', left: 'Messy to Eat', right: 'Neat to Eat', category: 'Food' },
  { id: 'f008', left: 'Sweet', right: 'Savory', category: 'Food' },
  { id: 'f009', left: 'Overrated Drink', right: 'Goated Drink', category: 'Food' },
  { id: 'f010', left: 'Eat Cold', right: 'Eat Piping Hot', category: 'Food' },
  { id: 'f011', left: 'Kids Menu', right: 'Acquired Taste', category: 'Food' },
  { id: 'f012', left: 'Crunchy', right: 'Chewy', category: 'Food' },
  { id: 'f013', left: 'Road Trip Snack', right: 'Movie Theater Snack', category: 'Food' },
  { id: 'f014', left: 'Easy to Cook', right: 'MasterChef Level', category: 'Food' },
  { id: 'f015', left: 'Midnight Craving', right: 'Sunday Brunch', category: 'Food' },

  // Vibes & Personality
  { id: 'v001', left: 'Introvert Activity', right: 'Extrovert Activity', category: 'Vibes' },
  { id: 'v002', left: 'Green Flag', right: 'Red Flag', category: 'Vibes' },
  { id: 'v003', left: 'Guilty Pleasure', right: 'Openly Proud Of', category: 'Vibes' },
  { id: 'v004', left: 'Cringe', right: 'Cool', category: 'Vibes' },
  { id: 'v005', left: 'Chaotic', right: 'Orderly', category: 'Vibes' },
  { id: 'v006', left: 'Main Character Energy', right: 'NPC Energy', category: 'Vibes' },
  { id: 'v007', left: 'Wholesome', right: 'Unhinged', category: 'Vibes' },
  { id: 'v008', left: 'Cozy', right: 'Electric', category: 'Vibes' },
  { id: 'v009', left: 'Childish', right: 'Mature', category: 'Vibes' },
  { id: 'v010', left: 'Low Effort', right: 'Tryhard', category: 'Vibes' },
  { id: 'v011', left: 'Polite Lie', right: 'Brutal Honesty', category: 'Vibes' },
  { id: 'v012', left: 'Good Text Back', right: 'Leaves You on Read', category: 'Vibes' },
  { id: 'v013', left: 'Forgivable', right: 'Unforgivable', category: 'Vibes' },
  { id: 'v014', left: 'Morning Person', right: 'Night Owl', category: 'Vibes' },
  { id: 'v015', left: 'Overthinker', right: 'No Thoughts Just Vibes', category: 'Vibes' },
  { id: 'v016', left: 'Bad Habit', right: 'Power Move', category: 'Vibes' },
  { id: 'v017', left: 'Awkward Silence', right: 'Comfortable Silence', category: 'Vibes' },
  { id: 'v018', left: 'Normal Pet', right: 'Weird Pet', category: 'Vibes' },
  { id: 'v019', left: 'Bad First Date', right: 'Dream First Date', category: 'Vibes' },
  { id: 'v020', left: 'Forgettable', right: 'Iconic', category: 'Vibes' },

  // Pop Culture & Entertainment
  { id: 'p001', left: 'Overrated', right: 'Underrated', category: 'Culture' },
  { id: 'p002', left: 'Bad Movie', right: 'Masterpiece', category: 'Culture' },
  { id: 'p003', left: 'Useless Superpower', right: 'Overpowered', category: 'Culture' },
  { id: 'p004', left: 'Hero', right: 'Villain', category: 'Culture' },
  { id: 'p005', left: '80s Vibe', right: '2020s Vibe', category: 'Culture' },
  { id: 'p006', left: 'One-Hit Wonder', right: 'Legend', category: 'Culture' },
  { id: 'p007', left: 'Indie Gem', right: 'Blockbuster', category: 'Culture' },
  { id: 'p008', left: 'Background Noise', right: 'Must-Watch', category: 'Culture' },
  { id: 'p009', left: 'Sad Song', right: 'Hype Song', category: 'Culture' },
  { id: 'p010', left: 'Fiction', right: 'Non-Fiction', category: 'Culture' },
  { id: 'p011', left: 'Scary', right: 'Funny', category: 'Culture' },
  { id: 'p012', left: 'Needs a Sequel', right: 'Should Have Stopped', category: 'Culture' },
  { id: 'p013', left: 'Niche', right: 'Mainstream', category: 'Culture' },
  { id: 'p014', left: 'Video Game Skill', right: 'Real Life Skill', category: 'Culture' },
  { id: 'p015', left: 'Nostalgic', right: 'Dated', category: 'Culture' },

  // Fun Debates & Hypotheticals
  { id: 'd001', left: 'Skill', right: 'Luck', category: 'Debate' },
  { id: 'd002', left: 'Nature', right: 'Nurture', category: 'Debate' },
  { id: 'd003', left: 'Art', right: 'Science', category: 'Debate' },
  { id: 'd004', left: 'Work', right: 'Play', category: 'Debate' },
  { id: 'd005', left: 'Want', right: 'Need', category: 'Debate' },
  { id: 'd006', left: 'Trashy', right: 'Classy', category: 'Debate' },
  { id: 'd007', left: 'Tacky', right: 'Timeless', category: 'Debate' },
  { id: 'd008', left: 'Bad Gift', right: 'Best Gift Ever', category: 'Debate' },
  { id: 'd009', left: 'Worth Waiting For', right: 'Instant Gratification', category: 'Debate' },
  { id: 'd010', left: 'Worst Chore', right: 'Oddly Satisfying Chore', category: 'Debate' },
  { id: 'd011', left: 'Tourist Trap', right: 'Hidden Gem', category: 'Debate' },
  { id: 'd012', left: 'Bad Excuse', right: 'Valid Excuse', category: 'Debate' },
  { id: 'd013', left: 'Money Can Buy', right: 'Priceless', category: 'Debate' },
  { id: 'd014', left: 'Weird Flex', right: 'Legit Flex', category: 'Debate' },
  { id: 'd015', left: 'Easy to Learn', right: 'Hard to Master', category: 'Debate' },
  { id: 'd016', left: 'Bad Tattoo Idea', right: 'Sick Tattoo Idea', category: 'Debate' },
  { id: 'd017', left: 'Looks Expensive', right: 'Actually Expensive', category: 'Debate' },
  { id: 'd018', left: 'Overpriced', right: 'Steal', category: 'Debate' },
  { id: 'd019', left: 'Harmless Prank', right: 'Starts a War', category: 'Debate' },
  { id: 'd020', left: 'Dumb Luck', right: '4D Chess', category: 'Debate' },

  // Places, Objects & Scenarios
  { id: 's001', left: 'Terrible Vacation', right: 'Dream Vacation', category: 'World' },
  { id: 's002', left: 'Small Talk Topic', right: 'Deep Talk Topic', category: 'World' },
  { id: 's003', left: 'Worst Place to Nap', right: 'Best Place to Nap', category: 'World' },
  { id: 's004', left: 'Useless App', right: 'Can\'t Live Without App', category: 'World' },
  { id: 's005', left: 'Impulse Buy', right: 'Researched for Months', category: 'World' },
  { id: 's006', left: 'Winter Thing', right: 'Summer Thing', category: 'World' },
  { id: 's007', left: 'Urban', right: 'Rural', category: 'World' },
  { id: 's008', left: 'Smells Terrible', right: 'Smells Amazing', category: 'World' },
  { id: 's009', left: 'Looks Fragile', right: 'Indestructible', category: 'World' },
  { id: 's010', left: 'Worst Supervillain Base', right: 'Best Supervillain Base', category: 'World' },
  { id: 's011', left: 'Bad Costume', right: 'Wins the Contest', category: 'World' },
  { id: 's012', left: 'Terrible Icebreaker', right: 'Great Icebreaker', category: 'World' },
  { id: 's013', left: 'Weird Alone', right: 'Weird in Public', category: 'World' },
  { id: 's014', left: 'Better in Theory', right: 'Better in Practice', category: 'World' },
  { id: 's015', left: 'Short-Lived Trend', right: 'Here to Stay', category: 'World' },
  { id: 's016', left: 'Frowned Upon', right: 'Encouraged', category: 'World' },
  { id: 's017', left: 'Needs Luck', right: 'Needs Preparation', category: 'World' },
  { id: 's018', left: 'Unspoken Rule', right: 'Written Law', category: 'World' },
  { id: 's019', left: 'Bad Ringtone', right: 'Iconic Ringtone', category: 'World' },
  { id: 's020', left: 'Worst Roommate', right: 'Dream Roommate', category: 'World' }
];

/**
 * Draw a random card from SPECTRUM_CARDS avoiding recently used card IDs.
 */
export function drawRandomCard(usedIds = new Set()) {
  const available = SPECTRUM_CARDS.filter((c) => !usedIds.has(c.id));
  const pool = available.length > 0 ? available : SPECTRUM_CARDS;
  const idx = Math.floor(Math.random() * pool.length);
  return { ...pool[idx] };
}
