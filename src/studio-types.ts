import type { Work } from './api';

export type StudioImage = Pick<Work, 'id' | 'name' | 'width' | 'height' | 'thumbnailUrl' | 'imageUrl'>;
export type Turn = {
  id: string;
  text: string;
  referenceId: string | null;
  phase: 'thinking' | 'searching' | 'drawing' | 'done' | 'question' | 'image' | 'error';
  reply?: string;
  error?: string;
  choices?: string[];
  query?: string;
  searchError?: string;
  sources: { title: string; url: string }[];
  work?: StudioImage;
};
export type Conversation = { id: string; title: string; updatedAt: string; turns: Turn[] };
export type StudioStatus = {
  model: string | null; imageModel: string; imageConfigured: boolean; search: string;
  conversations: Omit<Conversation, 'turns'>[];
};
export const isWorking = (turn?: Turn) => !!turn && ['thinking', 'searching', 'drawing'].includes(turn.phase);
