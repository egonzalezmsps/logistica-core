import { updateOrderStatus, getStatus } from '../../utils/order_storage.js';

export const acceptOrderCallback = async (args) => {
  await handleOrderDecision(args, true);
};

export const rejectOrderCallback = async (args) => {
  await handleOrderDecision(args, false);
};

const handleOrderDecision = async ({ ack, body, client, logger }, isAccepted) => {
  await ack();

  try {
    const metadata = JSON.parse(body.view.private_metadata);
    
    // Si la orden es aceptada, filtramos los fields basándonos en lo seleccionado en el modal
    let approvedFields = metadata.fields;
    if (isAccepted) {
      let selectedIndexes = [];
      const stateValues = body.view.state?.values;
      if (stateValues && stateValues.fields_check && stateValues.fields_check.fields_action) {
        const selectedOptions = stateValues.fields_check.fields_action.selected_options || [];
        selectedIndexes = selectedOptions.map(opt => parseInt(opt.value.replace('field_', ''), 10));
      }
      approvedFields = metadata.fields.filter((f, index) => 
        selectedIndexes.includes(index) || (f.value !== undefined && f.value !== null && f.value !== '')
      );
    }

    if (metadata.orderId) {
      updateOrderStatus(metadata.orderId, isAccepted ? getStatus('approved') : getStatus('rejected'));
    }

    // Update the message in the channel to reflect the decision
    await client.chat.update({
      channel: metadata.channelId,
      ts: metadata.messageTs,
      text: ``,
      attachments: [
        {
          color: isAccepted ? '#2EB67D' : '#E01E5A',
          blocks: [
            {
              type: 'header',
              text: {
                type: 'plain_text',
                text: isAccepted ? `Solicitud Aprobada ${metadata.orderId || ''}: ${metadata.product}` : `Solicitud Rechazada ${metadata.orderId || ''}: ${metadata.product}`,
                emoji: true
              }
            },
            {
              type: 'section',
              text: {
                type: 'mrkdwn',
                text: `*Solicitada por:* <@${metadata.user}>\n\n*Producto a procesar:* ${metadata.product}`
              }
            },
            {
              type: 'context',
              elements: [
                {
                  type: 'mrkdwn',
                  text: `${isAccepted ? 'Aprobada' : 'Rechazada'} por <@${body.user.id}>`
                }
              ]
            }
          ]
        }
      ]
    });

    // Update the modal view to show success and allow closing
    await client.views.update({
      view_id: body.view.id,
      view: {
        type: 'modal',
        title: {
          type: 'plain_text',
          text: isAccepted ? 'Solicitud Aceptada' : 'Solicitud Rechazada'
        },
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: isAccepted 
                ? 'Has aceptado la solicitud. Se le enviará el formulario al usuario.' 
                : 'Has rechazado la solicitud. El flujo terminará aquí.'
            }
          }
        ]
      }
    });

    // If accepted, send the form to the original user's thread
    if (isAccepted) {
      const payloadForForm = {
        orderId: metadata.orderId,
        product: metadata.product,
        fields: approvedFields
      };
      
      await client.chat.postMessage({
        channel: metadata.original_channel,
        thread_ts: metadata.original_ts,
        attachments: [
          {
            color: '#2EB67D', // Green for accepted
            blocks: [
              {
                type: 'section',
                text: {
                  type: 'mrkdwn',
                  text: `Tu solicitud está lista, llénala en el siguiente formulario`
                }
              },
              {
                type: 'actions',
                elements: [
                  {
                    type: 'button',
                    text: {
                      type: 'plain_text',
                      text: 'Llenar formulario',
                      emoji: true
                    },
                    style: 'primary',
                    action_id: 'open_order_form_btn',
                    value: JSON.stringify(payloadForForm).substring(0, 2000)
                  }
                ]
              }
            ]
          }
        ]
      });
    } else {
      // Notify user their request was rejected
      await client.chat.postMessage({
        channel: metadata.original_channel,
        thread_ts: metadata.original_ts,
        text: ``,
        attachments: [
          {
            color: '#E01E5A', // Red for rejected
            blocks: [
              {
                type: 'section',
                text: {
                  type: 'mrkdwn',
                  text: `Tu solicitud para *${metadata.product}* fue rechazada.`
                }
              }
            ]
          }
        ]
      });
    }

  } catch (error) {
    logger.error('Error processing order decision:', error);
  }
};

export const fieldsActionCallback = async ({ ack }) => {
  // Just ack the checkbox changes so Slack doesn't show a warning
  await ack();
};

export const acceptOrderDirectlyCallback = async ({ ack, body, client, logger }) => {
  await handleDirectDecision({ ack, body, client, logger }, true);
};

export const rejectOrderDirectlyCallback = async ({ ack, body, client, logger }) => {
  await handleDirectDecision({ ack, body, client, logger }, false);
};

const handleDirectDecision = async ({ ack, body, client, logger }, isAccepted) => {
  await ack();
  try {
    const action = body.actions[0];
    const orderId = action.value;
    const adminUser = body.user.id;
    const originalMessage = body.message;
    
    // Obtenemos el payload que guardamos en submit_order_form
    const metadataEvent = (originalMessage.metadata && originalMessage.metadata.event_payload) || {};
    const requester = metadataEvent.user_id;
    const originalChannel = metadataEvent.target_channel || requester;
    const threadTs = metadataEvent.thread_ts;
    const product = metadataEvent.product || 'Producto';
    const estimatedDate = metadataEvent.estimated_date;

    if (orderId && orderId !== 'unknown') {
      const extraData = estimatedDate ? { date: estimatedDate } : {};
      const status = isAccepted ? getStatus('final_approved', extraData) : getStatus('final_rejected');
      updateOrderStatus(orderId, status);
    }
    
    // Filtramos el bloque de botones (actions) para removerlo del mensaje
    // Si es aceptado, mantenemos el botón de Iniciar Conversación
    const newBlocks = (originalMessage.blocks || []).reduce((acc, b) => {
      if (b.type !== 'actions') {
        acc.push(b);
      } else if (isAccepted) {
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
    if (newBlocks.length > 0 && newBlocks[0].type === 'header') {
      if (isAccepted) {
        newBlocks[0].text.text = `Solicitud Aceptada ${orderId || ''}: ${product}`;
      } else {
        newBlocks[0].text.text = `Solicitud Rechazada ${orderId || ''}: ${product}`;
      }
    }

    // Actualizamos el mensaje en el canal principal (#pedidos-region) de forma idéntica a reaction_added.js
    await client.chat.update({
      channel: body.channel.id,
      ts: originalMessage.ts,
      text: '',
      attachments: [
        {
          color: isAccepted ? '#2EB67D' : '#E01E5A',
          blocks: newBlocks
        }
      ],
      metadata: {
        event_type: 'order_processed',
        event_payload: metadataEvent
      }
    });
    
    // Notificamos al usuario solicitante en su hilo original
    if (requester) {
      const userMessagePayload = {
        channel: originalChannel,
        ...(threadTs ? { thread_ts: threadTs } : {}),
        text: '',
        attachments: [
          {
            color: isAccepted ? '#2EB67D' : '#E01E5A',
            blocks: [
              {
                type: 'section',
                text: {
                  type: 'mrkdwn',
                  text: isAccepted 
                    ? `Tu solicitud${' '+orderId+' ' || ' '}de *"${product}"* ha sido aceptada.`
                    : `Tu solicitud${' '+orderId+' ' || ' '}de *"${product}"* ha sido rechazada.`
                }
              }
            ]
          }
        ]
      };
      
      await client.chat.postMessage(userMessagePayload);
    }

  } catch (err) {
    logger.error('Error handling direct order decision:', err);
  }
};
