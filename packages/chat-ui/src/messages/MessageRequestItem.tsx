import { FC, ReactNode } from 'react';

import { useChatContext, useRequestRenderer } from '@/platform/chat';

import { MessageValue } from '@/domains/messages';
import { useAnswerRequest } from '@/domains/messages/mutations';

interface MessageRequestItemProps {
  messageId: string;
  /** The `_request` output. */
  request: MessageValue;
  /** The `_request` input that answered it, if one has. */
  answer?: MessageValue;
  isLastMessage: boolean;
  canAnswer: boolean;
  /** Shown when the host draws nothing for this request. */
  fallback: ReactNode;
}

/** One `_request` output, drawn by the host. */
export const MessageRequestItem: FC<MessageRequestItemProps> = ({
  messageId,
  request,
  answer,
  isLastMessage,
  canAnswer,
  fallback,
}) => {
  const { threadId } = useChatContext();
  const renderRequest = useRequestRenderer();
  const answerRequest = useAnswerRequest();

  const rendered = renderRequest?.({
    value: request.value,
    state: answer ? 'answered' : isLastMessage ? 'waiting' : 'expired',
    answer: answer?.value,
    canAnswer,
    createdAt: request.createdAt,
    isAnswering: answerRequest.isPending,
    submit: (value) =>
      answerRequest.mutate({
        threadId,
        messageId,
        valueId: request.id,
        value,
        channels: request.channels,
      }),
  });

  return rendered ?? fallback;
};
