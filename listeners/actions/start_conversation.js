export const startConversationCallback = async ({ ack, body, client, logger }) => {
  await ack();
  try {
    const action = body.actions[0];
    const orderId = action.value;
    const clickerUserId = body.user.id;
    const originalMessage = body.message;
    const channelId = body.channel.id;
    const messageTs = originalMessage.ts;

    // Obtener el ID del solicitante original de los metadatos o del texto del bloque
    const metadataEvent = (originalMessage.metadata && originalMessage.metadata.event_payload) || {};
    const requesterUserId = metadataEvent.user_id;

    if (!orderId || orderId === 'unknown') {
      logger.error('No valid orderId found in the action.');
      return;
    }

    if (!requesterUserId) {
      logger.error('No requester user ID found to invite.');
      return;
    }

    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: 'modal',
        callback_id: 'start_conversation_modal',
        private_metadata: JSON.stringify({
          orderId,
          requesterUserId,
          product: metadataEvent.product || orderId,
          channelId,
          messageTs
        }),
        title: {
          type: 'plain_text',
          text: `Conversar sobre Orden`,
        },
        submit: {
          type: 'plain_text',
          text: 'Enviar',
        },
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `Escribe tu mensaje para iniciar una conversación sobre la orden *${orderId}*.`
            }
          },
          {
            type: 'input',
            block_id: 'message_input_block',
            element: {
              type: 'plain_text_input',
              action_id: 'message_input',
              multiline: true
            },
            label: {
              type: 'plain_text',
              text: 'Mensaje'
            }
          }
        ]
      }
    });

  } catch (error) {
    logger.error('Error in startConversationCallback:', error);
  }
};
