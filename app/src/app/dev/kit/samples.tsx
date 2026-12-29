'use client';

import { useState } from 'react';
import { ConfirmButton } from '@/components/forms';
import {
  Button,
  Composer,
  Dialog,
  DrawerButton,
  Field,
  StepView,
  useReorder,
  useToast,
} from '@/components/ui';

/** Says something in a toast, on a page with a bar pinned to its foot. */
export function ToastButton() {
  const toast = useToast();
  return (
    <Button variant="primary" onClick={() => toast('Sent.')}>
      Send
    </Button>
  );
}

export function OverlaySamples() {
  const [isOpen, setOpen] = useState(false);
  const [done, setDone] = useState('Nothing yet');
  return (
    <div>
      <Button variant="primary" onClick={() => setOpen(true)}>
        Open dialog
      </Button>{' '}
      <Button>Outline</Button> <Button variant="quiet">Quiet</Button>{' '}
      <Button variant="ghost">Ghost</Button>{' '}
      <Button variant="primary" busy>
        Saving
      </Button>{' '}
      <DrawerButton label="Open drawer" title="Details">
        <p>More about what is on the screen.</p>
        <Field label="Name in drawer" name="name" />
      </DrawerButton>{' '}
      <ConfirmButton
        label="Delete it"
        question="Delete this sample? You cannot get it back."
        confirmLabel="Yes, delete it"
        keepLabel="Keep it"
        isDestructive
        action={async () => {
          setDone('Deleted');
          return { ok: true };
        }}
      />{' '}
      <ConfirmButton
        label="Fail"
        question="Try something that fails?"
        confirmLabel="Yes, try"
        action={async () => ({ ok: false, error: 'That did not work.' })}
      />
      <p data-testid="kit-done">{done}</p>
      <Dialog
        title="A short form"
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button variant="primary" onClick={() => setOpen(false)}>
              Save
            </Button>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </>
        }
      >
        <Field label="Name in dialog" name="name" />
      </Dialog>
    </div>
  );
}

export function ComposerSample() {
  const [text, setText] = useState('');
  const [sent, setSent] = useState<string[]>([]);
  return (
    <>
      <ul data-testid="kit-sent">
        {sent.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
      <Composer
        label="Sample message"
        value={text}
        onChange={setText}
        limit={300}
        note="Goes nowhere."
        assist={
          <Button size="sm" variant="ghost" onClick={() => setText('A draft')}>
            Draft for me
          </Button>
        }
        onSend={() => {
          setSent([...sent, text]);
          setText('');
        }}
      />
    </>
  );
}

export function ReorderSample() {
  const [items, setItems] = useState(['First', 'Second', 'Third']);
  const list = useReorder<HTMLUListElement>(items.join());
  return (
    <div>
      <Button size="sm" onClick={() => setItems([...items.slice(1), items[0] as string])}>
        Move the first one down
      </Button>
      <ul ref={list}>
        {items.map((item) => (
          <li key={item} data-move-key={item}>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

const QUESTIONS = ['What work do you want?', 'Where do you want to work?', 'How much do you want?'];

export function StepSample() {
  const [step, setStep] = useState(1);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setStep(Math.min(step + 1, QUESTIONS.length));
      }}
    >
      <StepView
        step={step}
        of={QUESTIONS.length}
        title={QUESTIONS[step - 1] as string}
        help="One or two is enough."
        back={
          step > 1 ? (
            <Button variant="ghost" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          ) : null
        }
        next={
          <Button type="submit" variant="primary">
            Next
          </Button>
        }
      >
        <Field label="Your answer" name="answer" />
      </StepView>
    </form>
  );
}
