export function streamFromText(
  text: string,
  chunkSize?: number,
): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (!chunkSize) {
        controller.enqueue(bytes);
      } else {
        for (let index = 0; index < bytes.length; index += chunkSize) {
          controller.enqueue(bytes.slice(index, index + chunkSize));
        }
      }
      controller.close();
    },
  });
}

export async function collect<T>(
  iterable: AsyncIterable<T>,
): Promise<T[]> {
  const items: T[] = [];
  for await (const item of iterable) {
    items.push(item);
  }
  return items;
}
