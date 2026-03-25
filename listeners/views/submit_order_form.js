import { getEstimatedPrice } from '../../agent/price-estimator.js';
import { getUserRegion } from '../../utils/get_user_region.js';
import { updateOrderStatus, getStatus, updateOrderDetails } from '../../utils/order_storage.js';

export const submitOrderFormCallback = async ({ ack, body, view, client, logger }) => {
  await ack();

  try {
    const user = body.user.id;
    const values = view.state.values;

    let metadata = {};
    if (view.private_metadata) {
      try {
        metadata = JSON.parse(view.private_metadata);
      } catch (e) {
        logger.error('Error parsing private_metadata', e);
      }
    }

    const fieldsDef = metadata.fields || [];
    const product = metadata.product || 'Producto';
    let estimatedDate = null;

    const materials = fieldsDef.map((f) => {
      if (f.value !== undefined && f.value !== null && f.value !== '') {
        return { name: f.label, quantity: f.value, unit: '' };
      }

      const fieldData = values[f.blockId]?.[f.actionId];
      let val = '-';
      if (fieldData) {
        val = f.type === 'date' ? fieldData.selected_date : fieldData.value;
        if (f.type === 'date' && fieldData.selected_date) {
            estimatedDate = fieldData.selected_date;
        }
      }
      return { name: f.label, quantity: val || '-', unit: '' };
    });

    const materialList = materials.map((m) => `• *${m.name}*: ${m.quantity}`).join('\n');

    if (metadata.orderId) {
      updateOrderStatus(metadata.orderId, getStatus('submitted'));
    }

    // Manda a llamar el estimador de precio
    const estimatedPrice = await getEstimatedPrice(product, materials);

    const targetChannel = metadata.channelId || user;

    // Actualiza el mensaje original que tenía el botón para evitar que le den click dos veces
    if (metadata.messageTs) {
      try {
        await client.chat.update({
          channel: targetChannel,
          ts: metadata.messageTs,
          text: ``,
          attachments: [
            {
              color: '#36C5F0', // Azul indicando éxito de envío
              blocks: [
                {
                  type: 'section',
                  text: {
                    type: 'mrkdwn',
                    text: `*Formulario enviado* para solicitar: ${product} (ID: ${metadata.orderId || 'Desconocido'})`,
                  },
                },
              ],
            },
          ],
        });
      } catch (err) {
        logger.error('Error updating original form message:', err);
      }
    }

    const region = await getUserRegion(client, user);

    try {
      const postResult = await client.chat.postMessage({
        channel: `#pedidos-${region}`,
        text: `Resumen de solicitud a realizar (ID: ${metadata.orderId || ''}): ${product} por <@${user}>`,
        metadata: {
          event_type: 'order_submitted',
          event_payload: {
            user_id: user,
            target_channel: targetChannel,
            thread_ts: metadata.threadTs || '',
            product: product,
            orderId: metadata.orderId || '',
            estimated_date: estimatedDate || ''
          },
        },
        blocks: [
          {
            type: 'header',
            text: {
              type: 'plain_text',
              text: `Solicitud Pendiente ${metadata.orderId || ''}: ${product}`,
              emoji: true,
            },
          },
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `*Solicitado por:* <@${user}>\n\n*Resumen de la solicitud a realizar:*\n${materialList}\n\n*Precio total aproximado:* ${estimatedPrice}`,
            },
          },
          {
            type: 'actions',
            elements: [
              {
                type: 'button',
                text: {
                  type: 'plain_text',
                  text: 'Aceptar',
                  emoji: true
                },
                style: 'primary',
                action_id: 'accept_order',
                value: metadata.orderId || 'unknown'
              },
              {
                type: 'button',
                text: {
                  type: 'plain_text',
                  text: 'Rechazar',
                  emoji: true
                },
                style: 'danger',
                action_id: 'reject_order',
                value: metadata.orderId || 'unknown'
              },
              {
                type: 'button',
                text: {
                  type: 'plain_text',
                  text: 'Iniciar Conversación',
                  emoji: true
                },
                action_id: 'start_conversation',
                value: metadata.orderId || 'unknown'
              }
            ]
          }
        ],
      });

      if (metadata.orderId && postResult.ok) {
        updateOrderDetails(metadata.orderId, {
          channelId: postResult.channel,
          messageTs: postResult.ts,
          fields: fieldsDef // We use fieldsDef to preserve structure
        });
      }
    } catch (e) {
      logger.error(`Error posting to #pedidos-${region}: ${e.message}`);
    }
  } catch (error) {
    logger.error('Error in submitOrderFormCallback:', error);
  }
};
