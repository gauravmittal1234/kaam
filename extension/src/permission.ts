/**
 * A normal extension tab that asks for the microphone once. Chrome cannot show that question
 * from the popup or the offscreen document, so the candidate is sent here the first time.
 * Nothing is recorded: the microphone is let go the moment permission is given.
 */
const button = document.getElementById('allow') as HTMLButtonElement;
const statusLine = document.getElementById('status') as HTMLElement;

async function ask(): Promise<void> {
  button.disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    for (const track of stream.getTracks()) track.stop();
    statusLine.textContent = 'Microphone allowed. You can close this tab and go back to your call.';
    statusLine.dataset.state = 'ok';
    button.hidden = true;
  } catch {
    statusLine.textContent =
      'The microphone is blocked. Click the icon at the left of the address bar, allow the microphone, then press the button again.';
    statusLine.dataset.state = 'error';
    button.disabled = false;
  }
}

button.addEventListener('click', () => void ask());

export {};
