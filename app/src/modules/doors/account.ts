import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

/** A deleted account: their own versions of every text, before the pitches they belong to. */
registerEraseStep('doors', ({ userId }) =>
  runForPerson(userId, [
    'DELETE FROM pitch_doors WHERE user_id = $1',
    'DELETE FROM pitch_door_runs WHERE user_id = $1',
  ]),
);
