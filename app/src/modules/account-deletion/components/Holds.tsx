import type { IconName } from '@/components/ui';
import { Room, RoomItem, Rooms, type DoorState } from '@/modules/accounts/components';

export type Reader = 'you' | 'sent' | 'company' | 'members' | 'anyone';

/** One kind of thing Rolish holds about a person. */
export interface Held {
  icon: IconName;
  title: string;
  /** "3 sent, 1 draft". Null: nothing yet. Empty: not counted here. */
  count: string | null;
  reads: Reader;
  href: string;
}

const ROOMS: { door: DoorState; reads: Reader[]; title: string; text: string }[] = [
  {
    door: 'shut',
    reads: ['you'],
    title: 'Only you',
    text: 'No company and no other member sees these.',
  },
  {
    door: 'ajar',
    reads: ['sent', 'company'],
    title: 'Companies you choose',
    text: 'Each sees what you sent it, not the rest.',
  },
  {
    door: 'ajar',
    reads: ['members'],
    title: 'Your groups',
    text: 'The members of the group you wrote in.',
  },
  {
    door: 'open',
    reads: ['anyone'],
    title: 'Anyone with your link',
    text: 'Your web resume is live.',
  },
];

/** What Rolish holds, by who else can read it. Each line opens the place to change it. */
export function Holds({ held }: { held: Held[] }) {
  return (
    <Rooms data-testid="holds">
      {ROOMS.map(({ door, reads, title, text }) => {
        const inside = held.filter((one) => reads.includes(one.reads));
        // What there is comes first; what there is none of yet stays findable under it.
        const sorted = [
          ...inside.filter((one) => one.count !== null),
          ...inside.filter((one) => one.count === null),
        ];
        if (sorted.length === 0) return null;
        return (
          <Room key={title} door={door} title={title} text={text}>
            {sorted.map((one) => (
              <RoomItem
                key={one.title}
                icon={one.icon}
                title={one.title}
                note={one.count ?? 'Nothing yet'}
                href={one.href}
              />
            ))}
          </Room>
        );
      })}
    </Rooms>
  );
}
