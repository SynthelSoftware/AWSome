import { z } from './zod.ts';

export const tag = z.strictObject({
  Key: z
    .string()
    .min(1, 'Every tag needs a key.')
    .max(128, 'A tag key must be at most 128 characters.')
    .refine((key) => !/^aws:/i.test(key), 'A tag key must not start with "aws:".'),
  Value: z.string().max(256, 'A tag value must be at most 256 characters.'),
});
export const tagSet = (limit: number) =>
  z
    .array(tag)
    .max(limit, `At most ${limit} tags are allowed.`)
    .refine(
      (tags) => new Set(tags.map(({ Key }) => Key)).size === tags.length,
      'Tag keys must be unique.',
    );

export type Tag = z.infer<typeof tag>;
