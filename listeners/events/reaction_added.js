import { text } from "stream/consumers";
import { updateOrderStatus, getStatus } from '../../utils/order_storage.js';

export const reactionAddedCallback = async ({ event, client, logger }) => {
  try {
    const { reaction, item, item_user } = event;
    logger.info(`Received reaction '${reaction}' on item type '${item.type}' from user`);

    // Solo nos interesan las reacciones a mensajes (no archivos)
    if (item.type !== 'message') {
      logger.info('Ignoring reaction: not a message');
      return;
    }

    // Solo verificamos reacciones de aceptar o rechazar
    if (reaction !== 'white_check_mark' && reaction !== 'x') {
      logger.info(`Ignoring reaction: ${reaction} is not white_check_mark or x`);
      return;
    }

    logger.info(`Valid reaction detected. Fetching message ${item.ts} from channel ${item.channel}`);
    // Obtenemos el canal y timestamp del mensaje reaccionado
    const channelId = item.channel;
    const messageTs = item.ts;

    // Buscamos el mensaje para ver si tiene metadata
    const history = await client.conversations.history({
      channel: channelId,
      latest: messageTs,
      inclusive: true,
      limit: 1,
      include_all_metadata: true
    });

    if (!history.messages || history.messages.length === 0) {
      logger.info('Message not found in history API');
      return;
    }

    const message = history.messages[0];
    logger.info(`Message retrieved. Has metadata? ${!!message.metadata}. Event type: ${message.metadata?.event_type}`);

    // Verificamos si es un mensaje de pedido creado por nuestra app
    if (!message.metadata || message.metadata.event_type !== 'order_submitted') {
      logger.info('Message ignored: lacking expected metadata.event_type (order_submitted)');
      return;
    }

    const payload = message.metadata.event_payload || {};
    logger.info('Payload from metadata:', JSON.stringify(payload));
    const isApproved = reaction === 'white_check_mark';
    
    // Si viene el orderId, actualizamos el status global
    if (payload.orderId) {
      const extraData = payload.estimated_date ? { date: payload.estimated_date } : {};
      const status = isApproved ? getStatus('final_approved', extraData) : getStatus('final_rejected');
      updateOrderStatus(payload.orderId, status);
    }

    // Obtenemos los bloques originales y quitamos botones de aprobar/rechazar
    // Dejando el botón de "Iniciar Conversación" solo si es aprobado
    const blocks = (message.blocks || []).reduce((acc, b) => {
      if (b.type !== 'actions') {
        acc.push(b);
      } else if (isApproved) {
        const startConvButton = b.elements.find(e => e.action_id === 'start_conversation');
        if (startConvButton) {
          acc.push({
            type: 'actions',
            elements: [startConvButton]
          });
        }
      }
      return acc;
    }, []);
    
    // Actualizamos el header block si existe
    if (blocks.length > 0 && blocks[0].type === 'header') {
      if (isApproved) {
        blocks[0].text.text = `Solicitud Aceptada: ${payload.product || 'Desconocido'}`;
      } else {
        blocks[0].text.text = `Solicitud Rechazada: ${payload.product || 'Desconocido'}`;
      }
    }

    // Cambiamos el color de estado en el mensaje original (Actualizar metadata para evitar re-procesamiento?
    // Podemos actualizar el metadata para que marque event_type como order_processed para evitar repeticiones)
    await client.chat.update({
      channel: channelId,
      ts: messageTs,
      text: '',
      attachments: [
        {
          color: isApproved ? '#2EB67D' : '#E01E5A',
          blocks: blocks
        }
      ],
      metadata: {
        event_type: 'order_processed',
        event_payload: payload
      }
    });

    // Notificamos al usuario en el hilo original de la solicitud
    const targetChannel = payload.target_channel;
    const threadTs = payload.thread_ts;
    const targetUser = payload.user_id || payload.user;
    
    if (targetChannel && targetUser) {
      const userMessagePayload = {
        channel: targetChannel,
        text: '',
        attachments: [
          {
            color: isApproved ? '#2EB67D' : '#E01E5A',
            blocks: [
              {
                type: 'section',
                text: {
                  type: 'mrkdwn',
                  text: isApproved 
                    ? `Tu solicitud de *"${payload.product || 'producto'}"* ha sido aceptada.`
                    : `Tu solicitud de *"${payload.product || 'producto'}"* ha sido rechazada.`
                }
              }
            ]
          }
        ]
      };

      if (threadTs) {
        userMessagePayload.thread_ts = threadTs;
      }

      await client.chat.postMessage(userMessagePayload);
    } else {
      logger.info('Could not notify user: target_channel or user_id missing in payload', payload);
    }

  } catch (error) {
    logger.error('Error handling reaction_added event:', error);
  }
};
