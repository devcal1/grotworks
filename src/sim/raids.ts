/** What is asked of a crew on the flying wing's board. Every landmark pays by itself, whoever wanted it. A job pays on top, if it is done and she is brought back. */
import { LANDMARKS } from './city.ts';
import type { Plane } from './raid.ts';

export interface Raid {
  title: string; ask: string; from: string; pay: number;
  /** Which of LANDMARKS it is about, if it is only one. */
  mark?: number;
  done: (is: Pick<Plane, 'downs' | 'sunk'>) => boolean;
}
const fell = (key: (typeof LANDMARKS)[number]['key']) => {
  const mark = LANDMARKS.findIndex((m) => m.key === key);
  return { mark, done: ({ downs }: Pick<Plane, 'downs'>) => downs.some((d) => d.mark === mark) };
};
/** Three to begin with, three that want more care, and three that want a good crew. */
export const RAIDS: Raid[] = [
  { title: 'The Grand Opening', ask: 'Any landmark in Grand Pompington. Leave them something to remember us by.', from: 'A Well-wisher', pay: 60, done: ({ downs }) => downs.length > 0 },
  { title: 'Extra mature', ask: 'The cheese vaults. They said mine was not fit for mice. Let us see how theirs travels.', from: 'A cheesemonger', pay: 80, ...fell('cheese') },
  { title: 'A poor likeness', ask: "The Duke's statue. I was told there would be two of us on that horse.", from: "The Duke's brother", pay: 80, ...fell('statue') },
  { title: 'Time, please', ask: 'The clock tower. It strikes every quarter of an hour, all night, and it is slow.', from: 'Somebody very tired', pay: 90, ...fell('clock') },
  { title: 'One big one', ask: 'The fireworks factory. They only ever let off a few at a time. Such a waste.', from: 'An enthusiast', pay: 90, ...fell('fireworks') },
  { title: 'Final demand', ask: 'The gasworks. They cut me off, so I am cutting them off. All four tanks.', from: 'A former customer', pay: 90, ...fell('gasworks') },
  { title: 'Closed shop', ask: 'The Guildhall. No goblins, it says over the door. Only the Special will do, and it wants two of you to set it.', from: 'The Goblins\' Guild', pay: 150, ...fell('guildhall') },
  { title: 'Three before tea', ask: 'Any three landmarks, in one flight. I have a bet on, and the other fellow is a gnome.', from: 'A sporting gentleman', pay: 140, done: ({ downs }) => downs.length > 2 },
  { title: 'Shocking manners', ask: 'The Decorum, the gnomes\' airship. It waits for you on the way home. Burst all three of its gas bags.', from: 'Several other pilots', pay: 130, done: ({ sunk }) => sunk },
];
/** What is pinned to the board after so many trips: one of each sort. */
export const raidsAfter = (trips: number): number[] => [trips % 3, 3 + ((trips + Math.floor(trips / 3)) % 3), 6 + ((trips + Math.floor(trips / 3) * 2) % 3)];
