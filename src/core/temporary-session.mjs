import {randomUUID} from 'node:crypto';

const conversation = /^tempchat-[0-9a-f]{32}$/;
const uploads = /^tempfiles-[0-9a-f]{32}$/;

export const temporaryId = () => 'tempchat-' + randomUUID().replaceAll('-','');
export const isTemporaryChat = value => conversation.test(value ?? '');
export const isTemporaryUpload = value => uploads.test(value ?? '');
export const isTemporaryScope = value => isTemporaryChat(value) || isTemporaryUpload(value);
