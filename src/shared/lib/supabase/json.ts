import type { JSONContent } from '@tiptap/core';

import type { Json } from './database.types';

/** Editor documents are plain JSON; this tells the typed client so. */
export const docToJson = (doc: JSONContent) => doc as unknown as NonNullable<Json>;
