export const openOrderFormCallback = async ({ ack, body, client, logger }) => {
  await ack();

  try {
    const action = body.actions[0];
    const data = JSON.parse(action.value || '{}');

    const fields = data.fields || [];
    
    // Ordenar los campos para que las propiedades predefinidas aparezcan primero
    fields.sort((a, b) => {
      const aHasValue = a.value !== undefined && a.value !== null && a.value !== '';
      const bHasValue = b.value !== undefined && b.value !== null && b.value !== '';
      if (aHasValue && !bHasValue) return -1;
      if (!aHasValue && bHasValue) return 1;
      return 0;
    });

    const product = data.product || 'Producto';

    // Construir los bloques recursivamente basados en los requerimientos infiriendo de la IA
    const blocks = fields.map((f, i) => {
      // Necesitamos un limite de caracteres para action_id
      const actionId = `input_${i}`;
      const blockId = `block_${i}`;

      if (f.value !== undefined && f.value !== null && f.value !== '') {
        return {
          type: 'section',
          block_id: blockId,
          text: {
            type: 'mrkdwn',
            text: `*${f.label}:* ${f.value}`
          }
        };
      }

      const element = f.type === 'date' 
        ? {
            type: 'datepicker',
            action_id: actionId,
            placeholder: {
              type: 'plain_text',
              text: 'Selecciona una fecha'
            }
          }
        : {
            type: 'plain_text_input',
            action_id: actionId,
            placeholder: {
              type: 'plain_text',
              text: f.placeholder || f.label
            }
          };

      return {
        type: 'input',
        block_id: blockId,
        element: element,
        label: {
          type: 'plain_text',
          text: f.label
        }
      };
    });

    const metadata = {
      orderId: data.orderId,
      channelId: body.channel?.id,
      messageTs: body.message?.ts, // Guardar el TS del mensaje que contiene el botón "Llenar formulario"
      threadTs: body.message?.thread_ts || body.message?.ts,
      product: product,
      fields: fields.map((f, i) => ({ 
        label: f.label, 
        blockId: `block_${i}`, 
        actionId: `input_${i}`, 
        type: f.type || 'text',
        value: f.value 
      }))
    };

    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: 'modal',
        callback_id: 'submit_order_form',
        private_metadata: JSON.stringify(metadata),
        title: {
          type: 'plain_text',
          text: `Pedido: ${product.substring(0, 15)}`
        },
        submit: {
          type: 'plain_text',
          text: 'Enviar'
        },
        close: {
          type: 'plain_text',
          text: 'Cancelar'
        },
        blocks: blocks.length > 0 ? blocks : [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: 'Hubo un problema al cargar los campos para este producto.'
            }
          }
        ]
      }
    });
  } catch (error) {
    logger.error('Error opening order form modal:', error);
  }
};
