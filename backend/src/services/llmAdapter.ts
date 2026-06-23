import {
  isOllamaRunning,
  ollamaGenerate,
  ollamaGenerateJSON
} from './ollamaService';

type LLMBackend = 'ollama' | 'none';

async function getBackend(): Promise<LLMBackend> {

  if (process.env.USE_OLLAMA === 'true') {

    console.log('Checking Ollama availability...');

    const running = await isOllamaRunning();

    if (running) {
      console.log('✓ LLM backend: Ollama');
      return 'ollama';
    }

    console.log('Ollama unavailable, using fallback');
    return 'none';
  }

  console.log('USE_OLLAMA not set');
  return 'none';
}

export async function adapterGenerate(
  prompt: string
): Promise<string | null> {

  const backend = await getBackend();

  if (backend === 'ollama') {
    return await ollamaGenerate(prompt);
  }

  return null;
}

export async function adapterGenerateJSON<T>(
  prompt: string
): Promise<T | null> {

  const backend = await getBackend();

  if (backend === 'ollama') {
    return await ollamaGenerateJSON<T>(prompt);
  }

  return null;
}