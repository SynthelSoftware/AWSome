import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { objectsKey } from './objects.ts';

/** Runs a deletion of many objects, counts progress, and stops it when the page closes. */
export function useDeletion(
  bucket: string,
  run: (onDeleted: (count: number) => void, signal: AbortSignal) => Promise<void>,
) {
  const queryClient = useQueryClient();
  const controller = useRef<AbortController>(null);
  const [deleted, setDeleted] = useState(0);
  useEffect(() => () => controller.current?.abort(), []);

  const deletion = useMutation({
    mutationFn: () => {
      setDeleted(0);
      controller.current = new AbortController();
      return run((count) => setDeleted((total) => total + count), controller.current.signal);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: objectsKey(bucket) }),
  });
  return { deletion, deleted };
}
