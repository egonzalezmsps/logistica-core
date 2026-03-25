/**
 * The `reviewOrderCallback` action responds to the `review_order` button
 * to open a modal with a checklist of materials and accept/reject buttons.
 *
 * @param {Object} params
 */
export const reviewOrderCallback = async ({ ack, body, client, logger }) => {
  await ack();

  try {
    const action = body.actions[0];
    const data = JSON.parse(action.value);
    const { orderId, user, product, fields, original_channel, original_ts } = data;

    const checkboxOptions = [];
    const predefinedFields = [];

    fields.forEach((f, index) => {
      if (f.value !== undefined && f.value !== null && f.value !== '') {
        predefinedFields.push(`• *${f.label}:* ${f.value}`);
      } else {
        checkboxOptions.push({
          text: {
            type: 'plain_text',
            text: f.label
          },
          value: `field_${index}`
        });
      }
    });

    // Data to persist in the modal
    const modalData = {
      orderId,
      user,
      product,
      fields,
      original_channel,
      original_ts,
      channelId: body.channel.id,
      messageTs: body.message.ts
    };

    const blocks = [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `El usuario <@${user}> quiere solicitar: *${product}*.\n\n`
        }
      }
    ];

    if (predefinedFields.length > 0) {
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Propiedades definidas por el usuario:*\n${predefinedFields.join('\n')}`
        }
      });
    }

    if (checkboxOptions.length > 0) {
      blocks.push({
        type: 'section',
        block_id: 'fields_check',
        text: {
          type: 'mrkdwn',
          text: '*Propiedades del producto sugeridas*'
        },
        accessory: {
          type: 'checkboxes',
          action_id: 'fields_action',
          options: checkboxOptions
        }
      });
    }

    blocks.push({
      type: 'actions',
      block_id: 'decision_actions',
      elements: [
        {
          type: 'button',
          text: {
            type: 'plain_text',
            text: 'Rechazar',
            emoji: true
          },
          style: 'danger',
          value: 'reject',
          action_id: 'reject_order_btn'
        },
        {
          type: 'button',
          text: {
            type: 'plain_text',
            text: 'Aceptar',
            emoji: true
          },
          style: 'primary',
          value: 'accept',
          action_id: 'accept_order_btn'
        }
      ]
    });

    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: 'modal',
        callback_id: 'review_order_modal',
        private_metadata: JSON.stringify(modalData),
        title: {
          type: 'plain_text',
          text: 'Revisar Solicitud'
        },
        blocks: blocks
      }
    });
  } catch (error) {
    logger.error('Error opening modal:', error);
  }
};
