import axios from 'axios';
import { logger } from '../config/logger';

const BASE_URL =
  process.env.OLLAMA_BASE_URL ??
  'http://localhost:11434';

const MODEL =
  process.env.OLLAMA_MODEL ??
  'phi3:mini';

export async function isOllamaRunning(): Promise<boolean> {
  try {
    await axios.get(
      `${BASE_URL}/api/tags`,
      { timeout: 5000 }
    );
    return true;
  } catch {
    return false;
  }
}

export async function ollamaGenerate(
  prompt: string
): Promise<string> {

  const response = await axios.post(
    `${BASE_URL}/api/generate`,
    {
      model: MODEL,
      prompt,
      stream: false,
      options: {
        temperature: 0.4,
        num_predict: 120
      }
    },
    {
      timeout: 180000
    }
  );

  const text =
    response.data?.response ?? '';

  if (!text) {
    throw new Error(
      'Ollama returned empty response'
    );
  }

  return text.trim();
}

export async function ollamaGenerateJSON<T>(
  prompt: string
): Promise<T> {

  const raw =
    await ollamaGenerate(prompt);

  logger.info(
    { raw },
    'Raw JSON model output'
  );

  const cleaned = raw
    .replace(/```json\s*/gi,'')
    .replace(/```\s*/g,'')
    .trim();

  const jsonStart =
    cleaned.search(/[\[{]/);

  if (jsonStart === -1) {
    throw new Error(
      'No JSON found in response'
    );
  }

  return JSON.parse(
    cleaned.slice(jsonStart)
  ) as T;
}