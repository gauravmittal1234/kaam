import { FakeLlm } from '@/adapters/fakes/fake-llm';
import { screenFrom } from '@/adapters/fakes/pitch-responders';
import { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { overridePorts, resetPorts } from '@/ports/registry';

/** Swap in a scriptable AI and in-memory file storage. Call `resetPorts()` afterwards. */
export function useTestPorts(): { llm: FakeLlm; storage: MemoryStorage } {
  resetPorts();
  const llm = new FakeLlm();
  // The screening call of the pitch check is answered by a careful reader unless a test
  // says otherwise; scripts stay about the calls a test is written for.
  llm.answer('pitch.screen', screenFrom());
  const storage = new MemoryStorage();
  overridePorts({ llm, storage });
  return { llm, storage };
}
