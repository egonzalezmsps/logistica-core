import { submitOrderFormCallback } from './submit_order_form.js';
import { startConversationModalCallback } from './start_conversation_modal.js';

/**
 * @param {import("@slack/bolt").App} app
 */
export const register = (app) => {
  app.view('submit_order_form', submitOrderFormCallback);
  app.view('start_conversation_modal', startConversationModalCallback);
};