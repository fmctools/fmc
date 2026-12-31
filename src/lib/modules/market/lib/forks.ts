// Who a fork is credited to. The server fills `forked_from` (the original face) and
// `forked_author` (its owner) when a fork is created — fmc_pocketbase's forks.pb.js.
import type { RecordModel } from "pocketbase";

export interface ForkCredit {
  authorId: string;
  /** "" when the record came without its author expanded, or the author has no name */
  author: string;
  /** The original face, or null once it's deleted or unpublished: the author is still credited. */
  face: { id: string; name: string } | null;
}

/** The original behind a published fork, or null for a face that isn't one. */
export const forkCredit = (wf: RecordModel): ForkCredit | null => {
  if (!wf.forked_author) return null;
  const face = wf.expand?.forked_from;

  return {
    authorId: wf.forked_author,
    author: wf.expand?.forked_author?.name ?? "",
    face: face ? { id: face.id, name: face.name } : null,
  };
};

/** What a fork made from `wf` will credit — the original when `wf` is itself a fork, as the
 *  server does it. */
export const creditFrom = (wf: RecordModel): ForkCredit =>
  forkCredit(wf) ?? {
    authorId: wf.owner,
    author: wf.expand?.owner?.name ?? "",
    face: { id: wf.id, name: wf.name },
  };

/** The original's page, or its author's when the face is gone. */
export const creditHref = ({ face, authorId }: ForkCredit): string =>
  face ? `/market/${face.id}` : `/user/${authorId}`;
