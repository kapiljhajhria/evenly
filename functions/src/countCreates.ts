import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { countCreated, GROUP_WEIGHT } from './abuse.js';
import { groupRef } from './common.js';

/** Counted here because nothing else runs when these are made; expenses and comments are counted in their own triggers. */
export const onGroupCreated = onDocumentCreated('groups/{groupId}', (event) =>
  countCreated(event.data?.get('createdBy') as string | undefined, GROUP_WEIGHT),
);

export const onTabCreated = onDocumentCreated('groups/{groupId}/tabs/{tabId}', (event) =>
  countCreated(event.data?.get('createdBy') as string | undefined),
);

/** Only the group's creator can add a slot, so it counts as theirs. */
export const onMemberCreated = onDocumentCreated('groups/{groupId}/members/{memberId}', async (event) =>
  countCreated((await groupRef(event.params.groupId).get()).get('createdBy') as string | undefined),
);
