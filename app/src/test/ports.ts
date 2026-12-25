import { FakeLlm } from '@/adapters/fakes/fake-llm';
import { MemoryStorage } from '@/adapters/fakes/memory-storage';
import { overridePorts, resetPorts } from '@/ports/registry';

/** Swap in a scriptable AI and in-memory file storage. Call `resetPorts()` afterwards. */
export function useTestPorts(): { llm: FakeLlm; storage: MemoryStorage } {
  resetPorts();
  const llm = new FakeLlm();
  const storage = new MemoryStorage();
  overridePorts({ llm, storage });
  return { llm, storage };
}
