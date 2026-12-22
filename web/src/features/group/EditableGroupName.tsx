import { InlineEdit } from '../../components/InlineEdit.js';
import { renameGroup } from './api.js';
import { MAX_GROUP_NAME } from './constants.js';

/** Tap-to-rename group title, creator-only (see the groups update rule). */
export function EditableGroupName({ groupId, name }: { groupId: string; name: string }) {
  return (
    <InlineEdit
      value={name}
      label="Group name"
      maxLength={MAX_GROUP_NAME}
      failureMessage="Could not rename this group."
      onSave={(next) => renameGroup(groupId, next)}
      displayClassName="min-h-11 text-2xl leading-tight font-bold hover:bg-current/10"
      inputClassName="text-lg font-bold"
    />
  );
}
