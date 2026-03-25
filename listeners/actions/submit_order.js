import { getEstimatedPrice } from '../../agent/price-estimator.js';
import { getUserRegion } from '../../utils/get_user_region.js';
import { updateOrderStatus, getStatus, updateOrderDetails } from '../../utils/order_storage.js';

export const submitOrderCallback = async ({ ack, body, client, logger }) => {
  await ack();

  try {
    const action = body.actions[0];
    let payload = {};
    try {
      payload = JSON.parse(action.value);
    } catch (e) {
      logger.error('Error parsing action value', e);
      return;
    }

    const { user, product, fields, orderId, original_channel, original_ts } = payload;
    // Restaurar definición de materials para el cálculo de precio
    const materials = fields.map(f => ({ name: f.label, quantity: f.value, unit: '' }));

    // Generar tabla usando el bloque tipo 'table' de Block Kit
    const tableRows = [
      // Fila de encabezado
      [
        {
          type: 'rich_text',
          elements: [
            {
              type: 'rich_text_section',
              elements: [
                { type: 'text', text: 'Material/Atributo', style: { bold: true } }
              ]
            }
          ]
        },
        {
          type: 'rich_text',
          elements: [
            {
              type: 'rich_text_section',
              elements: [
                { type: 'text', text: 'Cantidad/Valor', style: { bold: true } }
              ]
            }
          ]
        }
      ]
    ];

    // Filas de datos
    fields.forEach(f => {
      tableRows.push([
        {
          type: 'rich_text',
          elements: [
            {
              type: 'rich_text_section',
              elements: [
                { type: 'text', text: f.label }
              ]
            }
          ]
        },
        {
          type: 'rich_text',
          elements: [
            {
              type: 'rich_text_section',
              elements: [
                { type: 'text', text: String(f.value) }
              ]
            }
          ]
        }
      ]);
    });

    const tableBlocks = [
      {
        type: 'table',
        rows: tableRows
      }
    ];

    if (orderId) {
      updateOrderStatus(orderId, getStatus('submitted'));
    }

    const estimatedPrice = await getEstimatedPrice(product, materials);

    // Actualiza el mensaje original para evitar clics dobles
    try {
      if (body.message && body.channel) {
         await client.chat.update({
             channel: body.channel.id,
             ts: body.message.ts,
             text: ``,
             blocks: [
                 {
                   type: 'section',
                   text: {
                     type: 'mrkdwn',
                     text: `Tu pedido *${orderId}* ha sido enviado para solicitar: ${product}`
                   }
                 },
                 {
                   type: 'context',
                   elements: [
                     { type: 'mrkdwn', text: 'El pedido fue envíado para su revisión.' }
                   ]
                 }
             ]
         });
      }
    } catch (err) {
      logger.error('Error updating original message', err);
    }

    const region = await getUserRegion(client, user);

    try {
      const postResult = await client.chat.postMessage({
        channel: `#pedidos-${region}`,
        text: `Resumen de solicitud a realizar (ID: ${orderId || ''}): ${product} por <@${user}>`,
        metadata: {
          event_type: 'order_submitted',
          event_payload: {
            user_id: user,
            target_channel: original_channel || user,
            thread_ts: original_ts || '',
            product: product,
            orderId: orderId || ''
          },
        },
        blocks: [
          {
            type: 'header',
            text: {
              type: 'plain_text',
              text: `Solicitud Pendiente ${orderId || ''}: ${product}`,
              emoji: true,
            },
          },
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `*Solicitado por:* <@${user}>\n\n*Resumen de la solicitud a realizar:*`
            }
          },
          ...tableBlocks,
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `*Precio total aproximado:* ${estimatedPrice}`
            }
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
                value: orderId || 'unknown'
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
                value: orderId || 'unknown'
              },
              {
                type: 'button',
                text: {
                  type: 'plain_text',
                  text: 'Iniciar Conversación',
                  emoji: true
                },
                action_id: 'start_conversation',
                value: orderId || 'unknown'
              }
            ]
          }
        ],
      });

      if (orderId && postResult.ok) {
        updateOrderDetails(orderId, {
          channelId: postResult.channel,
          messageTs: postResult.ts,
          fields: fields
        });
      }
    } catch (e) {
      logger.error(`Error posting to #pedidos-${region}: ${e.message}`);
    }

  } catch (error) {
     logger.error('Error in submitOrderCallback', error);
  }
};
